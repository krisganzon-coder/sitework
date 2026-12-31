(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root){
    root.SiteworkCloud=api.createController(root);
    if(root.document){root.SiteworkCloud.bind();root.SiteworkCloud.init()}
  }
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const SDK_URL="https://esm.sh/@supabase/supabase-js@2.121.0";

  function createController(root,dependencies){
    const deps=dependencies||{},doc=root.document,config=root.SITEWORK_SUPABASE_CONFIG||{};
    let client=null,subscription=null,syncConsent=false;

    function el(id){return doc&&doc.getElementById(id)}
    function status(message,kind){
      const node=el("cloud-status");
      if(node){node.textContent=message;node.className="note"+(kind?" "+kind:"")}
    }
    function configured(){
      return typeof config.url==="string"&&/^https:\/\//.test(config.url)&&
        typeof config.publishableKey==="string"&&config.publishableKey.length>10&&
        !config.publishableKey.includes("%VITE_");
    }
    async function getClient(){
      if(client)return client;
      if(!configured())throw new Error("Cloud accounts are not configured on this deployment. Local Sitework remains available.");
      const sdk=deps.createClient?{createClient:deps.createClient}:await import(SDK_URL);
      client=sdk.createClient(config.url,config.publishableKey,{
        auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
      });
      return client;
    }
    function setAccount(user){
      const form=el("cloud-signin"),out=el("cloud-signout"),label=el("cloud-sync-label"),save=el("cloud-save-consent"),sync=el("cloud-sync-now");
      if(form)form.hidden=!!user;
      if(out)out.hidden=!user;
      if(label)label.hidden=!user;
      if(save)save.hidden=!user;
      if(sync)sync.hidden=!(user&&syncConsent);
      const signed=el("cloud-signed-in");
      if(signed)signed.textContent=user?"Signed in as "+(user.email||"your account"):"Not signed in";
    }
    function getStorage(){
      if(!root.SiteworkStorage||!root.SiteworkStorage._ready())throw new Error("Local storage is not ready. Try again in a moment.");
      return root.SiteworkStorage;
    }
    async function currentUser(){
      const sb=await getClient(),result=await sb.auth.getUser();
      if(result.error)throw result.error;
      if(!result.data||!result.data.user)throw new Error("Your session has expired. Sign in again.");
      return result.data.user;
    }
    async function init(){
      if(!configured()){
        status("Cloud accounts are not configured yet. Sitework continues to work offline; no data is sent.","warn");
        setAccount(null);return false;
      }
      try{
        const sb=await getClient(),result=await sb.auth.getUser();
        if(result.error&&result.error.name!=="AuthSessionMissingError")throw result.error;
        const user=result.data&&result.data.user;
        const storage=root.SiteworkStorage&&root.SiteworkStorage._ready()?root.SiteworkStorage:null;
        syncConsent=!!(user&&storage&&storage.getItem("sitework-cloud-sync-consent")==="true");
        const consent=el("cloud-sync-consent");
        if(consent)consent.checked=syncConsent;
        setAccount(user);
        if(storage)await refreshConflicts().catch(()=>{});
        status(user?(syncConsent?"Cloud sync is enabled. Select Sync now to send queued jobs and photos.":"Account session restored. Sync is off; local data stays on this device."):"Sign in is optional. Your local jobs and photos stay on this device.");
        if(!subscription){
          const state=sb.auth.onAuthStateChange((_event,session)=>{
            const user=session&&session.user;
            const storage=root.SiteworkStorage&&root.SiteworkStorage._ready()?root.SiteworkStorage:null;
            syncConsent=!!(user&&storage&&storage.getItem("sitework-cloud-sync-consent")==="true");
            setAccount(user);
            const checkbox=el("cloud-sync-consent");if(checkbox)checkbox.checked=syncConsent;
            status(user?(syncConsent?"Account session active. Cloud sync is enabled; select Sync now to continue.":"Signed in. Cloud sync remains off until you explicitly enable it."):"Signed out. Local jobs and photos remain available.");
          });
          subscription=state.data&&state.data.subscription;
        }
        return true;
      }catch(error){status(error.message||"Unable to initialize cloud accounts.","warn");return false}
    }
    async function signIn(email){
      const address=String(email||"").trim();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw new Error("Enter a valid email address.");
      const sb=await getClient();
      const result=await sb.auth.signInWithOtp({email:address,options:{emailRedirectTo:root.location.origin+root.location.pathname}});
      if(result.error)throw result.error;
      status("Check your email for the sign-in link. No local data has been uploaded.");
      return true;
    }
    async function signOut(){
      if(client){const result=await client.auth.signOut();if(result.error)throw result.error}
      const storage=getStorage();
      await storage.setItem("sitework-cloud-sync-consent","false");
      syncConsent=false;
      const checkbox=el("cloud-sync-consent");if(checkbox)checkbox.checked=false;
      setAccount(null);
      status("Signed out. Cloud sync is disabled; local jobs and photos remain available.");
      return true;
    }
    async function saveSyncConsent(enabled){
      const user=await currentUser(),storage=getStorage();
      await storage.setItem("sitework-cloud-sync-consent",enabled?"true":"false");
      syncConsent=!!enabled;
      if(syncConsent){
        const count=await storage.queueAllJobsForSync();
        status("Cloud sync enabled. "+count+" local job(s) are queued but not uploaded. Select Sync now when ready.");
      }else{
        status("Cloud sync disabled. No further local data will be uploaded.");
      }
      setAccount(user);
      return syncConsent;
    }
    function makeId(){
      return root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():"conflict-"+Date.now()+"-"+Math.random().toString(16).slice(2);
    }
    async function ensureWorkspace(sb,user,storage){
      let membership=await sb.from("workspace_members").select("workspace_id").eq("user_id",user.id).limit(1).maybeSingle();
      if(membership.error)throw membership.error;
      let workspaceId=membership.data&&membership.data.workspace_id;
      if(!workspaceId){
        let owned=await sb.from("workspaces").select("id").eq("owner_id",user.id).limit(1).maybeSingle();
        if(owned.error)throw owned.error;
        if(owned.data)workspaceId=owned.data.id;
        else{
          const created=await sb.from("workspaces").insert({name:"My Sitework Workspace",owner_id:user.id}).select("id").single();
          if(created.error)throw created.error;
          workspaceId=created.data.id;
        }
        const joined=await sb.from("workspace_members").insert({workspace_id:workspaceId,user_id:user.id,role:"owner"});
        if(joined.error&&joined.error.code!=="23505")throw joined.error;
      }
      await storage.setItem("sitework-cloud-workspace-id",workspaceId);
      let project=await sb.from("projects").select("id").eq("workspace_id",workspaceId).eq("local_id","sitework-default-project").maybeSingle();
      if(project.error)throw project.error;
      let projectId=project.data&&project.data.id;
      if(!projectId){
        const created=await sb.from("projects").insert({
          workspace_id:workspaceId,local_id:"sitework-default-project",name:"My Sitework Project",created_by:user.id
        }).select("id").single();
        if(created.error)throw created.error;
        projectId=created.data.id;
      }
      await storage.setItem("sitework-cloud-project-id",projectId);
      return{workspaceId,projectId};
    }
    async function fetchRemoteJob(sb,projectId,localId){
      const result=await sb.from("jobs").select("*").eq("project_id",projectId).eq("local_id",localId).maybeSingle();
      if(result.error)throw result.error;
      return result.data;
    }
    async function saveConflict(storage,item,local,remote){
      const existing=await storage.listSyncConflicts();
      const duplicate=existing.find(conflict=>conflict.status!=="resolved"&&conflict.localId===item.localId&&conflict.remote&&remote&&conflict.remote.id===remote.id&&conflict.remote.version===remote.version);
      const conflict=duplicate||await storage.saveSyncConflict({
        id:makeId(),entity:"job",localId:item.localId,local:local,remote:remote
      });
      if(item.id)await storage.updateSyncQueueItem(item.id,{status:"conflict",lastError:"A newer remote version exists.",nextAttemptAt:Number.MAX_SAFE_INTEGER});
      return conflict;
    }
    async function uploadJobPhotos(sb,storage,workspaceId,projectId,remoteJob,record,user){
      for(const photoRef of record.photoIds||[]){
        const photoId=typeof photoRef==="string"?photoRef:photoRef.id;
        const blob=await storage.getPhotoBlob(photoId);
        if(!blob)throw new Error("A local photo is missing ("+photoId+"). The job remains queued.");
        const contentType=blob.type||"image/jpeg";
        if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(contentType)){
          throw new Error("Unsupported attachment type: "+contentType);
        }
        const extension=contentType==="image/png"?"png":contentType==="image/webp"?"webp":contentType==="application/pdf"?"pdf":"jpg";
        const fileName=photoId+"."+extension;
        const path=workspaceId+"/"+projectId+"/"+remoteJob.id+"/"+fileName;
        const existing=await sb.from("attachments").select("id").eq("storage_path",path).maybeSingle();
        if(existing.error)throw existing.error;
        if(existing.data)continue;
        const uploaded=await sb.storage.from("sitework-attachments").upload(path,blob,{contentType,upsert:true});
        if(uploaded.error)throw uploaded.error;
        const metadata=await sb.from("attachments").insert({
          workspace_id:workspaceId,project_id:projectId,job_id:remoteJob.id,
          storage_path:path,file_name:fileName,content_type:contentType,size_bytes:blob.size||0,created_by:user.id
        });
        if(metadata.error&&metadata.error.code!=="23505")throw metadata.error;
      }
    }
    async function syncUpsert(sb,storage,item,workspace,project,user){
      const record=await storage.getJobRecord(item.name);
      if(!record)throw new Error("The queued local job could not be found.");
      let remote=await fetchRemoteJob(sb,project.projectId,item.localId);
      if(!remote){
        const inserted=await sb.from("jobs").insert({
          workspace_id:workspace.workspaceId,project_id:project.projectId,local_id:item.localId,
          name:record.name,payload:record.state||{},created_by:user.id,updated_by:user.id
        }).select("*").single();
        if(inserted.error)throw inserted.error;
        remote=inserted.data;
      }else{
        if(record.remoteId&&record.remoteId!==remote.id){
          await saveConflict(storage,item,{version:record.version,state:record.state,photoIds:record.photoIds},remote);return"conflict";
        }
        if(record.remoteVersion!=null&&remote.version!==record.remoteVersion){
          await saveConflict(storage,item,{version:record.version,state:record.state,photoIds:record.photoIds},remote);return"conflict";
        }
        const updated=await sb.rpc("update_job_if_version",{
          p_job_id:remote.id,p_expected_version:remote.version,p_name:record.name,
          p_payload:record.state||{},p_deleted_at:null
        });
        if(updated.error)throw updated.error;
        const row=Array.isArray(updated.data)?updated.data[0]:updated.data;
        if(!row){
          const latest=await fetchRemoteJob(sb,project.projectId,item.localId);
          await saveConflict(storage,item,{version:record.version,state:record.state,photoIds:record.photoIds},latest||remote);
          return"conflict";
        }
        remote=row;
      }
      const checkpoint=await storage.recordRemoteJob(record.name,remote.id,remote.version,record.version);
      if(!checkpoint)return"changed";
      const latestRecord=await storage.getJobRecord(record.name);
      if(!latestRecord||latestRecord.version!==record.version)return"changed";
      await uploadJobPhotos(sb,storage,workspace.workspaceId,project.projectId,remote,record,user);
      const acknowledged=await storage.acknowledgeSyncQueueItem(item.id,item.localVersion);
      return acknowledged?"synced":"changed";
    }
    async function syncDelete(sb,storage,item,project){
      const remote=await fetchRemoteJob(sb,project.projectId,item.localId);
      if(!remote)return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";
      if(remote.deleted_at)return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";
      if(item.remoteVersion==null||remote.version!==item.remoteVersion){
        await saveConflict(storage,item,{deleted:true,localVersion:item.localVersion},remote);return"conflict";
      }
      const updated=await sb.rpc("update_job_if_version",{
        p_job_id:remote.id,p_expected_version:remote.version,p_name:remote.name,
        p_payload:remote.payload||{},p_deleted_at:new Date().toISOString()
      });
      if(updated.error)throw updated.error;
      const row=Array.isArray(updated.data)?updated.data[0]:updated.data;
      if(!row){
        const latest=await fetchRemoteJob(sb,project.projectId,item.localId);
        await saveConflict(storage,item,{deleted:true,localVersion:item.localVersion},latest||remote);return"conflict";
      }
      return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";
    }
    async function downloadRemoteAttachments(sb,remoteJob){
      const result=await sb.from("attachments").select("*").eq("job_id",remoteJob.id);
      if(result.error)throw result.error;
      const downloaded=[];
      for(const attachment of result.data||[]){
        const response=await sb.storage.from("sitework-attachments").download(attachment.storage_path);
        if(response.error)throw response.error;
        downloaded.push({id:attachment.id,blob:response.data,contentType:attachment.content_type,fileName:attachment.file_name,caption:attachment.file_name});
      }
      return downloaded;
    }
    async function pullRemoteJobs(sb,storage,projectId){
      const result=await sb.from("jobs").select("*").eq("project_id",projectId);
      if(result.error)throw result.error;
      let downloaded=0,conflicts=0,unchanged=0;
      for(const remote of result.data||[]){
        const local=await storage.getJobByLocalId(remote.local_id);
        if(local){
          const localDirty=(local.version||1)!==(local.syncedLocalVersion||0);
          if(localDirty&&local.remoteVersion!==remote.version){
            await saveConflict(storage,{id:"job:"+local.localId,localId:local.localId,name:local.name},{version:local.version,state:local.state,photoIds:local.photoIds},remote);
            conflicts++;continue;
          }
          if(local.remoteVersion===remote.version){unchanged++;continue}
        }
        if(remote.deleted_at){if(local){await storage.applyRemoteDeletion(remote.local_id);downloaded++;}continue;}
        const attachments=await downloadRemoteAttachments(sb,remote);
        await storage.applyRemoteJob(remote,attachments);downloaded++;
      }
      return{downloaded,conflicts,unchanged};
    }
    async function resolveConflict(conflictId,resolution){
      if(!["local","remote","keep-both"].includes(resolution))throw new Error("Choose which version to keep.");
      const storage=getStorage(),sb=await getClient(),conflicts=await storage.listSyncConflicts();
      const conflict=conflicts.find(item=>item.id===conflictId&&item.status!=="resolved");
      if(!conflict)throw new Error("This conflict is no longer available.");
      const remote=conflict.remote;
      if(!remote||!remote.id)throw new Error("The remote version is unavailable; neither copy was changed.");
      const local=await storage.getJobByLocalId(conflict.localId);
      if(resolution==="local"){
        if(!local)throw new Error("The local version is missing; choose the remote version or restore a backup.");
        const localState=await storage.loadJob(local.name);
        await storage.recordRemoteJob(local.name,remote.id,remote.version,local.version);
        await storage.saveJob(local.name,localState);
      }else if(resolution==="remote"){
        if(remote.deleted_at)await storage.applyRemoteDeletion(conflict.localId);
        else{
          const attachments=await downloadRemoteAttachments(sb,remote);
          await storage.applyRemoteJob(remote,attachments);
        }
      }else{
        if(!local)throw new Error("The local version is missing; choose another resolution.");
        const localState=await storage.loadJob(local.name);
        let copyName=local.name+" (local copy)",suffix=2;
        while(await storage.getJobRecord(copyName)){copyName=local.name+" (local copy "+suffix+")";suffix++;}
        await storage.saveJob(copyName,localState);
        if(remote.deleted_at)await storage.applyRemoteDeletion(conflict.localId);
        else{
          const attachments=await downloadRemoteAttachments(sb,remote);
          await storage.applyRemoteJob(remote,attachments);
        }
      }
      await storage.resolveSyncConflict(conflictId,resolution);
      await refreshConflicts();return true;
    }
    async function refreshConflicts(){
      const storage=getStorage(),list=await storage.listSyncConflicts(),panel=el("cloud-conflicts");
      if(!panel)return list;
      panel.replaceChildren();
      const unresolved=list.filter(item=>item.status!=="resolved");
      const heading=doc.createElement("h3");heading.textContent="Sync conflicts ("+unresolved.length+")";panel.appendChild(heading);
      if(!unresolved.length){const empty=doc.createElement("p");empty.className="note";empty.textContent="No unresolved conflicts.";panel.appendChild(empty);return list;}
      unresolved.forEach(conflict=>{
        const card=doc.createElement("article");card.className="cloud-conflict";
        const title=doc.createElement("h4");title.textContent=conflict.local&&conflict.local.name||conflict.remote&&conflict.remote.name||"Conflicting job";card.appendChild(title);
        const localText=doc.createElement("p");localText.textContent="This device: "+JSON.stringify(conflict.local&&conflict.local.state||conflict.local||{}).slice(0,420);card.appendChild(localText);
        const remoteText=doc.createElement("p");remoteText.textContent="Cloud: "+JSON.stringify(conflict.remote&&conflict.remote.payload||conflict.remote||{}).slice(0,420);card.appendChild(remoteText);
        const actions=doc.createElement("div");actions.className="row";
        [["local","Keep this device"],["remote","Use cloud version"],["keep-both","Keep both"]].forEach(([choice,label])=>{
          const button=doc.createElement("button");button.type="button";button.className="btn";button.textContent=label;
          button.addEventListener("click",async()=>{button.disabled=true;try{await resolveConflict(conflict.id,choice);status("Conflict resolved: "+label+".","");}catch(error){status(error.message||"Could not resolve conflict.","warn");}finally{button.disabled=false;}});
          actions.appendChild(button);
        });
        card.appendChild(actions);panel.appendChild(card);
      });
      return list;
    }
    async function recordRetry(storage,item,error){
      const attempts=(item.attempts||0)+1;
      const delay=Math.min(3600000,1000*Math.pow(2,Math.min(attempts,12)));
      await storage.updateSyncQueueItem(item.id,{
        attempts:attempts,nextAttemptAt:Date.now()+delay,lastError:String(error&&error.message||error||"Sync failed").slice(0,500),status:"retry"
      });
    }
    async function syncNow(){
      const user=await currentUser(),storage=getStorage();
      if(storage.getItem("sitework-cloud-sync-consent")!=="true")throw new Error("Enable and save cloud-sync consent before syncing.");
      if(root.navigator&&root.navigator.onLine===false)throw new Error("You are offline. Your jobs remain safely queued on this device.");
      const sb=await getClient(),workspace=await ensureWorkspace(sb,user,storage);
      await storage.queueAllJobsForSync();
      const queue=await storage.listSyncQueue();
      let synced=0,conflicts=0,failed=0,waiting=0;
      for(const item of queue){
        if(item.status==="conflict"){conflicts++;continue}
        if(item.nextAttemptAt&&item.nextAttemptAt>Date.now()){waiting++;continue}
        try{
          const result=item.operation==="delete"?
            await syncDelete(sb,storage,item,workspace):
            await syncUpsert(sb,storage,item,workspace,workspace,user);
          if(result==="synced")synced++;
          else if(result==="conflict")conflicts++;
        }catch(error){failed++;await recordRetry(storage,item,error)}
      }
      const pulled=await pullRemoteJobs(sb,storage,workspace.projectId);
      conflicts+=pulled.conflicts;
      await refreshConflicts();
      const remaining=(await storage.listSyncQueue()).length;
      const message="Sync finished: "+synced+" uploaded, "+pulled.downloaded+" downloaded, "+conflicts+" conflict(s), "+failed+" failed, "+waiting+" waiting. "+remaining+" queue item(s) remain.";
      status(message,conflicts||failed?"warn":"");
      return{synced,downloaded:pulled.downloaded,conflicts,failed,waiting,remaining};
    }
    function bind(){
      const form=el("cloud-signin");
      if(form)form.addEventListener("submit",async event=>{
        event.preventDefault();const button=form.querySelector("button[type=submit]");if(button)button.disabled=true;
        try{await signIn(el("cloud-email").value)}catch(error){status(error.message||"Sign-in failed.","warn")}
        finally{if(button)button.disabled=false}
      });
      const out=el("cloud-signout");
      if(out)out.addEventListener("click",async()=>{try{await signOut()}catch(error){status(error.message||"Sign-out failed.","warn")}});
      const save=el("cloud-save-consent");
      if(save)save.addEventListener("click",async()=>{
        try{await saveSyncConsent(!!el("cloud-sync-consent").checked)}
        catch(error){status(error.message||"Could not save preference.","warn")}
      });
      const sync=el("cloud-sync-now");
      if(sync)sync.addEventListener("click",async()=>{
        sync.disabled=true;status("Preparing your workspace and syncing queued jobs…");
        try{await syncNow()}catch(error){status(error.message||"Cloud sync failed. Your local data remains available.","warn")}
        finally{sync.disabled=false}
      });
    }
    return{init,bind,signIn,signOut,saveSyncConsent,syncNow,pullRemoteJobs,refreshConflicts,resolveConflict,isConfigured:configured};
  }
  return{createController};
});
