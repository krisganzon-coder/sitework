const test = require("node:test");
const assert = require("node:assert/strict");
const { createStorage, createIndexedDbStorage } = require("../public/scripts/storage.js");
const { indexedDB } = require("fake-indexeddb");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { Script } = require("node:vm");

function memoryAdapter(failReplace = false) {
  const stores = new Map(["jobs", "photos", "settings", "meta", "syncQueue", "conflicts"].map(name => [name, new Map()]));
  const keyFor = (store, value) => store === "jobs" ? value.name : (store === "photos" || store === "syncQueue" || store === "conflicts") ? value.id : value.key;
  const copy = value => value === undefined ? undefined : structuredClone(value);
  return {
    stores,
    async get(store, key) { return copy(stores.get(store).get(key)); },
    async getAll(store) { return [...stores.get(store).values()].map(copy); },
    async put(store, value) { stores.get(store).set(keyFor(store, value), copy(value)); },
    async delete(store, key) { stores.get(store).delete(key); },
    async clear(store) { stores.get(store).clear(); },
    async replaceAll(records) {
      if (failReplace) throw new Error("Simulated storage quota failure.");
      for (const name of stores.keys()) {
        stores.get(name).clear();
        for (const value of records[name]) stores.get(name).set(keyFor(name, value), copy(value));
      }
    }
  };
}

function legacyStorage(values) {
  const data = new Map(Object.entries(values));
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    has(key) { return data.has(key); }
  };
}

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const LOGO = "data:image/png;base64,iVBORw0KGgo=";

test("application and storage scripts parse without syntax errors", () => {
  const app = readFileSync(path.join(__dirname, "../public/scripts/sitework-app.js"), "utf8");
  const storage = readFileSync(path.join(__dirname, "../public/scripts/storage.js"), "utf8");
  assert.doesNotThrow(() => new Script(app));
  assert.doesNotThrow(() => new Script(storage));
});

test("migrates and persists data through the IndexedDB API", async () => {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("sitework-local");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Test database deletion was blocked."));
  });

  const legacy = legacyStorage({
    "fst-jobs": JSON.stringify({
      "IndexedDB field job": {
        F: { jn: "IndexedDB field job" },
        photos: [{ d: PHOTO, c: "East boundary" }]
      }
    }),
    "fst-role": "S",
    "fst-brand": JSON.stringify({ co: "Sitework", lg: LOGO })
  });

  let firstSession;
  let secondSession;
  try {
    firstSession = createIndexedDbStorage(indexedDB, legacy);
    await firstSession.init();

    const migrated = await firstSession.loadJob("IndexedDB field job");
    assert.equal(migrated.photos[0].d, PHOTO);
    assert.equal(migrated.photos[0].c, "East boundary");
    assert.equal(firstSession.getItem("fst-role"), "S");
    assert.equal(JSON.parse(firstSession.getItem("fst-brand")).lg, LOGO);
    assert.equal(legacy.has("fst-jobs"), false);

    const backup = await firstSession.exportBackup();
    secondSession = createIndexedDbStorage(indexedDB, null);
    await secondSession.init();

    assert.equal((await secondSession.listJobs()).length, 1);
    assert.equal((await secondSession.loadJob("IndexedDB field job")).photos[0].c, "East boundary");

    await secondSession.saveJob("Temporary job", { F: {}, photos: [] });
    assert.equal(await secondSession.restoreBackup(backup), 1);
    assert.equal(await secondSession.loadJob("Temporary job"), null);
    assert.equal((await secondSession.loadJob("IndexedDB field job")).photos[0].d, PHOTO);
  } finally {
    if (firstSession) await firstSession.close();
    if (secondSession) await secondSession.close();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase("sitework-local");
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Test database cleanup was blocked."));
    });
  }
});

test("migrates legacy jobs, photos and settings once", async () => {
  const adapter = memoryAdapter();
  const legacy = legacyStorage({
    "fst-jobs": JSON.stringify({
      "Old field job": { F: { jn: "Old field job" }, photos: [{ d: PHOTO, c: "North boundary" }] }
    }),
    "fst-role": "S",
    "fst-brand": JSON.stringify({ co: "Sitework Surveys", ct: "office@example.test", lg: LOGO })
  });
  const storage = createStorage(adapter, legacy);

  await storage.init();

  assert.equal(legacy.has("fst-jobs"), false);
  assert.equal(legacy.has("fst-role"), false);
  assert.equal(storage.getItem("fst-role"), "S");
  const brand = JSON.parse(storage.getItem("fst-brand"));
  assert.equal(brand.co, "Sitework Surveys");
  assert.equal(brand.lg, LOGO);

  const storedJob = await adapter.get("jobs", "Old field job");
  assert.deepEqual(storedJob.state.photos, []);
  assert.equal(storedJob.photoIds.length, 1);
  const storedPhoto = await adapter.get("photos", storedJob.photoIds[0].id);
  assert.ok(storedPhoto.blob instanceof Blob);
  assert.equal(storedPhoto.blob.type, "image/jpeg");

  const loaded = await storage.loadJob("Old field job");
  assert.equal(loaded.photos[0].d, PHOTO);
  assert.equal(loaded.photos[0].c, "North boundary");

  await storage.init();
  assert.equal((await storage.listJobs()).length, 1);
});

test("preserves malformed legacy jobs and does not mark migration complete", async () => {
  const adapter = memoryAdapter();
  const legacy = legacyStorage({ "fst-jobs": "{not valid json" });
  const storage = createStorage(adapter, legacy);

  await assert.rejects(storage.init(), /invalid JSON.*preserved/);
  assert.equal(legacy.getItem("fst-jobs"), "{not valid json");
  assert.equal(await adapter.get("meta", "legacy-migration-v1"), undefined);
  assert.equal((await adapter.getAll("jobs")).length, 0);
});

test("preflights legacy settings before migrating or removing source data", async () => {
  const adapter = memoryAdapter();
  const legacy = legacyStorage({
    "fst-jobs": JSON.stringify({ "Safe job": { F: {}, photos: [] } }),
    "fst-brand": "{broken"
  });
  const storage = createStorage(adapter, legacy);

  await assert.rejects(storage.init(), /branding is invalid.*preserved/);
  assert.notEqual(legacy.getItem("fst-jobs"), null);
  assert.equal(legacy.getItem("fst-brand"), "{broken");
  assert.equal(await adapter.get("meta", "legacy-migration-v1"), undefined);
  assert.equal((await adapter.getAll("jobs")).length, 0);
});

test("saves photos as blobs and removes old blobs when a job is replaced", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();

  await storage.saveJob("Site A", { F: {}, photos: [{ d: PHOTO, c: "Before" }] });
  const first = await adapter.get("jobs", "Site A");
  assert.equal((await adapter.getAll("photos")).length, 1);
  assert.deepEqual(first.state.photos, []);

  await storage.saveJob("Site A", { F: { note: "updated" }, photos: [{ d: PHOTO, c: "After" }] });
  const second = await adapter.get("jobs", "Site A");
  assert.equal((await adapter.getAll("photos")).length, 1);
  assert.notEqual(first.photoIds[0].id, second.photoIds[0].id);
  assert.equal((await storage.loadJob("Site A")).photos[0].c, "After");
});

test("exports and restores a complete backup with jobs, settings and photos", async () => {
  const sourceAdapter = memoryAdapter();
  const source = createStorage(sourceAdapter, null);
  await source.init();
  await source.saveJob("Bridge survey", { F: { crs: "ptm" }, photos: [{ d: PHOTO, c: "Pier 1" }] });
  await source.setItem("fst-role", "S");
  await source.setItem("fst-brand", JSON.stringify({ co: "Sitework", lg: LOGO }));

  const backup = await source.exportBackup();
  assert.equal(backup.format, "sitework-backup");
  assert.equal(backup.version, 1);
  assert.equal(backup.jobs.length, 1);
  assert.equal(backup.jobs[0].state.photos[0].d, PHOTO);

  const targetAdapter = memoryAdapter();
  const target = createStorage(targetAdapter, null);
  await target.init();
  await target.saveJob("Replace me", { F: {}, photos: [] });
  const restoredCount = await target.restoreBackup(backup);

  assert.equal(restoredCount, 1);
  assert.equal((await target.listJobs()).length, 1);
  assert.equal((await target.loadJob("Bridge survey")).photos[0].c, "Pier 1");
  assert.equal(target.getItem("fst-role"), "S");
  assert.equal(JSON.parse(target.getItem("fst-brand")).lg, LOGO);
  assert.equal(await target.loadJob("Replace me"), null);
});

test("rejects unsupported or malformed backups without clearing existing data", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Keep me", { F: {}, photos: [] });

  await assert.rejects(
    storage.restoreBackup({ format: "other", version: 1, jobs: [], settings: {} }),
    /supported Sitework backup/
  );
  await assert.rejects(
    storage.restoreBackup({ format: "sitework-backup", version: 1, jobs: [{ name: "", state: {} }], settings: {} }),
    /invalid job/
  );
  await assert.rejects(
    storage.restoreBackup({ format: "sitework-backup", version: 1, jobs: [{ name: "Bad photo", state: { photos: [{ d: "not-a-data-url" }] } }], settings: {} }),
    /invalid photo/
  );
  assert.ok(await storage.loadJob("Keep me"));
});

test("keeps existing data when an atomic backup replacement fails", async () => {
  const adapter = memoryAdapter(true);
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Keep existing", { F: { note: "safe" }, photos: [] });

  const backup = {
    format: "sitework-backup",
    version: 1,
    jobs: [{ name: "Replacement", state: { F: {}, photos: [] } }],
    settings: {}
  };

  await assert.rejects(storage.restoreBackup(backup), /quota failure/);
  assert.ok(await storage.loadJob("Keep existing"));
  assert.equal(await storage.loadJob("Replacement"), null);
});


test("queues job changes locally and coalesces repeated edits", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Queue test", { F: { note: "first" }, photos: [] });
  const first = (await storage.listSyncQueue())[0];
  assert.equal(first.operation, "upsert");
  assert.equal(first.attempts, 0);
  await storage.saveJob("Queue test", { F: { note: "second" }, photos: [] });
  const queue = await storage.listSyncQueue();
  assert.equal(queue.length, 1);
  assert.equal(queue[0].localId, first.localId);
  assert.equal((await storage.listJobs())[0].localId, first.localId);
});

test("deleting a job leaves a durable tombstone in the local sync queue", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Delete queue test", { F: {}, photos: [] });
  const record = (await storage.listJobs())[0];
  assert.equal(await storage.deleteJob("Delete queue test"), true);
  const queue = await storage.listSyncQueue();
  assert.equal(queue.length, 1);
  assert.equal(queue[0].operation, "delete");
  assert.equal(queue[0].localId, record.localId);
  assert.equal(await storage.loadJob("Delete queue test"), null);
});

test("preserves both versions in a conflict archive and requires explicit resolution", async () => {
  const storage = createStorage(memoryAdapter(), null);
  await storage.init();
  await storage.saveSyncConflict({
    id: "conflict-1", localId: "local-1",
    local: { version: 3, payload: { note: "local edit" } },
    remote: { version: 4, payload: { note: "remote edit" } }
  });
  await assert.rejects(storage.resolveSyncConflict("conflict-1", "overwrite"), /Choose local/);
  const saved = (await storage.listSyncConflicts())[0];
  assert.equal(saved.status, "unresolved");
  assert.equal(saved.local.payload.note, "local edit");
  assert.equal(saved.remote.payload.note, "remote edit");
  assert.equal(await storage.resolveSyncConflict("conflict-1", "keep-both"), true);
  assert.equal((await storage.listSyncConflicts())[0].resolution, "keep-both");
});

test("IndexedDB schema upgrade creates durable sync and conflict stores", async () => {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("sitework-local");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
  const storage = createIndexedDbStorage(indexedDB, null);
  try {
    await storage.init();
    await storage.saveJob("IndexedDB queue", { F: {}, photos: [] });
    assert.equal((await storage.listSyncQueue()).length, 1);
    await storage.saveSyncConflict({
      id: "idb-conflict", local: { version: 1 }, remote: { version: 2 }
    });
    assert.equal((await storage.listSyncConflicts()).length, 1);
  } finally {
    await storage.close();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase("sitework-local");
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
  }
});


test("initial sync queueing is explicit and sync acknowledgement cannot erase newer edits", async () => {
  const storage = createStorage(memoryAdapter(), null);
  await storage.init();
  await storage.saveJob("Existing local job", { F: { note: "v1" }, photos: [] });
  const initial = (await storage.listSyncQueue())[0];
  assert.equal(initial.localVersion, 1);
  assert.equal(await storage.markJobSynced("Existing local job", "remote-1", 1, 1), true);
  assert.equal((await storage.listSyncQueue()).length, 0);
  await storage.saveJob("Existing local job", { F: { note: "v2" }, photos: [] });
  const changed = (await storage.listSyncQueue())[0];
  assert.equal(changed.localVersion, 2);
  assert.equal(await storage.markJobSynced("Existing local job", "remote-1", 2, 1), false);
  assert.equal((await storage.listSyncQueue()).length, 1);
  assert.equal(await storage.queueAllJobsForSync(), 1);
  assert.equal((await storage.listSyncQueue()).length, 1);
  assert.equal((await storage.listSyncQueue())[0].localVersion, 2);
});


test("upgrades existing version-one IndexedDB jobs without losing them", async () => {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("sitework-local");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("sitework-local", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const jobs = db.createObjectStore("jobs", { keyPath: "name" });
      db.createObjectStore("photos", { keyPath: "id" });
      db.createObjectStore("settings", { keyPath: "key" });
      db.createObjectStore("meta", { keyPath: "key" });
      jobs.put({
        name: "Pre-sync job", version: 1, updatedAt: new Date().toISOString(),
        state: { F: { note: "keep me" }, photos: [] }, photoIds: []
      });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });
  const storage = createIndexedDbStorage(indexedDB, null);
  try {
    await storage.init();
    assert.equal((await storage.loadJob("Pre-sync job")).F.note, "keep me");
    assert.equal(await storage.queueAllJobsForSync(), 1);
    const queued = (await storage.listSyncQueue())[0];
    assert.equal(queued.operation, "upsert");
    assert.ok(queued.localId);
  } finally {
    await storage.close();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase("sitework-local");
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
  }
});

test("already-synced local jobs are not re-queued on the next manual sync", async () => {
  const storage = createStorage(memoryAdapter(), null);
  await storage.init();
  await storage.saveJob("Synced once", { F: {}, photos: [] });
  const item = (await storage.listSyncQueue())[0];
  assert.equal(await storage.recordRemoteJob("Synced once", "remote-1", 1, 1), true);
  assert.equal(await storage.acknowledgeSyncQueueItem(item.id, 1), true);
  await storage.queueAllJobsForSync();
  assert.equal((await storage.listSyncQueue()).length, 0);
  await storage.saveJob("Synced once", { F: { note: "new edit" }, photos: [] });
  assert.equal((await storage.listSyncQueue())[0].localVersion, 2);
});

test("remote checkpoint survives a concurrent local edit without marking it synced", async () => {
  const storage = createStorage(memoryAdapter(), null);
  await storage.init();
  await storage.saveJob("Concurrent edit", { F: { note: "first" }, photos: [] });
  await storage.saveJob("Concurrent edit", { F: { note: "second" }, photos: [] });
  assert.equal(await storage.recordRemoteJob("Concurrent edit", "remote-2", 4, 1), false);
  const record = await storage.getJobRecord("Concurrent edit");
  assert.equal(record.remoteVersion, 4);
  assert.notEqual(record.syncedLocalVersion, record.version);
});

test("downloads a remote job into IndexedDB without queuing an upload", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  const blob = new Blob(["remote-photo"], { type: "image/jpeg" });
  const remote = {
    id: "remote-job-1", local_id: "stable-local-id", name: "Remote bridge",
    version: 7, updated_at: "2026-12-31T00:00:00.000Z",
    payload: { fields: { note: "from cloud" }, photos: [] }
  };
  const record = await storage.applyRemoteJob(remote, [
    { id: "remote-attachment-1", blob, fileName: "site-photo.jpg" }
  ]);
  assert.equal(record.localId, "stable-local-id");
  assert.equal(record.remoteId, "remote-job-1");
  assert.equal(record.remoteVersion, 7);
  assert.equal(record.syncedLocalVersion, record.version);
  assert.equal(record.state.fields.note, "from cloud");
  assert.equal(record.photoIds.length, 1);
  assert.equal((await storage.getPhotoBlob("remote-attachment-1")).size, blob.size);
  assert.equal((await storage.listSyncQueue()).length, 0);
});

test("remote refresh updates the matching local job and removes replaced photo blobs", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Existing bridge", { F: { note: "old" }, photos: [{ d: PHOTO, c: "Old image" }] });
  const local = await storage.getJobRecord("Existing bridge");
  const queued = (await storage.listSyncQueue())[0];
  await storage.acknowledgeSyncQueueItem(queued.id, queued.localVersion);
  await storage.recordRemoteJob(local.name, "remote-job-2", 1, local.version);
  const oldPhotoId = local.photoIds[0].id;
  const remote = {
    id: "remote-job-2", local_id: local.localId, name: "Existing bridge",
    version: 3, payload: { F: { note: "updated from cloud" }, photos: [] }
  };
  const record = await storage.applyRemoteJob(remote, []);
  assert.equal(record.name, "Existing bridge");
  assert.equal(record.state.F.note, "updated from cloud");
  assert.equal(record.remoteVersion, 3);
  assert.equal(await storage.getPhotoBlob(oldPhotoId), null);
  assert.equal((await storage.listSyncQueue()).length, 0);
});

test("remote deletion removes only the matching clean local job and its blobs", async () => {
  const adapter = memoryAdapter();
  const storage = createStorage(adapter, null);
  await storage.init();
  await storage.saveJob("Deleted remotely", { F: {}, photos: [{ d: PHOTO, c: "Image" }] });
  const record = await storage.getJobRecord("Deleted remotely");
  const queue = (await storage.listSyncQueue())[0];
  await storage.acknowledgeSyncQueueItem(queue.id, queue.localVersion);
  assert.equal(await storage.applyRemoteDeletion(record.localId), true);
  assert.equal(await storage.loadJob("Deleted remotely"), null);
  assert.equal(await storage.getPhotoBlob(record.photoIds[0].id), null);
  assert.equal((await storage.listSyncQueue()).length, 0);
});

test("stores cloud sync checkpoints in IndexedDB metadata", async () => {
  const storage = createStorage(memoryAdapter(), null);
  await storage.init();
  await storage.setSyncMeta("setting:fst-role", { value: "S", remoteVersion: 2 });
  assert.deepEqual(await storage.getSyncMeta("setting:fst-role"), { value: "S", remoteVersion: 2 });
});
