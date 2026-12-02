(() => {
  const base = 'http://127.0.0.1:4317';
  let current, inFlight,sessionEpoch=0,pendingRestore=null,startFresh=false;
  const inviteKey='mo.join.v1';
  // An invitation link is kept until this browser signs in, because the launcher is usually started afterwards.
  function storedInvite(){
    try{const saved=JSON.parse(localStorage.getItem(inviteKey));return /^[A-Za-z0-9_-]{43}$/.test(saved?.code)&&Date.now()-saved.at<30*86400000?saved.code:null;}
    catch{return null;}
  }
  function forgetInvite(){try{localStorage.removeItem(inviteKey);}catch{}}
  function keepInvite(code){
    if(!/^[A-Za-z0-9_-]{43}$/.test(code))return false;
    try{localStorage.setItem(inviteKey,JSON.stringify({code,at:Date.now()}));return true;}catch{return false;}
  }
  async function launcherKey(token,body){
    let response,data;
    try{
      response=await fetch(base+'/api/workspace-key',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});
      data=await response.json();
    }catch(error){throw networkError(error,true);}
    if(!response.ok)throw Object.assign(new Error(data.reason||t('실행기에서 작업실 암호를 처리하지 못했습니다.','The launcher could not process the workspace password.')),{code:data.code});
    return data;
  }
  const pendingJobs=new Map();
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  function connectionMessage(code){
    if(code==='studio_unreachable')return t('나오너 사이트에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.','The studio site is unreachable. Check your internet connection and try again.');
    if(code==='launcher_unreachable')return t('실행기와 연결이 끊겼습니다. 이 컴퓨터에서 최신 나오너 실행기를 켜고 브라우저의 로컬 네트워크 접근을 허용한 뒤 다시 시도하세요.','The launcher is unreachable. Open the latest MO launcher on this computer, allow local network access in the browser, then retry.');
    if(code==='launcher_timeout')return t('실행기 응답을 기다리는 시간이 지났습니다. 실행기 창을 켜 둔 채 다시 시도하세요.','The launcher did not respond in time. Keep its window open and retry.');
    if(code==='job_missing')return t('실행기가 다시 시작되었거나 작업 보관 시간이 지났습니다. 현재 단계에서 다시 시도하세요.','The launcher restarted or the saved job expired. Retry the current stage.');
    if(code==='higgsfield_callback_unavailable')return t('이 컴퓨터에서 Higgsfield 로그인 주소(8765, 8766)를 열 수 없습니다. 두 포트를 다른 프로그램이 쓰고 있다면 하나를 비우고 다시 연결해 주세요.','The launcher could not open a Higgsfield sign-in port (8765 or 8766). If other programs are using both ports, free either one and try again.');
  }
  function networkError(error,local){
    const code=local?(error.name==='TimeoutError'?'launcher_timeout':'launcher_unreachable'):'studio_unreachable';
    return Object.assign(new Error(connectionMessage(code)),{code,transport:true});
  }
  async function siteFetch(path,options){
    try{return await fetch(path,options);}catch(error){throw networkError(error,false);}
  }
  const sessions=window.BroadcastChannel?new BroadcastChannel('naoner-sessions-v1'):null;
  function readProfile(raw){
    const email=typeof raw?.email==='string'?raw.email.trim():'';
    if(!email||email.length>320||/[\x00-\x1f\x7f]/.test(email))return null;
    const nickname=typeof raw.nickname==='string'?raw.nickname.trim():'';
    return Object.freeze({email,nickname});
  }
  function accountChanged(){window.dispatchEvent?.(new Event('mo-accountchange'));}
  function clearSession(){sessionEpoch++;current=null;accountChanged();}
  const switched=()=>Object.assign(new Error(t('작업 계정이 변경되었습니다.','The workspace account changed.')),{code:'workspace_changed'});
  function invalidateProfile(session){
    if(!session||current!==session||session.profileStatus==='unverified')return;
    session.profile=null;session.profileStatus='unverified';accountChanged();
  }
  const identityErrors=new Set(['session_expired','account_unverifiable','owner_mismatch','membership_required','login_required','plan_required','workspace_changed']);
  if(sessions)sessions.onmessage=({data})=>{
    if(data?.type==='logout'){clearSession();location.replace('/');return;}
    if(!current)return;
    if(data?.type==='login' && data.subject!==current.subject){clearSession();location.reload();return;}
    if(data?.type==='profile' && data.subject===current?.subject)void ensure(true).catch(()=>{});
  };
  async function connect() {
    const epoch=sessionEpoch;
    const challenge = await siteFetch('/api/session',{cache:'no-store'}).then(r=>r.json());
    let res;
    try {
      res = await fetch(base+'/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nonce:challenge.nonce}),signal:AbortSignal.timeout(35000)});
    } catch(error) { throw networkError(error,true); }
    const data=await res.json();
    if(!res.ok || !data.assertion) {
      const error=new Error(data.reason||'ChatGPT 로그인을 완료한 뒤 다시 연결해 주세요.');
      error.code=data.code;
      if(data.loginUrl) { const u=new URL(data.loginUrl); if(u.protocol==='https:'&& (u.hostname==='auth.openai.com'||u.hostname==='auth0.openai.com'||u.hostname==='chatgpt.com'))error.loginUrl=u.href; }
      throw error;
    }
    if(epoch!==sessionEpoch)throw switched();
    const invite=storedInvite(),claimed=readProfile(data.profile);
    const label=(claimed?.nickname||claimed?.email||'').slice(0,64);
    const signIn=extra=>siteFetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assertion:data.assertion,publicKey:data.publicKey,accountId:data.accountId,
      ...(startFresh?{fresh:true}:{}),...extra})});
    let auth=await signIn(invite?{invite,label}:{}),identity=await auth.json();
    // An open studio enrolls a launcher it has not seen. Only that request carries the name the owner will see in the member list.
    if(!auth.ok&&identity.code==='join_available'){auth=await signIn({join:true,...(label?{label}:{})});identity=await auth.json();}
    if(!auth.ok){
      pendingRestore=identity.code==='workspace_password_required'&&data.accountId?{token:data.token,accountId:data.accountId,salt:identity.salt}:null;
      if(identity.code==='invite_invalid')forgetInvite();
      throw Object.assign(new Error(identity.reason||'작업실을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),{code:identity.code});
    }
    pendingRestore=null;startFresh=false;
    if(invite)forgetInvite();
    if(epoch!==sessionEpoch || (identity.subject && data.installationId && identity.subject!==data.installationId))throw switched();
    const subject=identity.subject||data.installationId||'';
    if(current && current.subject!==subject){clearSession();location.reload();throw switched();}
    const profile=readProfile(data.profile),profileStatus=profile?'ready':data.profile?'unverified':'legacy';
    const changed=current?.profileStatus!==profileStatus||current?.profile?.email!==profile?.email||current?.profile?.nickname!==profile?.nickname;
    current={token:data.token,vaultKey:data.vaultKey,subject,profile,profileStatus,modelPolicyVersion:data.modelPolicyVersion===1?1:0,agentWorkflowVersion:data.agentWorkflowVersion===1?1:0,imageGenerationAvailable:data.imageGenerationAvailable===true,resumableJobs:data.resumableJobs===true,role:identity.role||'owner',isOwner:identity.isOwner??(identity.role!=='guest'),cloudAvailable:identity.cloudAvailable===true,backupEnabled:identity.backupEnabled===true};
    current.accountId=typeof data.accountId==='string'?data.accountId:'';current.workspaceKeyVersion=data.workspaceKeyVersion===1?1:0;
    current.specialistWorkflowVersion=data.specialistWorkflowVersion===1?1:0;current.designResearchVersion=[1,2].includes(data.designResearchVersion)?data.designResearchVersion:0;current.screenLookVersion=data.screenLookVersion===1?1:0;
    current.designReferenceVersion=data.designReferenceVersion===1?1:0;
    current.figmaDraftVersion=data.figmaDraftVersion===1?1:0;
    current.screenComponentVersion=data.screenComponentVersion===1?1:0;
    current.stageSkillsVersion=data.stageSkillsVersion===1?1:0;
    current.uiMockReferenceVersion=data.uiMockReferenceVersion===1?1:0;
    current.uiMockProviderVersion=data.uiMockProviderVersion===1?1:0;
    current.visualAssetsVersion=data.visualAssetsVersion===1?1:0;
    current.subscriptionImageVersion=data.subscriptionImageVersion===1?1:0;
    current.sampleDataVersion=data.sampleDataVersion===1?1:0;
    current.mobileReviewVersion=data.mobileReviewVersion===1?1:0;
    current.androidEmulator=data.androidEmulator===1?1:0;
    current.deployVersion=data.deployVersion===1?1:0;
    current.developmentVersion=data.developmentVersion===1?1:0;
    current.personalImageLoginVersion=data.personalImageLoginVersion===1?1:0;
    current.personalOAuthLinkVersion=Number.isSafeInteger(data.personalOAuthLinkVersion)?data.personalOAuthLinkVersion:0;
    current.higgsfieldImageAvailable=current.uiMockProviderVersion===1&&data.higgsfieldImageAvailable===true;
    if(changed)accountChanged();
    sessions?.postMessage({type:'login',subject});
    return current;
  }
  function ensure(force=false) {
    if(!force && current)return Promise.resolve(current);
    if(!inFlight){
      const previous=current;
      inFlight=connect().catch(err=>{invalidateProfile(previous);throw err;}).finally(()=>{inFlight=null;});
    }
    return inFlight;
  }
  async function post(name,body,timeout,retry=true,expectedSubject) {
    const session=await ensure();
    if(expectedSubject!==undefined && expectedSubject!==session.subject)throw switched();
    let response,data;
    try{
      response=await fetch(base+'/api/'+name,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.token},body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
      data=await response.json();
    }catch(error){throw networkError(error,true);}
    if(response.status===401 && data.code==='session_expired' && retry){await ensure(true);return post(name,body,timeout,false,expectedSubject);}
    if(!response.ok || data.available===false){
      if(identityErrors.has(data.code))invalidateProfile(session);
      const error=new Error(connectionMessage(data.code)||data.reason||'작업을 완료하지 못했습니다. 다시 시도해 주세요.');
      error.code=data.code;
      throw error;
    }
    return data;
  }
  async function api(name,body,localProjectId,resumeOnly=false,operationId) {
    const session=await ensure();
    if(name==='specialist'){
      if(session.specialistWorkflowVersion!==1||!operationId)throw new Error('전문가 호출을 지원하는 실행기를 연결해 주세요.');
      const poll=()=>post('job-status',{operationId},35000,true,session.subject);
      let result=resumeOnly?await poll():await post(name,{...body,operationId},35000,true,session.subject);
      while(result.pending===true){await new Promise(resolve=>setTimeout(resolve,1500));result=await poll();}
      return result;
    }
    const image=name==='design-image';
    if(image&&(!localProjectId||Object.hasOwn(body,'projectId')))throw new Error('이미지 작업 범위를 확인할 수 없습니다.');
    const missing=()=>Object.assign(new Error(connectionMessage('job_missing')),{code:'job_missing'});
    if(image&&resumeOnly&&!session.resumableJobs)throw missing();
    if(!session.resumableJobs||!['plan','build','review','supervise','look','design-image','development'].includes(name)||
        name==='development'&&['archive','status'].includes(body.action))
      return post(name,body,name.startsWith('vault/')?35000:660000,true,session.subject);
    const key='mo.pending-job.v1.'+session.subject+'.'+(image?localProjectId:body.projectId||'studio')+'.'+name+(image?'.'+body.stage:'');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
    const signature=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
    let prior=pendingJobs.get(key);
    try{prior=JSON.parse(localStorage.getItem(key))||prior;}catch{}
    if(image&&resumeOnly&&!operationId&&prior?.signature!==signature)throw missing();
    const entry=operationId?{signature,id:operationId}:prior?.signature===signature?prior:{signature,id:crypto.randomUUID()};
    pendingJobs.set(key,entry);
    try{localStorage.setItem(key,JSON.stringify(entry));}catch{}
    const finish=()=>{
      if(pendingJobs.get(key)?.id===entry.id)pendingJobs.delete(key);
      try{if(JSON.parse(localStorage.getItem(key))?.id===entry.id)localStorage.removeItem(key);}catch{}
    };
    try{
      const checkImage=image&&(resumeOnly||prior?.signature===signature&&prior.id===entry.id);
      let result=checkImage?await post('job-status',{operationId:entry.id},35000,true,session.subject):await post(name,{...body,operationId:entry.id},35000,true,session.subject);
      while(result.pending===true){
        await new Promise(resolve=>setTimeout(resolve,1500));
        result=await post('job-status',{operationId:entry.id},35000,true,session.subject);
      }
      finish();return result;
    }catch(error){
      if(!error.transport)finish();
      throw error;
    }
  }
  async function cloudRequest(path,body,retry=true){
    const session=await ensure(),subject=session.subject;
    const r=await siteFetch(path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({...body,expectedSubject:subject}),signal:AbortSignal.timeout(25000)});
    if(r.status===401&&retry){await ensure(true);return cloudRequest(path,body,false);}
    const data=await r.json().catch(()=>{throw new Error(r.status===413?'프로젝트가 클라우드 백업의 요청 크기 제한을 넘었습니다.':'클라우드 백업 서비스 응답을 확인할 수 없습니다.');});
    if(!r.ok){if(identityErrors.has(data.code))invalidateProfile(session);const error=new Error(data.reason||'계정 백업에 연결할 수 없습니다.');error.code=data.code;throw error;}
    return data;
  }
  window.OfficeConnection={ensure,api,connectionMessage,keepInvite,
    get invited(){return Boolean(storedInvite());},
    // On a new device of an account that already has a workspace: fetch its key with the password, then sign in again.
    async restoreWorkspace(password){
      if(!pendingRestore)throw new Error(t('작업실 열기를 다시 눌러 주세요.','Select “Open with my PC account” again.'));
      const {token,accountId,salt}=pendingRestore;
      const {verifier}=await launcherKey(token,{action:'verifier',password,salt});
      const reply=await siteFetch('/api/workspace-key/get',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({accountId,verifier})});
      const sealed=await reply.json().catch(()=>({}));
      if(!reply.ok)throw Object.assign(new Error(sealed.reason||t('작업실 암호를 확인하지 못했습니다.','Could not check the workspace password.')),{code:sealed.code});
      await launcherKey(token,{action:'restore',password,salt,iv:sealed.iv,data:sealed.data});
      pendingRestore=null;
      return ensure(true);
    },
    startFresh(){startFresh=true;pendingRestore=null;return ensure(true);},
    async workspacePasswordSet(){
      const session=await ensure();
      if(!session.workspaceKeyVersion||!session.accountId||!session.cloudAvailable)return null;
      return (await cloudRequest('/api/workspace-key/status',{accountId:session.accountId})).set===true;
    },
    async setWorkspacePassword(password){
      const session=await ensure();
      if(!session.workspaceKeyVersion)throw new Error(t('최신 나오너 실행기를 받아 다시 연 뒤 시도해 주세요.','Open the latest MO launcher and try again.'));
      const sealed=await post('workspace-key',{action:'wrap',password},35000,true,session.subject);
      await cloudRequest('/api/workspace-key/put',sealed);
    },
    async connectPersonalImage(showProgress,workspaceId){
      let session=await ensure();
      const subject=session.subject;
      if(session.personalOAuthLinkVersion<2)session=await ensure(true);
      if(session.subject!==subject)throw switched();
      if(!session.personalImageLoginVersion||session.personalOAuthLinkVersion<2){
        const message=t('최신 나오너 실행기를 받아 압축을 풀고, 기존 실행기를 닫은 뒤 새 실행기를 열어 주세요.','Download and unzip the latest MO launcher, close the previous launcher, then open the new one.');
        throw Object.assign(new Error(message),{code:'higgsfield_launcher_update'});
      }
      let result=await post('personal-image-login',workspaceId?{action:'confirm',workspaceId}:{action:'start'},35000,false,subject);
      while(result.state==='pending'){
        showProgress?.(result.authorizeUrl);
        await new Promise(resolve=>setTimeout(resolve,2200));
        result=await post('personal-image-login',{action:'status'},35000,true,subject);
      }
      if(result.state!=='connected')throw Error(t('개인 워크스페이스 로그인을 다시 시작하세요.','Start personal workspace sign-in again.'));
      const refreshed=await ensure(true);
      if(refreshed.subject!==subject)throw switched();
      if(!refreshed.higgsfieldImageAvailable)throw Error(t('개인 워크스페이스 연결을 확인할 수 없어요.','Unable to verify your personal workspace.'));
      window.dispatchEvent(new Event('mo-image-account-connected'));
    },
    async figma(action,body={}){
      if(!['status','connect','disconnect','frame'].includes(action))throw new Error('Unknown Figma action');
      const session=await ensure();
      const options={method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...body,expectedSubject:session.subject}),signal:AbortSignal.timeout(35000)};
      const send=()=>siteFetch('/api/figma/'+action,options);
      let response=await send();
      if(response.status===401){
        const refreshed=await ensure(true);
        if(refreshed.subject!==session.subject)throw switched();
        response=await send();
      }
      if(current?.subject!==session.subject)throw switched();
      const data=await response.json().catch(()=>null);
      if(!response.ok||!data)throw Object.assign(new Error(data?.reason||t('Figma 연결 상태를 확인하지 못했습니다.','Could not reach the Figma connection service.')),{code:data?.code});
      return data;
    },
    get workspace(){
      if(!current)return null;
      const {subject,role,isOwner,cloudAvailable,backupEnabled,profile,profileStatus,modelPolicyVersion,agentWorkflowVersion,specialistWorkflowVersion,designResearchVersion,designReferenceVersion,screenComponentVersion,stageSkillsVersion,uiMockReferenceVersion,imageGenerationAvailable,uiMockProviderVersion,visualAssetsVersion,higgsfieldImageAvailable,figmaDraftVersion}=current;
      return Object.freeze({developmentVersion:current.developmentVersion,screenLookVersion:current.screenLookVersion,personalImageLoginVersion:current.personalImageLoginVersion,personalOAuthLinkVersion:current.personalOAuthLinkVersion,sampleDataVersion:current.sampleDataVersion,subscriptionImageVersion:current.subscriptionImageVersion,mobileReviewVersion:current.mobileReviewVersion,androidEmulator:current.androidEmulator,deployVersion:current.deployVersion,subject,role,isOwner,cloudAvailable,backupEnabled,profile,profileStatus,modelPolicyVersion,agentWorkflowVersion,specialistWorkflowVersion,designResearchVersion,designReferenceVersion,screenComponentVersion,stageSkillsVersion,uiMockReferenceVersion,imageGenerationAvailable,uiMockProviderVersion,visualAssetsVersion,higgsfieldImageAvailable,figmaDraftVersion});
    },
    async setNickname(nickname){
      const epoch=sessionEpoch,session=await ensure();
      if(!session.profile)throw new Error(t('계정 정보를 다시 확인해 주세요.','Reconnect to verify your account.'));
      const result=await post('profile/name',{nickname},35000,true,session.subject);
      const profile=readProfile(result.profile);
      if(epoch!==sessionEpoch||!profile||!current||current.subject!==session.subject||profile.email.toLowerCase()!==current.profile?.email.toLowerCase())throw switched();
      current.profile=profile;current.profileStatus='ready';accountChanged();
      sessions?.postMessage({type:'profile',subject:current.subject});
      return profile;
    },
    cloud:(name,body)=>cloudRequest('/api/project-vault/'+name.replace(/^vault\//,''),body),
    async setCloudBackup(enabled){
      const result=await cloudRequest('/api/account/backup',{enabled});
      if(result.subject!==current.subject)throw new Error('계정이 변경됐습니다. 스튜디오를 다시 여세요.');
      current.backupEnabled=result.backupEnabled===true;
      return current.backupEnabled;
    },
    logout:async()=>{
    clearSession();
    await fetch('/api/session',{method:'DELETE'});
    sessions?.postMessage({type:'logout'});
    location.replace('/');
  }};
})();
