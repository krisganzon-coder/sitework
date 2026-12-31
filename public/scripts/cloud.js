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
  const CLOUD_SETTING_KEYS=["fst-role","fst-big","fst-crs","fst-brand"];

  function createController(root,dependencies){
    const deps=dependencies||{},doc=root.document,config=root.SITEWORK_SUPABASE_CONFIG||{};
    let client=null,subscription=null,syncConsent=false,syncInProgress=false,lastBackgroundSync=0,backgroundTimer=null;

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
        if(user)await sb.rpc("accept_workspace_invitations").catch(()=>{});
        scheduleBackgroundSync();
        const storage=root.SiteworkStorage&&root.SiteworkStorage._ready()?root.SiteworkStorage:null;
        syncConsent=!!(user&&storage&&storage.getItem("sitework-cloud-sync-consent")==="true");
        const consent=el("cloud-sync-consent");
        if(consent)consent.checked=syncConsent;
        setAccount(user);
        if(storage){await refreshConflicts().catch(()=>{});if(user&&syncConsent){await refreshWorkspaces().catch(()=>{});await refreshTeam().catch(()=>{})}}
        status(user?(syncConsent?"Cloud sync is enabled. Select Sync now to send queued jobs and photos.":"Account session restored. Sync is off; local data stays on this device."):"Sign in is optional. Your local jobs and photos stay on this device.");
        if(!subscription){
          const state=sb.auth.onAuthStateChange((_event,session)=>{
            const user=session&&session.user;
            const storage=root.SiteworkStorage&&root.SiteworkStorage._ready()?root.SiteworkStorage:null;
            syncConsent=!!(user&&storage&&storage.getItem("sitework-cloud-sync-consent")==="true");
            setAccount(user);
            if(user){sb.rpc("accept_workspace_invitations").then(result=>{if(!result.error&&result.data>0){refreshWorkspaces().catch(()=>{});refreshTeam().catch(()=>{});status("Workspace invitation accepted. Sync now to access shared jobs.");}}).catch(()=>{});}
            if(user&&syncConsent){refreshWorkspaces().catch(()=>{});refreshTeam().catch(()=>{})}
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
      const preferred=storage.getItem("sitework-cloud-workspace-id");
      let membership=preferred?await sb.from("workspace_members").select("workspace_id,role").eq("workspace_id",preferred).eq("user_id",user.id).maybeSingle():{data:null,error:null};
      if(membership.error)throw membership.error;
      if(!membership.data){membership=await sb.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).limit(1).maybeSingle();if(membership.error)throw membership.error;}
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
        const joined=await sb.from("workspace_members").insert({workspace_id:workspaceId,user_id:user.id,role:"owner",member_email:user.email||null});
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
      return{workspaceId,projectId,role:(membership.data&&membership.data.role)||"owner"};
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
      const currentRecord=await storage.getJobRecord(record.name);
      if(!currentRecord||currentRecord.version!==record.version)return"changed";
      await cleanupRemoteAttachments(sb,remote,record);
      const acknowledged=await storage.acknowledgeSyncQueueItem(item.id,item.localVersion);
      return acknowledged?"synced":"changed";
    }
    async function syncDelete(sb,storage,item,project){
      const remote=await fetchRemoteJob(sb,project.projectId,item.localId);
      if(!remote)return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";
      if(remote.deleted_at){await cleanupRemoteAttachments(sb,remote,{photoIds:[]});return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";}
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
      await cleanupRemoteAttachments(sb,row,{photoIds:[]});
      return(await storage.acknowledgeSyncQueueItem(item.id,item.localVersion))?"synced":"changed";
    }
    async function cleanupRemoteAttachments(sb,remoteJob,localRecord){
      const listed=await sb.from("attachments").select("id,storage_path").eq("job_id",remoteJob.id);
      if(listed.error)throw listed.error;
      const prefix=remoteJob.workspace_id+"/"+remoteJob.project_id+"/"+remoteJob.id+"/";
      const keep=new Set((localRecord.photoIds||[]).map(ref=>typeof ref==="string"?ref:ref.id));
      const stale=(listed.data||[]).filter(item=>{
        if(!item.storage_path.startsWith(prefix))return false;
        const fileName=item.storage_path.slice(prefix.length);
        return !Array.from(keep).some(id=>fileName.startsWith(id+"."));
      });
      if(!stale.length)return 0;
      const removed=await sb.storage.from("sitework-attachments").remove(stale.map(item=>item.storage_path));
      if(removed.error)throw removed.error;
      const metadata=await sb.from("attachments").delete().in("id",stale.map(item=>item.id));
      if(metadata.error)throw metadata.error;
      return stale.length;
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
    function normalizedSetting(key,raw){
      if(raw===null||raw===undefined)return null;
      if(key==="fst-brand"){try{const value=JSON.parse(raw)||{};delete value.lg;return value}catch(error){return null}}
      return String(raw);
    }
    function settingEqual(a,b){return JSON.stringify(a)===JSON.stringify(b)}
    async function applyCloudSetting(storage,key,value){
      if(key==="fst-brand"){
        const current=storage.getItem(key);let local={};try{local=JSON.parse(current||"{}")||{}}catch(error){}
        const merged={...(value||{})};if(local.lg)merged.lg=local.lg;
        await storage.setItem(key,JSON.stringify(merged));
      }else await storage.setItem(key,value===null?"":String(value));
    }
    async function saveSettingConflict(storage,key,localValue,remote,workspaceId){
      const conflicts=await storage.listSyncConflicts();
      const duplicate=conflicts.find(item=>item.status!=="resolved"&&item.entity==="setting"&&item.localId==="setting:"+workspaceId+":"+key&&item.remote&&item.remote.workspaceId===workspaceId&&item.remote.version===remote.version);
      if(duplicate)return duplicate;
      return storage.saveSyncConflict({id:makeId(),entity:"setting",localId:"setting:"+workspaceId+":"+key,local:{key:key,value:localValue},remote:{id:remote.id,version:remote.version,value:remote.value,setting_key:key,workspaceId:workspaceId}});
    }
    async function syncWorkspaceSettings(sb,storage,workspaceId,user,role){
      const listed=await sb.from("workspace_settings").select("*").eq("workspace_id",workspaceId);
      if(listed.error)throw listed.error;
      const remoteRows=listed.data||[],canWrite=["owner","admin","editor"].includes(role);
      let uploaded=0,downloaded=0,conflicts=0,skipped=0;
      for(const key of CLOUD_SETTING_KEYS){
        const localValue=normalizedSetting(key,storage.getItem(key));
        let remote=remoteRows.find(row=>row.setting_key===key)||null;
        const checkpoint=await storage.getSyncMeta("setting:"+key);
        if(!remote){
          if(localValue===null)continue;
          if(!canWrite){skipped++;continue}
          const inserted=await sb.from("workspace_settings").insert({workspace_id:workspaceId,setting_key:key,value:localValue,created_by:user.id,updated_by:user.id}).select("*").single();
          if(inserted.error){if(inserted.error.code==="23505"){skipped++;continue}throw inserted.error}
          remote=inserted.data;uploaded++;
          await storage.setSyncMeta("setting:"+key,{value:localValue,remoteVersion:remote.version});
          continue;
        }
        if(!checkpoint){
          if(localValue===null){await applyCloudSetting(storage,key,remote.value);downloaded++;await storage.setSyncMeta("setting:"+key,{value:remote.value,remoteVersion:remote.version})}
          else if(settingEqual(localValue,remote.value))await storage.setSyncMeta("setting:"+key,{value:localValue,remoteVersion:remote.version});
          else{await saveSettingConflict(storage,key,localValue,remote,workspaceId);conflicts++}
          continue;
        }
        const localChanged=!settingEqual(localValue,checkpoint.value),remoteChanged=remote.version!==checkpoint.remoteVersion;
        if(localChanged&&remoteChanged){await saveSettingConflict(storage,key,localValue,remote);conflicts++;continue}
        if(localChanged){
          if(!canWrite){skipped++;continue}
          const updated=await sb.rpc("update_workspace_setting_if_version",{p_workspace_id:workspaceId,p_setting_key:key,p_expected_version:remote.version,p_value:localValue});
          if(updated.error)throw updated.error;
          const row=Array.isArray(updated.data)?updated.data[0]:updated.data;
          if(!row){
            const latest=await sb.from("workspace_settings").select("*").eq("workspace_id",workspaceId).eq("setting_key",key).maybeSingle();
            if(latest.error)throw latest.error;
            if(latest.data){await saveSettingConflict(storage,key,localValue,latest.data,workspaceId);conflicts++}
            continue;
          }
          uploaded++;await storage.setSyncMeta("setting:"+key,{value:localValue,remoteVersion:row.version});
        }else if(remoteChanged){
          await applyCloudSetting(storage,key,remote.value);downloaded++;
          await storage.setSyncMeta("setting:"+key,{value:remote.value,remoteVersion:remote.version});
        }
      }
      return{uploaded,downloaded,conflicts,skipped};
    }
    async function resolveConflict(conflictId,resolution){
      if(!["local","remote","keep-both"].includes(resolution))throw new Error("Choose which version to keep.");
      const storage=getStorage(),sb=await getClient(),conflicts=await storage.listSyncConflicts();
      const conflict=conflicts.find(item=>item.id===conflictId&&item.status!=="resolved");
      if(!conflict)throw new Error("This conflict is no longer available.");
      const remote=conflict.remote;
      if(conflict.entity==="setting"){
        const key=conflict.local&&conflict.local.key||String(conflict.localId||"").replace(/^setting:/,"");
        if(!CLOUD_SETTING_KEYS.includes(key)||!remote||!remote.id)throw new Error("The setting conflict is incomplete; neither value was changed.");
        if(resolution==="local"){
          const updated=await sb.rpc("update_workspace_setting_if_version",{p_workspace_id:remote.workspaceId||getStorage().getItem("sitework-cloud-workspace-id"),p_setting_key:key,p_expected_version:remote.version,p_value:conflict.local.value});
          if(updated.error)throw updated.error;
          const row=Array.isArray(updated.data)?updated.data[0]:updated.data;
          if(!row)throw new Error("The cloud setting changed again. Sync to review the newer conflict.");
          await storage.setSyncMeta("setting:"+key,{value:conflict.local.value,remoteVersion:row.version});
        }else{
          await applyCloudSetting(storage,key,remote.value);
          await storage.setSyncMeta("setting:"+key,{value:remote.value,remoteVersion:remote.version});
        }
        await storage.resolveSyncConflict(conflictId,resolution);
        await refreshConflicts();return true;
      }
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
        const title=doc.createElement("h4");title.textContent=conflict.entity==="setting"?"Setting: "+(conflict.local&&conflict.local.key||conflict.localId):conflict.local&&conflict.local.name||conflict.remote&&conflict.remote.name||"Conflicting job";card.appendChild(title);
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
    async function performSyncNow(){
      const user=await currentUser(),storage=getStorage();
      if(storage.getItem("sitework-cloud-sync-consent")!=="true")throw new Error("Enable and save cloud-sync consent before syncing.");
      if(root.navigator&&root.navigator.onLine===false)throw new Error("You are offline. Your jobs remain safely queued on this device.");
      const sb=await getClient(),workspace=await ensureWorkspace(sb,user,storage);
      await storage.queueAllJobsForSync();
      const queue=await storage.listSyncQueue();
      let synced=0,conflicts=0,failed=0,waiting=0;
      if(workspace.role==="viewer")waiting=queue.length;
      else for(const item of queue){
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
      const settings=await syncWorkspaceSettings(sb,storage,workspace.workspaceId,user,workspace.role);
      conflicts+=settings.conflicts;
      await refreshConflicts();
      const remaining=(await storage.listSyncQueue()).length;
      const message="Sync finished: "+synced+" jobs uploaded, "+pulled.downloaded+" downloaded, "+settings.uploaded+" settings uploaded, "+settings.downloaded+" settings downloaded, "+conflicts+" conflict(s), "+failed+" failed, "+waiting+" waiting. "+remaining+" queue item(s) remain.";
      status(message,conflicts||failed||settings.skipped?"warn":"");
      return{synced,downloaded:pulled.downloaded,settings,conflicts,failed,waiting,remaining};
    }
    async function listWorkspaces(){
      const user=await currentUser(),sb=await getClient();
      const memberships=await sb.from("workspace_members").select("workspace_id,role").eq("user_id",user.id);
      if(memberships.error)throw memberships.error;
      const ids=(memberships.data||[]).map(item=>item.workspace_id);
      if(!ids.length)return[];
      const rows=await sb.from("workspaces").select("id,name,owner_id").in("id",ids);
      if(rows.error)throw rows.error;
      return(rows.data||[]).map(row=>({...row,role:(memberships.data.find(m=>m.workspace_id===row.id)||{}).role||"viewer"}));
    }
    async function createWorkspace(name){
      const title=String(name||"").trim();
      if(!title||title.length>120)throw new Error("Enter a workspace name up to 120 characters.");
      const user=await currentUser(),sb=await getClient(),storage=getStorage();
      const created=await sb.from("workspaces").insert({name:title,owner_id:user.id}).select("id").single();
      if(created.error)throw created.error;
      const joined=await sb.from("workspace_members").insert({workspace_id:created.data.id,user_id:user.id,role:"owner",member_email:user.email||null});
      if(joined.error)throw joined.error;
      await storage.setItem("sitework-cloud-workspace-id",created.data.id);
      await storage.removeItem("sitework-cloud-project-id");
      await ensureWorkspace(sb,user,storage);
      await refreshWorkspaces();await refreshTeam();
      status("Workspace created. Sync now to add local jobs to this workspace.");
      return created.data.id;
    }
    async function selectWorkspace(workspaceId){
      const storage=getStorage(),workspaces=await listWorkspaces();
      if(!workspaces.some(item=>item.id===workspaceId))throw new Error("You do not have access to that workspace.");
      await storage.setItem("sitework-cloud-workspace-id",workspaceId);
      await storage.removeItem("sitework-cloud-project-id");
      await ensureWorkspace(await getClient(),await currentUser(),storage);
      await refreshWorkspaces();await refreshTeam();
      status("Workspace selected. Sync now to work with its cloud jobs.");
      return workspaceId;
    }
    async function refreshWorkspaces(){
      const panel=el("cloud-workspaces");if(!panel)return[];
      const list=await listWorkspaces(),storage=getStorage(),selected=storage.getItem("sitework-cloud-workspace-id");
      panel.replaceChildren();
      const label=doc.createElement("label");label.textContent="Workspace";
      const select=doc.createElement("select");select.id="cloud-workspace-select";
      list.forEach(item=>{const option=doc.createElement("option");option.value=item.id;option.textContent=item.name+" ("+item.role+")";option.selected=item.id===selected;select.appendChild(option)});
      select.addEventListener("change",()=>selectWorkspace(select.value).catch(error=>status(error.message,"warn")));
      label.appendChild(select);panel.appendChild(label);
      const createForm=doc.createElement("form");createForm.id="cloud-workspace-create";createForm.className="row";
      const nameInput=doc.createElement("input");nameInput.type="text";nameInput.maxLength=120;nameInput.placeholder="New workspace name";nameInput.required=true;
      const createButton=doc.createElement("button");createButton.type="submit";createButton.className="btn";createButton.textContent="Create workspace";
      createForm.append(nameInput,createButton);
      createForm.addEventListener("submit",async event=>{event.preventDefault();createButton.disabled=true;try{await createWorkspace(nameInput.value);nameInput.value=""}catch(error){status(error.message||"Could not create workspace.","warn")}finally{createButton.disabled=false}});
      panel.appendChild(createForm);
      return list;
    }
    async function refreshTeam(){
      const panel=el("cloud-team-members");if(!panel)return[];
      const storage=getStorage(),workspaceId=storage.getItem("sitework-cloud-workspace-id");
      if(!workspaceId){panel.textContent="Select a workspace to view its team.";return[];}
      const sb=await getClient(),result=await sb.from("workspace_members").select("user_id,member_email,role,created_at").eq("workspace_id",workspaceId);
      if(result.error){panel.textContent="Team management is available to workspace owners and admins.";return[];}
      panel.replaceChildren();
      const user=await currentUser(),own=(result.data||[]).find(member=>member.user_id===user.id),isOwner=own&&own.role==="owner";
      (result.data||[]).forEach(member=>{
        const row=doc.createElement("div");row.className="cloud-team-member";
        const info=doc.createElement("span");info.textContent=(member.member_email||member.user_id)+" — "+member.role;row.appendChild(info);
        if(member.role!=="owner"&&(member.role!=="admin"||isOwner)){
          const role=doc.createElement("select");
          (isOwner?["admin","editor","viewer"]:["editor","viewer"]).forEach(value=>{const option=doc.createElement("option");option.value=value;option.textContent=value;option.selected=value===member.role;role.appendChild(option)});
          role.addEventListener("change",async()=>{try{const changed=await sb.rpc("update_workspace_member_role",{p_workspace_id:workspaceId,p_user_id:member.user_id,p_role:role.value});if(changed.error)throw changed.error;await refreshTeam();status("Member role updated.")}catch(error){status(error.message||"Could not update member role.","warn")}});
          const remove=doc.createElement("button");remove.type="button";remove.className="btn";remove.textContent="Remove";
          remove.addEventListener("click",async()=>{if(!root.confirm||root.confirm("Remove this member from the workspace?")){try{const response=await sb.rpc("remove_workspace_member",{p_workspace_id:workspaceId,p_user_id:member.user_id});if(response.error)throw response.error;await refreshTeam();status("Member removed.")}catch(error){status(error.message||"Could not remove member.","warn")}}});
          row.append(role,remove);
        }
        panel.appendChild(row);
      });
      const addForm=el("cloud-team-add");if(addForm)addForm.hidden=!(own&&["owner","admin"].includes(own.role));
      return result.data||[];
    }
    async function addTeamMember(email,role){
      const workspaceId=getStorage().getItem("sitework-cloud-workspace-id");
      if(!workspaceId)throw new Error("Select a workspace first.");
      const address=String(email||"").trim().toLowerCase();
      const emailParts=address.split("@");\n      if(emailParts.length!==2||!emailParts[0]||!emailParts[1]||emailParts[1].indexOf(".")<1||emailParts[1].endsWith(".")||address.indexOf(" ")!==-1)throw new Error("Enter a valid email address.");
      const sb=await getClient();
      const invitation=await sb.rpc("create_workspace_invitation",{p_workspace_id:workspaceId,p_email:address,p_role:role});
      if(invitation.error)throw invitation.error;
      const sent=await sb.auth.signInWithOtp({email:address,options:{emailRedirectTo:root.location.origin+root.location.pathname}});
      if(sent.error)throw sent.error;
      await refreshTeam();
      status("Invitation created and a Sitework sign-in link was requested for "+address+". They will join this workspace after signing in.");
      return invitation.data;
    }
    async function syncNow(){
      if(syncInProgress)return{skipped:true};
      syncInProgress=true;
      try{return await performSyncNow()}finally{syncInProgress=false}
    }
    function scheduleBackgroundSync(){
      if(!root.addEventListener||root.__siteworkCloudSchedulerInstalled)return;
      root.__siteworkCloudSchedulerInstalled=true;
      const run=()=>{
        if(!syncConsent||!root.navigator||root.navigator.onLine===false)return;
        if(doc&&doc.visibilityState==="hidden")return;
        if(Date.now()-lastBackgroundSync<60000)return;
        lastBackgroundSync=Date.now();
        syncNow().catch(error=>status(error.message||"Background sync paused; your local changes remain queued.","warn"));
      };
      root.addEventListener("online",run);
      if(doc)doc.addEventListener("visibilitychange",()=>{if(doc.visibilityState==="visible")run()});
      if(typeof root.setInterval==="function")backgroundTimer=root.setInterval(run,15*60*1000);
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
      const team=el("cloud-team-add");
      if(team)team.addEventListener("submit",async event=>{event.preventDefault();const button=team.querySelector("button[type=submit]");if(button)button.disabled=true;try{await addTeamMember(el("cloud-team-email").value,el("cloud-team-role").value);el("cloud-team-email").value="";}catch(error){status(error.message||"Could not add member.","warn")}finally{if(button)button.disabled=false}});
      const sync=el("cloud-sync-now");
      if(sync)sync.addEventListener("click",async()=>{
        sync.disabled=true;status("Preparing your workspace and syncing queued jobs…");
        try{await syncNow();await refreshWorkspaces();await refreshTeam()}catch(error){status(error.message||"Cloud sync failed. Your local data remains available.","warn")}
        finally{sync.disabled=false}
      });
    }
    return{init,bind,signIn,signOut,saveSyncConsent,syncNow,performSyncNow,pullRemoteJobs,syncWorkspaceSettings,refreshConflicts,resolveConflict,listWorkspaces,selectWorkspace,createWorkspace,refreshWorkspaces,refreshTeam,addTeamMember,cleanupRemoteAttachments,scheduleBackgroundSync,isConfigured:configured};
  }
  return{createController};
});
