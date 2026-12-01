import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from './codex.mjs';
import {createDevelopmentScaffold} from './development-adapters.mjs';
import {withDevelopmentWorkspace, validateDevelopmentFiles} from './development-workspace.mjs';
import {createDevelopmentArchive, runDevelopmentArchive} from './development-runner.mjs';
import {proposeDevelopmentEdit} from './development-coder.mjs';
import {planDevelopmentScope,validateDevelopmentProposal} from './development-planner.mjs';
import {developmentVerdict} from './supervisor.mjs';
import {isVaultProjectDeleted} from './vault.mjs';

const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const problem = (code,reason)=>new StudioError(409,code,reason);
const boundedText = (s,max)=>typeof s==='string' && s.trim().length>0 && s.length<=max && globalThis.OfficeArtifactSecurity.redact(s)===s;
const duties = [
  ['requirements','기획','이용자 요청','기능과 제약'],
  ['specification','기획','기능과 제약','기능별 인수 조건'],
  ['architecture','설계','기능별 인수 조건','API·데이터·파일 명세'],
  ['scaffolding','개발','기술 명세','프로젝트 파일'],
  ['implementation','개발','명세와 현재 파일','소스 버전과 변경 내역'],
  ['dependency','실행기','잠금 파일과 배포본','설치 로그'],
  ['build','실행기','설치한 프로젝트','빌드 로그'],
  ['runtime','실행기','시작 명령','서버 응답'],
  ['functional','검수','인수 조건과 테스트 데이터','기능별 실행 결과'],
  ['security','검수','입력 및 접근 규칙','거부 동작 검사 결과'],
  ['repair','개발','실패 로그와 현재 파일','수정 내역'],
  ['regression','검수','현재 소스와 기존 인수 조건','재실행 기록'],
  ['delivery','감독','전체 소스와 필수 기능별 증거','검증한 ZIP의 SHA-256']
];
function log(state,id,status,detail,version,data={}) {
  const row={id,status,at:new Date().toISOString(),version,detail,...data};
  state.events.push(row);
  if(state.events.length>180)state.events.splice(0,state.events.length-180);
}
function snapshot(ws,state) {
  return {...state, duties, checkpoint:checkpoint(ws,state), version:ws.head, history:ws.history.slice(-12),files:ws.read()};
}
const checkpoint=(ws,state)=>hash(JSON.stringify([ws.head,state]));
function assertVersion(ws,expected) {
  if(expected!==ws.head)throw problem('workspace_conflict','다른 버전이 저장되었습니다. 현재 기록을 다시 불러와 주세요.');
}
function requireStep(state,step) {
  if(state.next!==step)throw problem('development_stage','먼저 앞 단계의 결과를 확인해 주세요.');
}
function verdictFor(state,run,digest) {
  return developmentVerdict(state.requirements,run,digest);
}
function recordRun(state,run,version) {
  const groups={dependency:['dependency'],build:['build','lint','typecheck'],runtime:['runtime'],functional:['functional','acceptance'],security:['security']};
  for(const [id,stages] of Object.entries(groups)) {
    const rows=run.results.filter(r=>stages.includes(r.stage) || id==='security' && r.evidenceIds?.some(key=>['pdf-access','issue-readonly'].includes(key)));
    const status=!rows.length?'unverified':rows.every(r=>r.passed)?'passed':'failed';
    log(state,id,status,rows.map(r=>r.evidenceIds?.join(', ')||r.stage).join(', ')||run.status,version);
  }
}
function runSummary(run) {
  return run.results.filter(row=>!row.passed).map(row=>[row.evidenceId||row.stage,row.exitCode,row.log?.slice(-1500)].join(' ')).join('\n').slice(-6000)||run.status;
}
function archiveFiles(files,state,version) {
  return {...files,'docs/validation.json':JSON.stringify({
    sourceVersion:version, adapter:state.adapterId, requirements:state.verdict?.features||state.requirements,
    sourceCheck:state.check||null, incomplete:!state.verdict?.complete,
    deliveryCheck:'The launcher returns a separate receipt bound to the SHA-256 of this ZIP.'
  },null,2)+'\n'};
}

export function developmentRequest(folder,owner,body,{signal,runner=runDevelopmentArchive,coder=proposeDevelopmentEdit,planner=planDevelopmentScope}={}) {
  return withDevelopmentWorkspace(folder,owner,body.projectId,async ws=>{
    let state=ws.state;
    const save=()=>ws.saveState(state);
    const files=()=>ws.read();
    const archive=()=>createDevelopmentArchive(archiveFiles(files(),state,ws.head));
    const check=async (bytes)=>runner(bytes,{adapterId:state.adapterId,signal});
    const commit=async (sources,reason)=>{
      const result=await ws.commit(sources,{reason},ws.head);
      return result;
    };
    const runEdit=async (instruction,diagnostics)=>{
      const result=await coder({files:files(),brief:state.brief,architecture:state.architecture,instruction,diagnostics,ownerCheck:owner.assertAccount,signal});
      const change=await commit(result.files,result.summary);
      state.modelUsage=[...state.modelUsage.slice(-29),result.usage].filter(Boolean);
      log(state,'implementation','done',result.summary,change.version,{paths:change.diff.map(d=>d.path)});
      return change.diff.length;
    };
    if(body.action==='status'){
      if(state&&body.known===checkpoint(ws,state))return {unchanged:true};
      return {development:state?snapshot(ws,state):null};
    }
    if(body.action==='plan'){
      if(await isVaultProjectDeleted(folder,body.projectId))throw new StudioError(410,'project_deleted','이미 삭제한 프로젝트입니다.');
      if(!boundedText(body.brief,16000)||!['fullstack','agent'].includes(body.projectType))throw new StudioError(400,'development_input','원본 요청과 프로젝트 유형을 확인해 주세요.');
      if(state&&(state.brief!==body.brief || state.projectType!==body.projectType))throw problem('development_identity','이 프로젝트에 저장한 요청과 유형이 다릅니다.');
      let restoredProposal;
      if(body.restoreProposal!==undefined){
        if(ws.head)throw problem('workspace_conflict','소스가 있는 작업공간에는 기획안을 덮어쓸 수 없습니다.');
        restoredProposal=validateDevelopmentProposal(body.brief,body.restoreProposal);
        if(state&&(!state.proposal||JSON.stringify(restoredProposal)!==JSON.stringify(validateDevelopmentProposal(body.brief,state.proposal))))throw problem('development_identity','이미 저장된 기획안과 복원할 기획안이 다릅니다.');
      }
      if(!state){
        const input={brief:body.brief,projectType:body.projectType};
        let plan=await createDevelopmentScaffold(input),proposal;
        if(restoredProposal||plan.requirements.some(r=>r.id==='requested-scope')){
          proposal=restoredProposal||await planner({...input,scaffold:plan,ownerCheck:owner.assertAccount,signal});
          plan=await createDevelopmentScaffold({...input,spec:proposal.spec,technical:proposal.technical});
        }
        state={schema:1,brief:body.brief,projectType:body.projectType,adapterId:plan.adapterId,architecture:plan.architecture,requirements:plan.requirements,
          ...(proposal?{proposal:{spec:proposal.spec,technical:proposal.technical}}:{}),
          next:0,events:[],approvals:[],modelUsage:proposal?.usage?[{...proposal.usage,kind:'plan'}]:[],repairAttempts:0,verifiedVersion:null};
        for(const id of ['requirements','specification','architecture'])log(state,id,'done',plan.adapterId,0);
        await save();
      }
      return {development:snapshot(ws,state)};
    }
    if(!state)throw problem('development_missing','이 실행기에 프로젝트 기록이 없습니다. 저장한 소스로 작업공간을 복구하세요.');
    if(body.action==='archive'){
      assertVersion(ws,body.version);
      if(!ws.head)throw problem('development_empty','아직 프로젝트 파일이 없습니다.');
      const bytes=archive(),sha256=hash(bytes);
      const verified=state.next===5 && state.delivery?.archiveSha256===sha256 && state.verifiedVersion===ws.head;
      return {base64:bytes.toString('base64'),sha256,verified,version:ws.head};
    }
    // A replay after the bridge restarts returns its durable result. A stale
    // client cannot use it to approve or change a newer source version.
    if(body.requestId && body.requestId===state.lastRequest?.id && state.lastRequest.fingerprint===hash(JSON.stringify(body)))return {development:snapshot(ws,state)};
    assertVersion(ws,body.version);
    switch(body.action){
      case 'approve':
        requireStep(state,0);
        state.approvals.push({step:0,mode:body.mode==='guided'?'guided':'auto',at:new Date().toISOString()});
        state.next=1;
        break;
      case 'scaffold': {
        requireStep(state,1);
        if(!ws.head){
          const scaffold=await createDevelopmentScaffold({brief:state.brief,projectType:state.projectType,...state.proposal});
          await commit(scaffold.files,'프로젝트 뼈대 생성');
          log(state,'scaffolding','done',state.adapterId,ws.head);
        }
        if(state.proposal){
          await runEdit('Implement the functional requirements in the current project.',[]);
        }else log(state,'implementation','done',state.adapterId,ws.head);
        state.next=2;break;
      }
      case 'restore': {
        // Backup source is input. Test receipts from another machine or copy
        // can never authorize release for the restored files.
        if(ws.head)throw problem('development_exists','소스가 이미 있는 작업공간입니다.');
        validateDevelopmentFiles(body.files);
        if(body.changes!==undefined&&(!Array.isArray(body.changes)||body.changes.length>64||!body.changes.every(change=>boundedText(change,2000))))throw problem('development_restore','복구할 수정 요청을 확인해 주세요.');
        await commit(body.files,'암호화 백업에서 소스 복구');
        for(const [index,name] of (body.changes||[]).entries())state.requirements.push({id:'change-restored-'+index,name,required:true,status:'MANUAL_VERIFICATION_REQUIRED',evidenceIds:[]});
        state.next=2;
        log(state,'implementation','done','복구한 소스의 검수를 다시 시작합니다.',ws.head);
        break;
      }
      case 'edit':
      case 'rollback': {
        if(!ws.head)throw problem('development_empty','먼저 프로젝트 파일을 생성하세요.');
        if(body.action==='edit'){
          if(!boundedText(body.instruction,2000))throw new StudioError(400,'development_input','수정할 내용에서 비밀값을 지우고 2,000자 안으로 적어 주세요.');
          const changed=await runEdit(body.instruction,[]);
          // A new functional request is an additional requirement. Existing
          // probes cannot certify an arbitrary change requested after planning.
          state.requirements.push({id:'change-'+randomUUID(),name:body.instruction,required:true,status:'MANUAL_VERIFICATION_REQUIRED',evidenceIds:[]});
          if(!changed)log(state,'implementation','blocked','수정 요청을 저장했지만 바뀐 파일이 없습니다.',ws.head);
        }else{
          if(!Number.isInteger(body.restoreVersion)||body.restoreVersion<1)throw problem('development_version','복구할 버전을 선택하세요.');
          const change=await commit(ws.read(body.restoreVersion),'버전 '+body.restoreVersion+' 복구');
          if(state.lastRelease?.version===body.restoreVersion){
            state.requirements=structuredClone(state.lastRelease.requirements);
          }
          log(state,'repair','done','버전 '+body.restoreVersion+'의 파일을 복구했습니다.',change.version);
        }
        state.next=2;state.check=null;state.delivery=null;state.releaseVerdict=null;state.verdict=null;state.verifiedVersion=null;state.repairAttempts=0;delete state.lastFailure;
        break;
      }
      case 'verify': {
        requireStep(state,2);
        let bytes=createDevelopmentArchive(files());
        let run=await check(bytes);
        recordRun(state,run,ws.head);
        while(run.status==='failed' && state.repairAttempts<2){
          const diagnostics=runSummary(run);
          const signature=hash(diagnostics.replace(/\b\d+(?:\.\d+)?(?:ms|s)\b/g,'<time>'));
          if(state.lastFailure===signature)break;
          state.lastFailure=signature;state.repairAttempts++;
          state.check=run;
          log(state,'repair','working',diagnostics.slice(-1600),ws.head);
          await save(); // An interrupted model turn still consumes its attempt.
          const changed=await runEdit('Fix the reported failure. Keep existing API contracts and tests.',diagnostics);
          log(state,'repair',changed?'done':'failed',changed?'수정한 파일을 저장했습니다.':'적용할 수정이 없습니다.',ws.head);
          if(!changed)break;
          bytes=createDevelopmentArchive(files());run=await check(bytes);
          log(state,'regression',run.status,'수정 후 같은 검사 전체를 다시 실행했습니다.',ws.head);
          recordRun(state,run,ws.head);
        }
        state.check=run;state.verdict=verdictFor(state,run,hash(bytes));
        if(run.status==='passed' && run.archiveSha256===hash(bytes)){
          state.next=3;state.lastPassingVersion=ws.head;
          if(!state.repairAttempts)log(state,'repair','skipped','수정할 실행 오류가 없습니다.',ws.head);
        }
        break;
      }
      case 'design': {
        requireStep(state,3);
        const sources=files();
        if(body.accent!==undefined){
          if(!/^#[a-f0-9]{6}$/i.test(body.accent)||!Object.hasOwn(sources,'frontend/style.css'))throw problem('development_design','적용할 스타일 파일과 색을 확인해 주세요.');
          const current=sources['frontend/style.css'];
          if(!/--accent\s*:\s*#[\da-f]{6}/i.test(current))throw problem('development_design','스타일 파일에서 강조색을 찾을 수 없습니다.');
          sources['frontend/style.css']=current.replace(/(--accent\s*:\s*)#[\da-f]{6}/i,'$1'+body.accent);
          if(sources['frontend/style.css']!==current){
            await commit(sources,'화면 강조색 변경');
            state.next=2;state.check=null;state.verdict=null;state.repairAttempts=0;delete state.lastFailure;
            log(state,'implementation','done','화면 색을 바꿔 기능 검수를 다시 시작합니다.',ws.head);
            break;
          }
        }
        state.next=4;break;
      }
      case 'deliver': {
        requireStep(state,4);
        const bytes=archive(),digest=hash(bytes);
        const run=await check(bytes);
        const verdict=verdictFor(state,run,digest);
        state.delivery=run;state.releaseVerdict=verdict;
        log(state,'regression',run.status,'배포할 ZIP을 빈 작업공간에서 다시 실행했습니다.',ws.head);
        log(state,'delivery',verdict.complete?'passed':'blocked',digest,ws.head);
        if(verdict.complete){
          state.next=5;state.verifiedVersion=ws.head;
          state.lastRelease={version:ws.head,archiveSha256:digest,requirements:structuredClone(state.requirements)};
        }
        break;
      }
      default: throw new StudioError(400,'development_action','개발 작업의 이름을 확인해 주세요.');
    }
    if(body.mode==='guided' && ['scaffold','verify','design','deliver'].includes(body.action))state.approvals.push({action:body.action,version:ws.head,at:new Date().toISOString()});
    if(boundedText(body.requestId,64))state.lastRequest={id:body.requestId,fingerprint:hash(JSON.stringify(body))};
    await save();
    return {development:snapshot(ws,state)};
  });
}
