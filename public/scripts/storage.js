(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SiteworkStorage = api.createIndexedDbStorage(root.indexedDB, root.localStorage);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DB_NAME = "sitework-local";
  const DB_VERSION = 2;
  const STORES = ["jobs", "photos", "settings", "meta", "syncQueue", "conflicts"];
  const SETTING_KEYS = ["fst-lic", "fst-brand", "fst-role", "fst-big", "fst-crs"];

  function makeId() {
    return typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : "photo-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function dataUrlToBlob(value) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value || "");
    if (!match) throw new Error("Invalid image data URL.");
    const type = match[1] || "application/octet-stream";
    const bytes = match[2]
      ? Uint8Array.from(atob(match[3]), function (c) { return c.charCodeAt(0); })
      : new TextEncoder().encode(decodeURIComponent(match[3]));
    return new Blob([bytes], { type: type });
  }

  async function blobToDataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    const type = blob.type || "application/octet-stream";
    return "data:" + type + ";base64," + btoa(binary);
  }

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function createStorage(adapter, legacyStorage) {
    if (!adapter) throw new Error("A storage adapter is required.");
    const settingsCache = Object.create(null);
    let ready = false;

    async function putPhoto(dataUrl, id) {
      const blob = dataUrlToBlob(dataUrl);
      const photoId = id || makeId();
      await adapter.put("photos", { id: photoId, blob: blob, type: blob.type });
      return photoId;
    }

    async function readPhoto(id) {
      const record = await adapter.get("photos", id);
      return record && record.blob ? blobToDataUrl(record.blob) : "";
    }

    async function saveJob(name, state) {
      const cleanName = String(name || "").trim();
      if (!cleanName) throw new Error("A job name is required.");
      const previous = await adapter.get("jobs", cleanName);
      const snapshot = clone(state || {});
      const photoIds = [];
      const photos = Array.isArray(snapshot.photos) ? snapshot.photos : [];
      for (const photo of photos) {
        if (photo && typeof photo.d === "string" && photo.d.startsWith("data:")) {
          photoIds.push({ id: await putPhoto(photo.d), caption: photo.c || "" });
        } else if (photo && photo.id) {
          photoIds.push({ id: photo.id, caption: photo.c || "" });
        }
      }
      snapshot.photos = [];
      const record = {
        name: cleanName,
        localId: previous && previous.localId ? previous.localId : makeId(),
        version: previous && previous.version ? previous.version + 1 : 1,
        updatedAt: new Date().toISOString(),
        state: snapshot,
        photoIds: photoIds,
        remoteId: previous && previous.remoteId ? previous.remoteId : null,
        remoteVersion: previous && previous.remoteVersion != null ? previous.remoteVersion : null,
        syncedLocalVersion: previous && previous.syncedLocalVersion != null ? previous.syncedLocalVersion : null
      };
      await adapter.put("jobs", record);
      const queueId = "job:" + record.localId;
      const queued = await adapter.get("syncQueue", queueId);
      await adapter.put("syncQueue", {
        id: queueId, entity: "job", localId: record.localId, localVersion: record.version, name: cleanName,
        remoteId: previous && previous.remoteId ? previous.remoteId : null,
        operation: "upsert",
        createdAt: queued ? queued.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        attempts: queued ? queued.attempts : 0, nextAttemptAt: 0, lastError: null
      });
      for (const oldRef of (previous && previous.photoIds) || []) {
        const oldId = typeof oldRef === "string" ? oldRef : oldRef.id;
        if (!photoIds.some(ref => ref.id === oldId)) await adapter.delete("photos", oldId);
      }
      return record;
    }

    async function loadJob(name) {
      const record = await adapter.get("jobs", name);
      if (!record) return null;
      const state = clone(record.state || {});
      state.photos = [];
      for (const ref of record.photoIds || []) {
        const id = typeof ref === "string" ? ref : ref.id;
        const data = await readPhoto(id);
        if (data) state.photos.push({ d: data, c: typeof ref === "string" ? "" : (ref.caption || "") });
      }
      return state;
    }

    async function deleteJob(name) {
      const record = await adapter.get("jobs", name);
      if (!record) return false;
      const queueId = "job:" + (record.localId || name);
      const queued = await adapter.get("syncQueue", queueId);
      await adapter.put("syncQueue", {
        id: queueId, entity: "job", localId: record.localId || name, localVersion: record.version || 1, name: name,
        remoteId: record.remoteId || null, remoteVersion: record.remoteVersion || null, operation: "delete",
        createdAt: queued ? queued.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        attempts: queued ? queued.attempts : 0, nextAttemptAt: 0, lastError: null
      });
      await adapter.delete("jobs", name);
      for (const ref of record.photoIds || []) await adapter.delete("photos", typeof ref === "string" ? ref : ref.id);
      return true;
    }

    async function listJobs() {
      const records = await adapter.getAll("jobs");
      return records.sort(function (a, b) {
        return String(a.name).localeCompare(String(b.name));
      });
    }

    async function getSyncMeta(key) {
      const record = await adapter.get("meta", "sync:" + key);
      return record ? clone(record.value) : null;
    }

    async function setSyncMeta(key, value) {
      await adapter.put("meta", { key: "sync:" + key, value: clone(value) });
      return true;
    }

    async function getJobRecord(name) {
      return adapter.get("jobs", name);
    }

    async function getJobByLocalId(localId) {
      const jobs = await listJobs();
      return jobs.find(job => job.localId === localId) || null;
    }

    async function applyRemoteDeletion(localId) {
      const record = await getJobByLocalId(localId);
      if (!record) return false;
      await adapter.delete("jobs", record.name);
      for (const ref of record.photoIds || []) {
        const id = typeof ref === "string" ? ref : ref.id;
        await adapter.delete("photos", id);
      }
      await adapter.delete("syncQueue", "job:" + localId);
      return true;
    }

    async function applyRemoteJob(remote, attachments) {
      if (!remote || !remote.local_id || !remote.name) throw new Error("A remote job requires a stable local ID and name.");
      const previous = await getJobByLocalId(remote.local_id);
      const name = previous ? previous.name : String(remote.name);
      const photoIds = [];
      for (const attachment of attachments || []) {
        if (!attachment || !attachment.blob) continue;
        const id = attachment.id || makeId();
        await adapter.put("photos", { id: id, blob: attachment.blob, type: attachment.blob.type || attachment.contentType });
        photoIds.push({ id: id, caption: attachment.caption || attachment.fileName || "" });
      }
      const record = {
        name: name, localId: remote.local_id,
        version: previous ? (previous.version || 1) + 1 : 1,
        updatedAt: remote.updated_at || new Date().toISOString(),
        state: clone(remote.payload || {}), photoIds: photoIds,
        remoteId: remote.id, remoteVersion: remote.version,
        syncedLocalVersion: previous ? (previous.version || 1) + 1 : 1,
        syncedAt: new Date().toISOString()
      };
      if (record.state && Array.isArray(record.state.photos)) record.state.photos = [];
      await adapter.put("jobs", record);
      const queueId = "job:" + remote.local_id;
      const queued = await adapter.get("syncQueue", queueId);
      if (queued) await adapter.delete("syncQueue", queueId);
      for (const oldRef of (previous && previous.photoIds) || []) {
        const oldId = typeof oldRef === "string" ? oldRef : oldRef.id;
        if (!photoIds.some(ref => ref.id === oldId)) await adapter.delete("photos", oldId);
      }
      return record;
    }


    async function queueAllJobsForSync() {
      const jobs = await listJobs();
      let queuedCount = 0;
      for (const job of jobs) {
        if (!job.localId) {
          job.localId = makeId();
          await adapter.put("jobs", job);
        }
        const id = "job:" + job.localId;
        const queued = await adapter.get("syncQueue", id);
        if (queued && queued.operation === "delete") continue;
        if (queued && queued.status === "conflict") continue;
        if (!queued && job.syncedLocalVersion === (job.version || 1)) continue;
        await adapter.put("syncQueue", {
          id: id, entity: "job", localId: job.localId, localVersion: job.version || 1, name: job.name,
          remoteId: job.remoteId || null, operation: "upsert",
          createdAt: queued ? queued.createdAt : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          attempts: queued ? queued.attempts : 0, nextAttemptAt: 0, lastError: null
        });
        queuedCount++;
      }
      return queuedCount;
    }

    async function markJobSynced(name, remoteId, remoteVersion, expectedVersion) {
      const record = await adapter.get("jobs", name);
      if (!record || record.version !== expectedVersion) return false;
      record.remoteId = remoteId;
      record.remoteVersion = remoteVersion;
      record.syncedLocalVersion = expectedVersion;
      record.syncedAt = new Date().toISOString();
      await adapter.put("jobs", record);
      const id = "job:" + record.localId;
      const queued = await adapter.get("syncQueue", id);
      if (queued && queued.localVersion === expectedVersion) {
        await adapter.delete("syncQueue", id);
      }
      return true;
    }

    async function recordRemoteJob(name, remoteId, remoteVersion, expectedVersion) {
      const record = await adapter.get("jobs", name);
      if (!record) return false;
      const unchanged = record.version === expectedVersion;
      record.remoteId = remoteId;
      record.remoteVersion = remoteVersion;
      if (unchanged) record.syncedLocalVersion = expectedVersion;
      record.lastRemoteSyncAt = new Date().toISOString();
      await adapter.put("jobs", record);
      return unchanged;
    }

    async function acknowledgeSyncQueueItem(id, expectedVersion) {
      const queued = await adapter.get("syncQueue", id);
      if (!queued || queued.localVersion !== expectedVersion) return false;
      await adapter.delete("syncQueue", id);
      return true;
    }
    async function listSyncQueue() {
      return (await adapter.getAll("syncQueue")).sort((a, b) =>
        String(a.createdAt).localeCompare(String(b.createdAt)));
    }

    async function updateSyncQueueItem(id, changes) {
      const current = await adapter.get("syncQueue", id);
      if (!current) return false;
      await adapter.put("syncQueue", Object.assign({}, current, clone(changes || {}), {
        id: current.id, updatedAt: new Date().toISOString()
      }));
      return true;
    }

    async function removeSyncQueueItem(id) {
      await adapter.delete("syncQueue", id);
      return true;
    }

    async function saveSyncConflict(conflict) {
      if (!conflict || !conflict.id || !conflict.local || !conflict.remote) {
        throw new Error("A sync conflict requires an id and both local and remote versions.");
      }
      const record = {
        id: String(conflict.id), entity: conflict.entity || "job",
        localId: conflict.localId || null,
        createdAt: conflict.createdAt || new Date().toISOString(),
        local: clone(conflict.local), remote: clone(conflict.remote), status: "unresolved"
      };
      await adapter.put("conflicts", record);
      return record;
    }

    async function listSyncConflicts() {
      return (await adapter.getAll("conflicts")).sort((a, b) =>
        String(a.createdAt).localeCompare(String(b.createdAt)));
    }

    async function resolveSyncConflict(id, resolution) {
      const record = await adapter.get("conflicts", id);
      if (!record) return false;
      if (!["local", "remote", "keep-both"].includes(resolution)) {
        throw new Error("Choose local, remote, or keep-both to resolve this conflict.");
      }
      await adapter.put("conflicts", Object.assign({}, record, {
        status: "resolved", resolution: resolution, resolvedAt: new Date().toISOString()
      }));
      return true;
    }

    async function getPhotoBlob(id) {
      const record = await adapter.get("photos", id);
      return record && record.blob ? record.blob : null;
    }

    async function getSettingValue(key) {
      const record = await adapter.get("settings", key);
      if (!record) return null;
      if (key === "fst-brand" && record.photoId) {
        const brand = clone(record.value || {});
        brand.lg = await readPhoto(record.photoId);
        return JSON.stringify(brand);
      }
      return typeof record.value === "string" ? record.value : JSON.stringify(record.value);
    }

    async function setItem(key, value) {
      const text = String(value);
      settingsCache[key] = text;
      if (key === "fst-brand") {
        let brand = {};
        try { brand = JSON.parse(text) || {}; } catch (e) { brand = {}; }
        const previous = await adapter.get("settings", key);
        let photoId = previous && previous.photoId ? previous.photoId : null;
        if (brand.lg && brand.lg.startsWith("data:")) {
          const oldPhotoId = photoId;
          photoId = await putPhoto(brand.lg);
          if (oldPhotoId) await adapter.delete("photos", oldPhotoId);
        }
        delete brand.lg;
        await adapter.put("settings", { key: key, value: brand, photoId: photoId });
      } else {
        await adapter.put("settings", { key: key, value: text });
      }
      return text;
    }

    function getItem(key) {
      return Object.prototype.hasOwnProperty.call(settingsCache, key) ? settingsCache[key] : null;
    }

    async function removeItem(key) {
      delete settingsCache[key];
      const record = await adapter.get("settings", key);
      if (record && record.photoId) await adapter.delete("photos", record.photoId);
      await adapter.delete("settings", key);
    }

    async function init() {
      const records = await adapter.getAll("settings");
      for (const record of records) {
        settingsCache[record.key] = await getSettingValue(record.key);
      }

      if (legacyStorage && !(await adapter.get("meta", "legacy-migration-v1"))) {
        // Validate every legacy value before writing anything or deleting source keys.
        // A parse/shape error must leave the original localStorage data untouched.
        const oldJobsText = legacyStorage.getItem("fst-jobs");
        let oldJobs = {};
        if (oldJobsText !== null && oldJobsText !== "") {
          try {
            oldJobs = JSON.parse(oldJobsText);
          } catch (error) {
            throw new Error("Legacy Sitework jobs are invalid JSON; original data was preserved.");
          }
          if (!oldJobs || typeof oldJobs !== "object" || Array.isArray(oldJobs)) {
            throw new Error("Legacy Sitework jobs have an invalid structure; original data was preserved.");
          }
          for (const name of Object.keys(oldJobs)) {
            const job = oldJobs[name];
            if (!job || typeof job !== "object" || Array.isArray(job)) {
              throw new Error("Legacy Sitework job '" + name + "' is invalid; original data was preserved.");
            }
            if (job.photos !== undefined && !Array.isArray(job.photos)) {
              throw new Error("Legacy Sitework job '" + name + "' has invalid photos; original data was preserved.");
            }
            for (const photo of job.photos || []) {
              if (!photo || typeof photo.d !== "string" || !photo.d.startsWith("data:")) {
                throw new Error("Legacy Sitework job '" + name + "' contains an invalid photo; original data was preserved.");
              }
              dataUrlToBlob(photo.d);
            }
          }
        }
        const oldSettings = {};
        for (const key of SETTING_KEYS) {
          const oldValue = legacyStorage.getItem(key);
          if (oldValue !== null) {
            if (key === "fst-brand") {
              try {
                const brand = JSON.parse(oldValue);
                if (!brand || typeof brand !== "object" || Array.isArray(brand)) throw new Error("Invalid brand.");
                if (brand.lg && (typeof brand.lg !== "string" || !brand.lg.startsWith("data:"))) {
                  throw new Error("Invalid logo.");
                }
                if (brand.lg) dataUrlToBlob(brand.lg);
              } catch (error) {
                throw new Error("Legacy Sitework branding is invalid; original data was preserved.");
              }
            }
            oldSettings[key] = oldValue;
          }
        }
        for (const name of Object.keys(oldJobs)) {
          if (!(await adapter.get("jobs", name))) await saveJob(name, oldJobs[name]);
        }
        for (const key of SETTING_KEYS) {
          if (Object.prototype.hasOwnProperty.call(oldSettings, key) && !(await adapter.get("settings", key))) {
            await setItem(key, oldSettings[key]);
          }
        }
        await adapter.put("meta", { key: "legacy-migration-v1", value: true });
        legacyStorage.removeItem("fst-jobs");
        for (const key of SETTING_KEYS) legacyStorage.removeItem(key);
      }
      ready = true;
      return true;
    }

    async function exportBackup() {
      if (!ready) throw new Error("Storage has not been initialized.");
      const records = await listJobs();
      const jobs = [];
      for (const record of records) {
        jobs.push({ name: record.name, state: await loadJob(record.name) });
      }
      const settings = {};
      for (const key of SETTING_KEYS) {
        const value = getItem(key);
        if (value !== null) settings[key] = value;
      }
      return {
        format: "sitework-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        jobs: jobs,
        settings: settings
      };
    }

    async function restoreBackup(backup) {
      if (!backup || backup.format !== "sitework-backup" || backup.version !== 1 ||
          !Array.isArray(backup.jobs) || !backup.settings || typeof backup.settings !== "object") {
        throw new Error("This is not a supported Sitework backup.");
      }
      for (const job of backup.jobs) {
        if (!job || typeof job.name !== "string" || !job.name.trim() || !job.state || typeof job.state !== "object") {
          throw new Error("The backup contains an invalid job.");
        }
        for (const photo of job.state.photos || []) {
          if (!photo || typeof photo.d !== "string" || !photo.d.startsWith("data:")) {
            throw new Error("The backup contains an invalid photo.");
          }
          dataUrlToBlob(photo.d);
        }
      }
      const replacement = {
        jobs: [], photos: [], settings: [],
        meta: [{ key: "legacy-migration-v1", value: true }],
        syncQueue: await adapter.getAll("syncQueue"),
        conflicts: await adapter.getAll("conflicts")
      };
      for (const job of backup.jobs) {
        const state = clone(job.state);
        const photoRefs = [];
        for (const photo of state.photos || []) {
          const id = makeId();
          const blob = dataUrlToBlob(photo.d);
          replacement.photos.push({ id: id, blob: blob, type: blob.type });
          photoRefs.push({ id: id, caption: photo.c || "" });
        }
        state.photos = [];
        const localId = makeId();
        replacement.jobs.push({
          name: job.name.trim(), localId: localId, version: 1,
          updatedAt: new Date().toISOString(), state: state, photoIds: photoRefs
        });
        replacement.syncQueue.push({
          id: "job:" + localId, entity: "job", localId: localId,
          name: job.name.trim(), remoteId: null, operation: "upsert",
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          attempts: 0, nextAttemptAt: 0, lastError: null
        });
      }
      for (const key of Object.keys(backup.settings)) {
        if (!SETTING_KEYS.includes(key)) continue;
        const value = String(backup.settings[key]);
        if (key === "fst-brand") {
          let brand = {};
          try { brand = JSON.parse(value) || {}; } catch (e) { brand = {}; }
          let photoId = null;
          if (brand.lg && brand.lg.startsWith("data:")) {
            photoId = makeId();
            const blob = dataUrlToBlob(brand.lg);
            replacement.photos.push({ id: photoId, blob: blob, type: blob.type });
          }
          delete brand.lg;
          replacement.settings.push({ key: key, value: brand, photoId: photoId });
        } else {
          replacement.settings.push({ key: key, value: value });
        }
      }
      if (typeof adapter.replaceAll === "function") {
        await adapter.replaceAll(replacement);
      } else {
        for (const store of STORES) await adapter.clear(store);
        for (const store of STORES) {
          for (const record of replacement[store]) await adapter.put(store, record);
        }
      }
      Object.keys(settingsCache).forEach(function (key) { delete settingsCache[key]; });
      for (const record of replacement.settings) {
        settingsCache[record.key] = await getSettingValue(record.key);
      }
      return backup.jobs.length;
    }

    return {
      init: init,
      saveJob: saveJob,
      loadJob: loadJob,
      deleteJob: deleteJob,
      listJobs: listJobs,
      getItem: getItem,
      setItem: setItem,
      listSyncQueue: listSyncQueue,
      getJobRecord: getJobRecord,
      getSyncMeta: getSyncMeta,
      setSyncMeta: setSyncMeta,
      getJobByLocalId: getJobByLocalId,
      applyRemoteJob: applyRemoteJob,
      applyRemoteDeletion: applyRemoteDeletion,
      queueAllJobsForSync: queueAllJobsForSync,
      markJobSynced: markJobSynced,
      recordRemoteJob: recordRemoteJob,
      acknowledgeSyncQueueItem: acknowledgeSyncQueueItem,
      updateSyncQueueItem: updateSyncQueueItem,
      removeSyncQueueItem: removeSyncQueueItem,
      saveSyncConflict: saveSyncConflict,
      listSyncConflicts: listSyncConflicts,
      resolveSyncConflict: resolveSyncConflict,
      getPhotoBlob: getPhotoBlob,
      removeItem: removeItem,
      exportBackup: exportBackup,
      restoreBackup: restoreBackup,
      close: async function () {
        if (typeof adapter.close === "function") await adapter.close();
        ready = false;
      },
      _ready: function () { return ready; }
    };
  }

  function createIndexedDbStorage(indexedDB, legacyStorage) {
    if (!indexedDB) {
      return createStorage({
        get: async function () { return null; },
        getAll: async function () { return []; },
        put: async function () { throw new Error("IndexedDB is unavailable."); },
        delete: async function () {},
        clear: async function () {}
      }, null);
    }

    let dbPromise;
    function openDb() {
      if (!dbPromise) {
        dbPromise = new Promise(function (resolve, reject) {
          const request = indexedDB.open(DB_NAME, DB_VERSION);
          request.onupgradeneeded = function () {
            const db = request.result;
            if (!db.objectStoreNames.contains("jobs")) db.createObjectStore("jobs", { keyPath: "name" });
            if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
            if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
            if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
            if (!db.objectStoreNames.contains("syncQueue")) db.createObjectStore("syncQueue", { keyPath: "id" });
            if (!db.objectStoreNames.contains("conflicts")) db.createObjectStore("conflicts", { keyPath: "id" });
          };
          request.onsuccess = function () {
            const db = request.result;
            db.onversionchange = function () { db.close(); dbPromise = null; };
            resolve(db);
          };
          request.onerror = function () { reject(request.error || new Error("Unable to open Sitework storage.")); };
          request.onblocked = function () { reject(new Error("Sitework storage upgrade is blocked by another open tab.")); };
        });
      }
      return dbPromise;
    }

    async function request(store, mode, action) {
      const db = await openDb();
      return new Promise(function (resolve, reject) {
        let result;
        let settled = false;
        const fail = function (error) {
          if (settled) return;
          settled = true;
          reject(error || new Error("Storage transaction failed."));
        };
        let tx;
        try {
          tx = db.transaction(store, mode);
          const req = action(tx.objectStore(store));
          req.onsuccess = function () { result = req.result; };
          req.onerror = function () { fail(req.error); };
          tx.oncomplete = function () {
            if (settled) return;
            settled = true;
            resolve(result);
          };
          tx.onerror = function () { fail(tx.error); };
          tx.onabort = function () { fail(tx.error || new Error("Storage transaction aborted.")); };
        } catch (error) {
          fail(error);
        }
      });
    }

    const adapter = {
      get: function (store, key) { return request(store, "readonly", s => s.get(key)); },
      getAll: function (store) { return request(store, "readonly", s => s.getAll()); },
      put: function (store, value) { return request(store, "readwrite", s => s.put(value)); },
      delete: function (store, key) { return request(store, "readwrite", s => s.delete(key)); },
      clear: function (store) { return request(store, "readwrite", s => s.clear()); },
      close: async function () {
        if (dbPromise) {
          const db = await dbPromise;
          db.close();
          dbPromise = null;
        }
      },
      replaceAll: async function (records) {
        const db = await openDb();
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(STORES, "readwrite");
          for (const store of STORES) {
            const objectStore = tx.objectStore(store);
            objectStore.clear();
            for (const record of records[store]) objectStore.put(record);
          }
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error || new Error("Backup restore failed.")); };
          tx.onabort = function () { reject(tx.error || new Error("Backup restore was cancelled.")); };
        });
      }
    };
    return createStorage(adapter, legacyStorage);
  }

  return { createStorage: createStorage, createIndexedDbStorage: createIndexedDbStorage };
});
