import test from 'node:test';
import assert from 'node:assert/strict';
import {planDevelopmentScope} from '../bridge/development-planner.mjs';
import {createDevelopmentScaffold} from '../bridge/development-adapters.mjs';
import {stageModels} from '../bridge/codex.mjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {developmentRequest} from '../bridge/development.mjs';
import '../dist/project-files.js';

const brief='팀원이 일정을 추가하고 외부 달력에 복사하는 웹앱';
const feature={name:'일정 복사',sourceQuote:'외부 달력에 복사',actor:'팀원',action:'달력에 복사 버튼을 누른다.',outcome:'같은 일정이 달력에 나타난다.',
  integration:'external',acceptance:['10월 1일 일정 한 건이 같은 날짜에 나타난다.'],files:['backend/calendar.py'],
  apis:['POST /api/calendar'],models:['CalendarEvent'],tests:[{path:'tests/test_calendar.py',input:'10월 1일 공개 세미나',expected:'같은 일정 1건'}]};
const technical={api:['POST /api/calendar'],models:['CalendarEvent'],files:['backend/calendar.py'],dependencies:[],environment:['CALENDAR_TOKEN'],
  authorization:'연동할 달력 소유자의 승인이 필요하다.',dataFlow:['요청 → 달력 API'],deployment:'로컬 검수 후 배포 환경을 정한다.',
  nonFunctionalRequirements:['날짜와 시간대 보존'],tasks:['복사 API 구현'],assumptions:[],openQuestions:['달력 제공처를 확인한다.']};
const stub=(change={})=>async()=>({value:{features:[{...feature,...change}],technical},usage:{tokens:42}});
const args={projectType:'fullstack',brief,scaffold:{adapterId:'python-web',architecture:{}}};

test('planning uses the existing read-only stage and cannot turn a proposed test into evidence', async()=>{
  let callOptions;
  const output=await planDevelopmentScope({...args,call:async options=>{callOptions=options;return stub()();}});
  assert.equal(callOptions.route,stageModels.plan);
  assert.equal(callOptions.input.brief,brief);
  assert.equal(callOptions.review,undefined);
  assert.equal(output.usage.tokens,42);
  const project=await createDevelopmentScaffold({...args,spec:output.spec,technical:output.technical});
  assert.deepEqual(project.architecture.proposedArchitecture,technical);
  const planned=project.requirements.find(row=>row.name==='일정 복사');
  assert.equal(planned.status,'INTEGRATION_REQUIRED');
  assert.deepEqual(planned.evidenceIds,[]);
  assert.deepEqual(planned.proposedTests,feature.tests);
  assert.equal(Object.hasOwn(project.files,'backend/calendar.py'),false);
});

test('planning rejects invented feature quotes, non-project paths, missing or unsafe tests', async()=>{
  for(const change of [{sourceQuote:'광고 결제'}, {files:['../secret.py']},
    {tests:[]}, {tests:[{path:'backend/approval.py',input:'x',expected:'ok'}]}, {integration:'verified'}]) {
    await assert.rejects(planDevelopmentScope({...args,call:stub(change)}),{code:'development_plan'});
  }
});

test('encrypted custom sources reopen with the same approved proposal and fresh verification, without a model', async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mo-scope-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const owner={installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
  const never=()=>{throw Error('unexpected live model or runner');};
  const options={planner:never,coder:never,runner:never};
  const call=(id,action,extra={})=>developmentRequest(folder,owner,{projectId:id,action,version:0,...extra},options);
  const proposal=await planDevelopmentScope({...args,call:stub()});
  const {spec,technical:policy}=proposal;
  const id=randomUUID();
  const {development:plan}=await call(id,'plan',{projectType:args.projectType,brief,restoreProposal:{spec,technical:policy}});
  const source={'backend/calendar.py':'def schedule(): return 1\n',
    'docs/architecture.json':JSON.stringify(plan.architecture)};
  const {development}=await call(id,'restore',{files:source});
  const p={id,brief,projectType:args.projectType,mode:'guided',target:'web',stage:5,
    recommendations:{authorization:'Bearer private-test-value'},
    development:{...development,next:5,verifiedVersion:1,check:{status:'passed'},verdict:{complete:true}}};
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const vault={key,read:()=>p,decode:value=>value,save:async()=>{}};
  const format=globalThis.OfficeProjectFiles;
  const {blob}=await format.exportProject(id,vault);
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const plain=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(12,24),additionalData:bytes.subarray(0,12)},key,bytes.subarray(24)));
  assert.ok(!plain.includes('private-test-value'));
  const copy=await format.importProject(blob,vault);
  assert.deepEqual(copy.restoreDevelopment.proposal,{spec,technical:policy});
  assert.equal(copy.development.verdict,null);
  const recovery={brief,projectType:args.projectType,restoreProposal:{...copy.restoreDevelopment.proposal,verifiedVersion:1,verdict:{complete:true}}};
  const {development:replanned}=await call(copy.id,'plan',recovery);
  assert.deepEqual(replanned.requirements,plan.requirements);
  assert.deepEqual(replanned.architecture,plan.architecture);
  assert.deepEqual(replanned.modelUsage,[]);
  // A dropped connection between restoring plan and files may replay the same plan.
  assert.deepEqual((await call(copy.id,'plan',recovery)).development.proposal,replanned.proposal);
  const {development:restored}=await call(copy.id,'restore',{files:copy.restoreDevelopment.files});
  assert.equal(restored.next,2);
  assert.equal(restored.verifiedVersion,null);
  assert.ok(!restored.verdict&&!restored.check);
  assert.equal(restored.requirements.find(r=>r.name===feature.name).status,'INTEGRATION_REQUIRED');
  assert.deepEqual({...restored.files},source);
  await assert.rejects(call(copy.id,'plan',recovery),{code:'workspace_conflict'});
  const tampered=structuredClone(recovery);
  tampered.restoreProposal.spec.featureDetails[0].sourceQuote='근거 없는 기능';
  await assert.rejects(call(randomUUID(),'plan',tampered),{code:'development_plan'});
  p.development.proposal.technical.authorization='Bearer opaque-test-token';
  await assert.rejects(format.exportProject(id,vault));
});
