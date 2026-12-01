import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {developmentRequest} from '../bridge/development.mjs';
import {developmentVerdict} from '../bridge/supervisor.mjs';
import {proposeDevelopmentEdit} from '../bridge/development-coder.mjs';
import '../dist/project-files.js';

const pdf='PDF를 업로드하면 문서 내용을 분석하고 질문에 답변하며 답변의 근거 페이지를 표시하는 웹앱을 만들어줘.';
const ids=['pdf-upload','pdf-citation','pdf-missing','pdf-access'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const passed=bytes=>({status:'passed',archiveSha256:digest(bytes),results:[{stage:'acceptance',passed:true,evidenceIds:ids,exitCode:0,log:'independent fixture'}]});
const failure=bytes=>({status:'failed',archiveSha256:digest(bytes),results:[{stage:'functional',passed:false,exitCode:1,log:'backend/service.py: expected assertion failed'}]});
async function workspace(t,overrides={}){
  const folder=await mkdtemp(join(tmpdir(),'mo-pipeline-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const owner={installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
  const projectId=randomUUID();
  const options={runner:passed,coder:()=>{throw Error('unexpected model call');},...overrides};
  const call=(action,version,fields={})=>developmentRequest(folder,owner,{action,projectId,version,...fields},options);
  await call('plan',0,{brief:pdf,projectType:'fullstack'});
  await call('approve',0);await call('scaffold',0);
  return {call,options,projectId};
}
test('a model verdict, an unrelated archive or passing source tests cannot release a project',()=>{
  const requirements=[{id:'account',required:true,status:'IMPLEMENTED_UNVERIFIED',evidenceIds:['real-account']}];
  const run={status:'passed',archiveSha256:'source',results:[{stage:'functional',passed:true,evidenceIds:['real-account']}]};
  assert.equal(developmentVerdict(requirements,run,'source').complete,false);
  run.results[0].stage='acceptance';
  assert.equal(developmentVerdict(requirements,run,'different').complete,false);
  assert.equal(developmentVerdict(requirements,run,'source').complete,true);
  for(const status of ['INTEGRATION_REQUIRED','PROTOTYPE_ONLY','MANUAL_VERIFICATION_REQUIRED']){
    assert.equal(developmentVerdict([{...requirements[0],status}],run,'source').status,status);
  }
});
test('a design edit invalidates source checks, forces regression, and releases only the verified ZIP',async t=>{
  const {call}=await workspace(t);
  await assert.rejects(call('deliver',1),{code:'development_stage'});
  await call('verify',1);
  const changed=await call('design',1,{accent:'#193053'});
  assert.equal(changed.development.next,2);
  assert.equal(changed.development.check,null);
  assert.deepEqual(changed.development.history.at(-1).diff.map(row=>row.path),['frontend/style.css']);
  await assert.rejects(call('verify',1),{code:'workspace_conflict'});
  await call('verify',2);await call('design',2);
  const requestId=randomUUID();
  const delivered=(await call('deliver',2,{requestId})).development;
  assert.equal(delivered.next,5);
  assert.deepEqual((await call('deliver',2,{requestId})).development.events,delivered.events);
  const download=await call('archive',2);
  assert.equal(download.verified,true);
  assert.equal(digest(Buffer.from(download.base64,'base64')),delivered.delivery.archiveSha256);
});
test('same failure stops repeated repair; rollback keeps the previous files and requires a new check',async t=>{
  let calls=0;
  const {call,options}=await workspace(t,{runner:failure,coder:async({files})=>({
    files:{...files,'backend/service.py':files['backend/service.py']+'\n# local repair\n'},summary:'local repair',usage:{id:'test-'+(++calls)}
  })});
  const before=(await call('status')).development;
  const after=(await call('verify',1)).development;
  assert.equal(calls,1);assert.equal(after.next,2);assert.equal(after.verdict.status,'FAILED');
  assert.equal(after.version,2);
  assert.deepEqual(after.history.at(-1).diff.map(d=>d.path),['backend/service.py']);
  await call('verify',2);
  assert.equal(calls,1);
  const restored=(await call('rollback',2,{restoreVersion:1})).development;
  assert.equal(restored.version,3);assert.deepEqual(restored.files,before.files);
  options.runner=passed;
  assert.equal((await call('verify',3)).development.next,3);
});
test('source-level repair reruns the failed test and the complete fixed suite before delivery',async t=>{
  let runs=0;
  const {call}=await workspace(t,{
    runner:async bytes=>++runs===1?failure(bytes):passed(bytes),
    coder:async({files,diagnostics})=>{
      assert.match(diagnostics,/backend\/service.py/);
      return {files:{...files,'backend/service.py':files['backend/service.py']+'\n# fixture fix\n'},summary:'fixture change'};
    }
  });
  const repaired=(await call('verify',1)).development;
  assert.equal(repaired.lastPassingVersion,2);
  assert.equal(repaired.events.filter(e=>e.id==='regression'&&e.status==='passed').length,1);
  await call('design',2);await call('deliver',2);
  assert.equal(runs,3);
});
test('a requested but unapplied change blocks delivery; a prior release restores its original scope',async t=>{
  const {call}=await workspace(t,{coder:async({files})=>({files,summary:'이 변경은 별도 검증이 필요합니다.'})});
  await call('verify',1);await call('design',1);await call('deliver',1);
  const edited=(await call('edit',1,{instruction:'추가 요청을 적용해 주세요'})).development;
  assert.equal(edited.next,2);assert.equal(edited.lastRelease.version,1);
  assert.equal((await call('archive',1)).verified,false);
  await call('verify',1);await call('design',1);
  const blocked=(await call('deliver',1)).development;
  assert.equal(blocked.releaseVerdict.status,'MANUAL_VERIFICATION_REQUIRED');
  assert.equal(blocked.next,4);
  assert.deepEqual(await call('status',1,{known:blocked.checkpoint}),{unchanged:true});
  const rolled=(await call('rollback',1,{restoreVersion:1})).development;
  assert.equal(rolled.requirements.length,ids.length);
  await call('verify',1);await call('design',1);await call('deliver',1);
  assert.equal((await call('archive',1)).verified,true);
});
test('a portable encrypted backup restores source, resets its verification and keeps former projects readable',async t=>{
  const {call,projectId}=await workspace(t);
  await call('verify',1);await call('design',1);
  const d=(await call('deliver',1)).development;
  const original={id:projectId,name:'PDF',brief:pdf,target:'web',mode:'auto',projectType:'fullstack',stage:5,development:d};
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const vault={key,read:()=>original,decode:p=>p,save:async()=>{}};
  const {blob}=await globalThis.OfficeProjectFiles.exportProject(projectId,vault);
  const copy=await globalThis.OfficeProjectFiles.importProject(blob,vault);
  assert.notEqual(copy.id,projectId);
  assert.equal(copy.stage,0);assert.equal(copy.development.verifiedVersion,null);
  assert.deepEqual(copy.restoreDevelopment.files,JSON.parse(JSON.stringify(d.files)));
});
test('read-only model edits are limited to generated source, with no shell or installer edits',async()=>{
  const files={'backend/service.py':'def answer(): return 1','vendor/fixture.txt':'large non-source data'};
  const call=async input=>{
    assert.deepEqual(Object.keys(input.input.source),['backend/service.py']);
    assert.equal(input.review,undefined);
    return {value:{summary:'fix',edits:[{path:'backend/install.py',content:'pass'}]}};
  };
  await assert.rejects(proposeDevelopmentEdit({files,call}),{code:'development_patch'});
});
