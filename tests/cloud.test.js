"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const{createController}=require("../public/scripts/cloud.js");
function harness(config){const nodes={},storage={_ready:()=>true,setItem:async(k,v)=>{storage.value=[k,v]},queueAllJobsForSync:async()=>0},root={SITEWORK_SUPABASE_CONFIG:config,location:{origin:"https://sitework.example",pathname:"/"},SiteworkStorage:storage,document:{getElementById:id=>nodes[id]||(nodes[id]={hidden:false,textContent:"",className:"",value:"",checked:false,addEventListener(){},querySelector(){return null}})}};return{root,nodes,storage,controller:createController(root,{createClient:()=>({auth:{getUser:async()=>({data:{user:{email:"test@example.com"}}}),signInWithOtp:async()=>({error:null}),signOut:async()=>({error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})})}}
test("cloud integration stays disabled when deployment config is absent",async()=>{const h=harness({});assert.equal(h.controller.isConfigured(),false);assert.equal(await h.controller.init(),false);assert.match(h.nodes["cloud-status"].textContent,/not configured/i)});
test("email sign-in validates the address before contacting auth",async()=>{const h=harness({url:"https://example.supabase.co",publishableKey:"sb_publishable_test_key"});await assert.rejects(h.controller.signIn("not-an-email"),/valid email/i)});
test("sync consent is stored locally only after checking the authenticated user",async()=>{const h=harness({url:"https://example.supabase.co",publishableKey:"sb_publishable_test_key"});await h.controller.init();assert.equal(await h.controller.saveSyncConsent(true),true);assert.deepEqual(h.storage.value,["sitework-cloud-sync-consent","true"]);assert.match(h.nodes["cloud-status"].textContent,/queued but not uploaded/i)});

test("sync creates a workspace and project before uploading a queued job",async()=>{
  const db={workspaces:[],workspace_members:[],projects:[],jobs:[],attachments:[],workspace_settings:[]};
  let nextId=0;
  class Query{
    constructor(table){this.table=table;this.action="select";this.values=[];this.filters=[];this.returning=false;}
    select(){this.returning=true;return this;}
    insert(values){this.action="insert";this.values=Array.isArray(values)?values:[values];return this;}
    eq(k,v){this.filters.push([k,v]);return this;}
    is(k,v){this.filters.push([k,v]);return this;}
    limit(){return this;}
    async run(single){
      const rows=db[this.table];
      if(this.action==="select"){const found=rows.filter(r=>this.filters.every(([k,v])=>r[k]===v));return{data:single?(found[0]||null):found,error:null};}
      const made=this.values.map(v=>{const r={...v,id:v.id||"row-"+(++nextId)};if(this.table==="jobs"){r.version=1;r.deleted_at=null;}rows.push(r);return r;});
      return{data:this.returning?(single?made[0]:made):null,error:null};
    }
    maybeSingle(){return this.run(true);}
    single(){return this.run(true);}
    then(ok,no){return this.run(false).then(ok,no);}
  }
  const client={
    auth:{getUser:async()=>({data:{user:{id:"user-1"}},error:null})},
    from:t=>new Query(t),
    rpc:async()=>({data:[],error:null}),
    storage:{from:()=>({upload:async()=>({data:{},error:null})})}
  };
  const queue=[{id:"job:local-1",localId:"local-1",localVersion:1,name:"Bridge",operation:"upsert",attempts:0}];
  const record={name:"Bridge",localId:"local-1",version:1,state:{note:"local"},photoIds:[]};
  const values={"sitework-cloud-sync-consent":"true"};
  const storage={
    _ready:()=>true,getItem:k=>values[k]||null,setItem:async(k,v)=>{values[k]=v;},
    queueAllJobsForSync:async()=>1,listSyncQueue:async()=>queue.map(x=>({...x})),
    getJobRecord:async()=>record,recordRemoteJob:async(n,id,v,expected)=>{record.remoteId=id;record.remoteVersion=v;record.syncedLocalVersion=expected;return true;},
    acknowledgeSyncQueueItem:async(id,v)=>{const i=queue.findIndex(x=>x.id===id&&x.localVersion===v);if(i<0)return false;queue.splice(i,1);return true;},
    updateSyncQueueItem:async()=>true,saveSyncConflict:async()=>{},getPhotoBlob:async()=>null,
    getJobByLocalId:async id=>id===record.localId?record:null,applyRemoteJob:async()=>{},listSyncConflicts:async()=>[],resolveSyncConflict:async()=>true,
    getSyncMeta:async()=>null,setSyncMeta:async()=>true
  };
  const root={SITEWORK_SUPABASE_CONFIG:{url:"https://sitework.example.supabase.co",publishableKey:"publishable-test-key"},SiteworkStorage:storage,location:{origin:"https://sitework.example",pathname:"/"},navigator:{onLine:true},crypto:{randomUUID:()=>"conflict-1"}};
  const cloud=createController(root,{createClient:()=>client});
  const result=await cloud.syncNow();
  assert.equal(result.synced,1);
  assert.equal(result.remaining,0);
  assert.equal(db.workspaces.length,1);
  assert.equal(db.workspace_members.length,1);
  assert.equal(db.projects.length,1);
  assert.equal(db.jobs.length,1);
  assert.equal(db.jobs[0].payload.note,"local");
});

test("remote pull downloads cloud job rows and private attachments", async () => {
  const remote = {
    id: "remote-2", local_id: "local-2", project_id: "project-1",
    name: "Cloud-only job", version: 4, deleted_at: null,
    payload: { fields: { note: "from another device" } }
  };
  const blob = new Blob(["remote attachment"], { type: "image/jpeg" });
  const tables = {
    jobs: [remote],
    attachments: [{ id: "attachment-1", job_id: "remote-2", storage_path: "workspace/project/remote-2/photo.jpg", content_type: "image/jpeg", file_name: "photo.jpg" }]
  };
  const client = {
    from(table) {
      const filters = [];
      return {
        select() { return this; },
        eq(key, value) { filters.push([key, value]); return this; },
        is(key, value) { filters.push([key, value]); return this; },
        then(resolve) {
          const rows = (tables[table] || []).filter(row => filters.every(([key, value]) => row[key] === value));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        }
      };
    },
    storage: { from: () => ({ download: async () => ({ data: blob, error: null }) }) }
  };
  let applied = null;
  const storage = {
    getJobByLocalId: async () => null,
    applyRemoteJob: async (job, attachments) => { applied = { job, attachments }; },
    listSyncConflicts: async () => []
  };
  const root = {
    SITEWORK_SUPABASE_CONFIG: { url: "https://sitework.example.supabase.co", publishableKey: "publishable-test-key" },
    SiteworkStorage: storage, location: { origin: "https://sitework.example", pathname: "/" }
  };
  const cloud = createController(root, { createClient: () => client });
  const result = await cloud.pullRemoteJobs(client, storage, "project-1");
  assert.equal(result.downloaded, 1);
  assert.equal(applied.job.id, "remote-2");
  assert.equal(applied.attachments.length, 1);
  assert.equal(applied.attachments[0].blob.size, blob.size);
});

test("remote pull archives local edits instead of overwriting them", async () => {
  const remote = { id: "remote-3", local_id: "local-3", project_id: "project-1", name: "Shared job", version: 5, deleted_at: null, payload: { note: "cloud" } };
  const client = {
    from: () => ({
      select() { return this; }, eq() { return this; }, is() { return this; },
      then(resolve) { return Promise.resolve({ data: [remote], error: null }).then(resolve); }
    })
  };
  const conflicts = [];
  const storage = {
    getJobByLocalId: async () => ({ localId: "local-3", name: "Shared job", version: 2, syncedLocalVersion: 1, remoteVersion: 4, state: { note: "local" }, photoIds: [] }),
    listSyncConflicts: async () => conflicts,
    saveSyncConflict: async value => { conflicts.push(value); return value; },
    updateSyncQueueItem: async () => true,
    updateSyncQueueItem: async () => true
  };
  const root = { SITEWORK_SUPABASE_CONFIG: { url: "https://sitework.example.supabase.co", publishableKey: "publishable-test-key" } };
  const cloud = createController(root, { createClient: () => client });
  const result = await cloud.pullRemoteJobs(client, storage, "project-1");
  assert.equal(result.conflicts, 1);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].local.state.note, "local");
  assert.equal(conflicts[0].remote.payload.note, "cloud");
});

test("remote attachment cleanup removes stale objects and metadata but keeps current photos", async () => {
  const attachments = [
    { id: "keep", job_id: "job", storage_path: "workspace/project/job/photo-current.jpg" },
    { id: "stale", job_id: "job", storage_path: "workspace/project/job/photo-old.jpg" }
  ];
  let removedPaths = [], deletedIds = [];
  const sb = {
    from(table) {
      const filters = [];
      let deleting = false, ids = [];
      const query = {
        select() { return query; },
        delete() { deleting = true; return query; },
        eq(key, value) { filters.push([key, value]); return query; },
        in(key, values) { ids = values; return query; },
        then(resolve, reject) {
          if (deleting) { deletedIds = ids; return Promise.resolve({ data: ids, error: null }).then(resolve, reject); }
          const rows = attachments.filter(row => filters.every(([key, value]) => row[key] === value));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        }
      };
      return query;
    },
    storage: { from: () => ({ remove: async paths => { removedPaths = paths; return { data: paths, error: null }; } }) }
  };
  const cloud = createController({}, {});
  const count = await cloud.cleanupRemoteAttachments(sb, {
    id: "job", workspace_id: "workspace", project_id: "project"
  }, { photoIds: [{ id: "photo-current" }] });
  assert.equal(count, 1);
  assert.deepEqual(removedPaths, ["workspace/project/job/photo-old.jpg"]);
  assert.deepEqual(deletedIds, ["stale"]);
});

test("workspace member actions call server-validated RPCs", async () => {
  const calls = [];
  const storage = { _ready: () => true, getItem: key => key === "sitework-cloud-workspace-id" ? "workspace-1" : null };
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "owner-1" } }, error: null }),
      signInWithOtp: async args => { calls.push({ name: "signInWithOtp", args }); return { error: null }; }
    },
    rpc: async (name, args) => { calls.push({ name, args }); return { data: "invitation-1", error: null }; }
  };
  const root = {
    SITEWORK_SUPABASE_CONFIG: { url: "https://sitework.example.supabase.co", publishableKey: "publishable-test-key" },
    SiteworkStorage: storage,
    location: { origin: "https://sitework.example", pathname: "/" }
  };
  const cloud = createController(root, { createClient: () => client });
  await cloud.addTeamMember(" teammate@example.com ", "editor");
  assert.equal(calls[0].name, "create_workspace_invitation");
  assert.equal(calls[0].args.p_workspace_id, "workspace-1");
  assert.equal(calls[0].args.p_email, "teammate@example.com");
  assert.equal(calls[0].args.p_role, "editor");
});

test("background scheduler registers online and periodic triggers without starting an upload itself", () => {
  const listeners = {};
  let interval = null;
  const root = {
    SITEWORK_SUPABASE_CONFIG: {},
    addEventListener: (name, callback) => { listeners[name] = callback; },
    setInterval: (callback, delay) => { interval = { callback, delay }; return 1; },
    document: { addEventListener() {}, visibilityState: "visible" }
  };
  const cloud = createController(root, {});
  cloud.scheduleBackgroundSync();
  assert.equal(typeof listeners.online, "function");
  assert.equal(interval.delay, 15 * 60 * 1000);
});

test("workspace settings pull cloud changes while excluding local license data", async () => {
  const rows = [{ id: "setting-1", workspace_id: "workspace-1", setting_key: "fst-role", value: "W", version: 3 }];
  const values = { "fst-role": "S", "fst-lic": "device-license" };
  const checkpoints = { "setting:fst-role": { value: "S", remoteVersion: 2 } };
  const storage = {
    getItem: key => values[key] ?? null,
    setItem: async (key, value) => { values[key] = value; },
    getSyncMeta: async key => checkpoints[key] || null,
    setSyncMeta: async (key, value) => { checkpoints[key] = value; },
    listSyncConflicts: async () => [],
    saveSyncConflict: async () => {}
  };
  const client = {
    from: table => ({
      select() { return this; },
      eq() { return this; },
      then(resolve) { return Promise.resolve({ data: table === "workspace_settings" ? rows : [], error: null }).then(resolve); }
    })
  };
  const cloud = createController({}, {});
  const result = await cloud.syncWorkspaceSettings(client, storage, "workspace-1", { id: "user-1" }, "editor");
  assert.equal(result.downloaded, 1);
  assert.equal(values["fst-role"], "W");
  assert.equal(values["fst-lic"], "device-license");
  assert.deepEqual(checkpoints["setting:fst-role"], { value: "W", remoteVersion: 3 });
});

test("workspace settings archive simultaneous local and cloud changes", async () => {
  const conflicts = [];
  const values = { "fst-role": "E" };
  const storage = {
    getItem: key => values[key] ?? null,
    setItem: async (key, value) => { values[key] = value; },
    getSyncMeta: async () => ({ value: "S", remoteVersion: 2 }),
    setSyncMeta: async () => {},
    listSyncConflicts: async () => conflicts,
    saveSyncConflict: async value => { conflicts.push(value); return value; }
  };
  const remote = { id: "setting-2", setting_key: "fst-role", value: "W", version: 3 };
  const client = { from: () => ({
    select() { return this; }, eq() { return this; },
    then(resolve) { return Promise.resolve({ data: [remote], error: null }).then(resolve); }
  }) };
  const cloud = createController({}, {});
  const result = await cloud.syncWorkspaceSettings(client, storage, "workspace-1", { id: "user-1" }, "editor");
  assert.equal(result.conflicts, 1);
  assert.equal(conflicts[0].entity, "setting");
  assert.equal(conflicts[0].local.value, "E");
  assert.equal(conflicts[0].remote.value, "W");
});
