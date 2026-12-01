(() => {
  'use strict';
  const extension='.mo-project';
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const signature=encoder.encode('MO-PROJECT\0\x01');
  const ivSize=12,tagSize=16,cipherLimit=8*1024*1024;
  const maxFileBytes=signature.length+ivSize+cipherLimit;
  const fields=new Set(('name brief target mode stage createdAt planned generatedSpec generatedQuestions recommendations answers '+
    'wireLayout designIndex designBatch designKit keyColor colorPalette colorMode fontId designDraft composition '+
    'generatedHtml prototypeHtml previousArtifact acceptanceTests prototypeAcceptanceTests mobileReviewVersion prototypeDeviceRuns browserReview poChecks research releaseReview '+
    'stageRequests agentReviews specialistRuns log workflowHistory figmaUrl figmaReference destination modelUsage designImages imageAttempts automaticUIMock uiMockProvider uiMockOrder uiMockRules automaticImages uiMockReference visualAssetsVersion visualAssetFiles visualAssetDraftFiles sampleDataVersion paletteVersion error errorCode').split(' '));
  for(const key of ['projectType','development','developmentAccent','restoreDevelopment'])fields.add(key);
  const lists=['generatedQuestions','acceptanceTests','prototypeAcceptanceTests','poChecks','stageRequests','specialistRuns','log','workflowHistory','modelUsage'];
  const dictionaries=['generatedSpec','recommendations','answers','designDraft','composition','browserReview','research','releaseReview','agentReviews','previousArtifact','designImages','imageAttempts','figmaReference'];
  const stringFields=['name','generatedHtml','prototypeHtml','figmaUrl','destination','colorPalette','colorMode','fontId','error','errorCode'];
  const isObject=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
  const secret=/^(?:token|accessToken|refreshToken|idToken|authToken|session|sessionToken|sessionCookie|bearerToken|apiKey|vaultKey|privateKey|privatePem|privateJwk|signingKey|installationKey|installationId|password|secret|secretKey|clientSecret|authorization|cookie|credentials|prototype|constructor)$/i;
  const localized=(ko,en)=>globalThis.OfficeLocale?.t?.(ko,en)||ko;
  const invalid=()=>new Error(localized('이 파일은 지원되는 MO 프로젝트 백업이 아닙니다.','This file is not a supported MO project backup.'));
  const tooLarge=()=>new Error(localized('프로젝트 파일이 8 MiB 보호 한도를 초과합니다.','This project exceeds the 8 MiB encrypted payload limit.'));
  const shortText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
  function portableDevelopmentSources(d,pending) {
    const files=pending?.files||d.files;
    const changes=pending?.changes||d.requirements.filter(r=>r.id.startsWith('change-')).map(r=>r.name);
    let proposal=pending?.proposal||d.proposal;
    // Earlier backup files stripped structured authorization fields. Their
    // generated architecture JSON often still contains the original policy.
    if(proposal?.technical && !Object.hasOwn(proposal.technical,'authorization')){
      let policy;
      try{policy=JSON.parse(files?.['docs/architecture.json']).proposedArchitecture?.authorization;}catch{}
      if(globalThis.OfficeArtifactSecurity?.safeAuthorizationPolicy(policy)){
        proposal={...proposal,technical:{...proposal.technical,authorization:policy}};
      }else proposal=undefined; // Legacy backup without a recoverable policy follows its existing planning path.
    }
    return {files,changes,...(proposal?{proposal}:{})};
  }
  function sanitizedJSON(project){
    const d=project?.development;
    const policyOwners=new Set([d?.proposal?.technical,project?.restoreDevelopment?.proposal?.technical,
      d?.architecture,d?.architecture?.proposedArchitecture].filter(isObject));
    return JSON.stringify(project,function(key,value){
      if(key==='authorization' && policyOwners.has(this)){
        if(!globalThis.OfficeArtifactSecurity?.safeAuthorizationPolicy(value))throw invalid();
        return value;
      }
      return secret.test(key.replace(/[-_]/g,''))||key==='__proto__'?undefined:value;
    });
  }
  const mobileTarget=target=>target==='ios'||target==='android';
  function validJourney(spec){
    const flow=spec?.userFlow,journey=spec?.mobileJourney;
    if(!Array.isArray(flow)||flow.length<2||flow.length>6||!shortText(journey?.label,120)||
      !Array.isArray(journey.steps)||journey.steps.length!==flow.length)return false;
    return journey.steps.every((step,i)=>{
      if(!isObject(step)||typeof step.value!=='string'||step.value.length>400||
        typeof step.selector!=='string'||!/^#[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(step.selector))return false;
      const kind=flow[i]?.trigger?.kind;
      if(i===flow.length-1)return kind==='none'&&['assertText','assertValue'].includes(step.action)&&Boolean(step.value.trim());
      if(kind==='field')return ['fill','change'].includes(step.action)&&Boolean(step.value.trim());
      return ['item','button'].includes(kind)&&step.action==='click'&&step.value==='';
    });
  }
  function validDeviceRuns(runs){
    if(!Array.isArray(runs)||runs.length>2||new Set(runs.map(run=>run?.target)).size!==runs.length)return false;
    return runs.every(run=>{
      if(!isObject(run)||!mobileTarget(run.target)||!shortText(run.device,100)||typeof run.ok!=='boolean')return false;
      const validSize=n=>Number.isInteger(n)&&n>0||!run.ok&&(n===null||n===0);
      return validSize(run.width)&&validSize(run.height)&&Array.isArray(run.scenarios)&&run.scenarios.length>0&&
        run.scenarios.length<=10&&run.scenarios.every((item,i)=>isObject(item)&&item.kind===(i===0?'journey':'feature')&&
          shortText(item.label,120)&&typeof item.ok==='boolean'&&shortText(item.detail,1200)&&(!run.ok||item.ok));
    });
  }
  function validate(p){
    if(!isObject(p)||p.deleted===true||typeof p.brief!=='string'||!p.brief.trim()||p.brief.length>16000
      ||!['web','ios','android'].includes(p.target)||!['auto','guided'].includes(p.mode)
      ||!Number.isInteger(p.stage)||p.stage<0||p.stage>5)throw invalid();
    if(p.projectType!=null&&!['app','fullstack','agent'].includes(p.projectType))throw invalid();
    if(p.development!=null){
      const d=p.development;
      if(!isObject(d)||d.schema!==1||d.projectType!==p.projectType||d.brief!==p.brief||!isObject(d.files)||
        !Array.isArray(d.requirements)||!d.requirements.every(r=>isObject(r)&&typeof r.id==='string'&&typeof r.name==='string')||
        !Array.isArray(d.events)||!Array.isArray(d.history)||!Number.isInteger(d.version)||d.version<0||
        !Number.isInteger(d.next)||d.next<0||d.next>5||Object.values(d.files).some(value=>typeof value!=='string'))throw invalid();
    }
    if(lists.some(key=>p[key]!=null&&!Array.isArray(p[key]))
      ||dictionaries.some(key=>p[key]!=null&&!isObject(p[key]))
      ||stringFields.some(key=>p[key]!=null&&typeof p[key]!=='string'))throw invalid();
    for(const row of p.stageRequests||[]){
      if(!isObject(row)||typeof row.id!=='string'||typeof row.text!=='string'||!Number.isInteger(row.stage)||row.stage<0||row.stage>4||!['applied','pending','failed','cancelled'].includes(row.state))throw invalid();
    }
    if([p.log,p.modelUsage,p.specialistRuns].some(rows=>rows?.some(row=>!isObject(row))))throw invalid();
    if(p.uiMockReference!=null && !globalThis.OfficeUIMock?.valid(p.uiMockReference))throw invalid();
    if(p.uiMockProvider!=null&&!['codex','higgsfield','openai'].includes(p.uiMockProvider))throw invalid();
    if(p.uiMockOrder!=null&&!['rules-first','image-first'].includes(p.uiMockOrder))throw invalid();
    if(p.uiMockRules!=null&&!globalThis.OfficeUIMock?.validRules(p.uiMockRules,p.uiMockReference?.digest))throw invalid();
    if(p.visualAssetsVersion!=null&&p.visualAssetsVersion!==1)throw invalid();
    if(p.sampleDataVersion!=null&&p.sampleDataVersion!==1)throw invalid();
    if(p.mobileReviewVersion!=null&&(p.mobileReviewVersion!==1||!mobileTarget(p.target)))throw invalid();
    if((p.generatedSpec?.mobileJourney!==undefined||p.mobileReviewVersion===1&&p.planned)&&!validJourney(p.generatedSpec))throw invalid();
    for(const runs of [p.prototypeDeviceRuns,p.browserReview?.deviceRuns]){
      if(runs!=null&&!validDeviceRuns(runs))throw invalid();
    }
    if((p.generatedSpec?.sampleData!==undefined||p.sampleDataVersion===1&&p.planned)&&!globalThis.OfficeSampleData?.valid(p.generatedSpec?.sampleData,p.generatedSpec?.screens))throw invalid();
    for(const files of [p.visualAssetFiles,p.visualAssetDraftFiles]){
      if(files!=null&&(!isObject(files)||Object.entries(files).some(([id,file])=>!globalThis.OfficeVisualAssets?.validFile(file,id))))throw invalid();
    }
    if(p.visualAssetsVersion===1&&p.generatedSpec?.visualAssets!=null&&!globalThis.OfficeVisualAssets?.validSlots(p.generatedSpec.visualAssets,p.generatedSpec.screens))throw invalid();
    if(p.workflowHistory?.some(row=>!isObject(row)||typeof row.id!=='string'||typeof row.key!=='string'||
      !Number.isInteger(row.stage)||row.stage<0||row.stage>4||!Number.isFinite(row.at)||
      !['working','waiting','failed','done'].includes(row.state)))throw invalid();
    return Object.fromEntries(Object.entries(p).filter(([key])=>fields.has(key)));
  }
  async function exportProject(id,vault){
    if(typeof id!=='string'||!id||!vault?.key)throw invalid();
    const record=await vault.read(id);
    if(!record||record.id!==id||record.deleted)throw new Error(localized('저장된 프로젝트를 찾을 수 없습니다.','The saved project could not be found.'));
    const project=validate(await vault.decode(record));
    const json=sanitizedJSON(project);
    const data=encoder.encode(json);
    if(data.byteLength+tagSize>cipherLimit)throw tooLarge();
    const iv=crypto.getRandomValues(new Uint8Array(ivSize));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:signature},vault.key,data);
    const title=String(project.name||project.generatedSpec?.name||'MO').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'-').slice(0,64).replace(/[. ]+$/,'')||'MO';
    const filename=title+'-'+new Date().toISOString().slice(0,10)+extension;
    return {blob:new Blob([signature,iv,encrypted],{type:'application/octet-stream'}),filename};
  }
  async function importProject(file,vault){
    if(!vault?.key||typeof file?.arrayBuffer!=='function'||!Number.isSafeInteger(file.size))throw invalid();
    if(file.size>maxFileBytes)throw tooLarge();
    if(file.size<=signature.length+ivSize+tagSize)throw invalid();
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.byteLength!==file.size||!signature.every((v,i)=>bytes[i]===v))throw invalid();
    let decrypted;
    try{
      decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(signature.length,signature.length+ivSize),additionalData:signature},vault.key,bytes.subarray(signature.length+ivSize));
    }catch{throw new Error(localized('이 작업실의 키로 파일을 열 수 없습니다. 백업한 작업실과 파일 상태를 확인하세요.','This workspace could not unlock the file. Check the original workspace and file integrity.'));}
    let source;
    try{source=JSON.parse(sanitizedJSON(JSON.parse(decoder.decode(decrypted))));}catch{throw invalid();}
    const project=validate(source);
    project.id=crypto.randomUUID();
    project.createdAt=new Date().toISOString();
    project.name=String(project.name||project.generatedSpec?.name||project.brief).slice(0,92)+localized(' (복원 사본)',' (restored copy)');
    project.paused=true;
    if(project.development){
      // A restored copy has a new project ID. Confirmation must come from its
      // own workspace and the exact bytes it will deliver.
      const d=project.development;
      project.restoreDevelopment=portableDevelopmentSources(d,project.restoreDevelopment);
      project.development={...d,next:0,version:0,files:{},check:null,delivery:null,verdict:null,releaseVerdict:null,verifiedVersion:null,lastPassingVersion:null,history:[]};
      project.stage=0;project.planned=false;project.error='';delete project.errorCode;
    }
    const resume=localized('백업에서 복원했습니다. 이 요청을 다시 시도할 수 있습니다.','Restored from backup. Retry this request to resume it.');
    if(project.stageRequests)project.stageRequests=project.stageRequests.map(row=>row.state==='pending'?{...row,state:'failed',error:resume}:row);
    if(project.specialistRuns)project.specialistRuns=project.specialistRuns.map(row=>row.status==='pending'?{...row,status:'failed',error:resume}:row);
    for(const [id,attempt] of Object.entries(project.imageAttempts||{})){
      if(id.startsWith('visual-')&&['working','interrupted'].includes(attempt?.status))project.imageAttempts[id]={status:'failed',error:resume};
    }
    // A restored copy can be run independently of the source project's live operation.
    for(const row of project.workflowHistory||[])if(row.state==='working'||row.resumePending){
      row.state='waiting';row.detail=resume;row.endedAt=Date.now();delete row.resumePending;
    }
    if(encoder.encode(JSON.stringify(project)).length+tagSize+96>cipherLimit)throw tooLarge();
    await vault.save(project);
    return project;
  }
  globalThis.OfficeProjectFiles=Object.freeze({extension,maxFileBytes,exportProject,importProject,portableDevelopmentSources});
})();
