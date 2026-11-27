import assert from 'node:assert/strict';
import test from 'node:test';
import '../dist/project-files.js';

const format=globalThis.OfficeProjectFiles;
const original={id:'test-project',revision:17,name:'테스트 앱',brief:'가계부',target:'ios',mode:'auto',stage:3,paused:false,
  generatedSpec:{name:'테스트 앱',features:['비용 기록'],screens:['목록'],
    featureDetails:[{name:'비용 기록',actor:'회원',screen:'목록',action:'금액 입력',precondition:'양식이 열림',outcome:'목록에 표시',acceptance:['같은 금액이 보임'],sourceIds:['entry']}],
    dataSources:[{id:'entry',name:'입력한 지출',method:'manual',status:'user-input',fields:['금액'],policy:'본인 입력',refresh:'입력 시',dedup:'기록 번호',validation:'양수',fallback:'재입력',url:''}]},
  generatedHtml:'<main>기록</main>',
  modelUsage:[{id:'job',outputTokens:320}],stageRequests:[{id:'edit',stage:3,text:'글꼴 변경',state:'pending'}],
  specialistRuns:[{id:'consult',roleId:'designer',status:'done',deliverable:'카드 구성'},{id:'queued',status:'pending'}],
  workflowHistory:[{id:'open',key:'step',stage:3,at:300,state:'working',title:'구현',kind:'agent'},{id:'done',key:'step',stage:2,at:200,state:'done',title:'검수',kind:'stage',artifact:{type:'checks',summary:'4 / 4'}}],
  installationKey:'secret-installation-value',recommendations:{topicKeyColor:'#aaaaaa',refresh_token:'owner-token'}};
async function vault(key){
  const saved=new Map();saved.set(original.id,structuredClone(original));
  return {key:key||await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),
    read:async id=>saved.has(id)?{id}:null,decode:async row=>structuredClone(saved.get(row.id)),saved,
    save:async p=>{assert.ok(!saved.has(p.id));saved.set(p.id,structuredClone(p));}};
}

test('encrypted files round-trip on the same key as independent paused projects; credentials stay outside the file',async()=>{
  const storage=await vault();
  const {filename,blob}=await format.exportProject(original.id,storage);
  assert.ok(filename.endsWith('.mo-project'));
  const bytes=new Uint8Array(await blob.arrayBuffer());
  assert.ok(!new TextDecoder().decode(bytes).includes('비용 기록'));
  const iv=bytes.subarray(12,24),aad=bytes.subarray(0,12);
  const plain=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},storage.key,bytes.subarray(24)));
  assert.ok(!plain.includes('secret-installation-value')&&!plain.includes('owner-token'));
  const first=await format.importProject(blob,storage),second=await format.importProject(blob,storage);
  assert.notEqual(first.id,original.id);assert.notEqual(first.id,second.id);assert.equal(storage.saved.size,3);
  assert.equal(first.generatedHtml,original.generatedHtml);assert.deepEqual(first.generatedSpec,original.generatedSpec);
  assert.equal(first.paused,true);assert.equal(first.stageRequests[0].state,'failed');
  assert.equal(first.modelUsage[0].outputTokens,320);assert.equal(first.installationKey,undefined);
  assert.equal(first.specialistRuns[0].deliverable,'카드 구성');assert.equal(first.specialistRuns[1].status,'failed');
  assert.equal(first.workflowHistory[0].state,'waiting');assert.equal(first.workflowHistory[1].artifact.summary,'4 / 4');
  assert.deepEqual(storage.saved.get(original.id),original);
});

test('wrong workspace, tampering, unsupported files and oversized inputs cannot write a project',async()=>{
  const source=await vault(),other=await vault();
  const {blob}=await format.exportProject(original.id,source);
  await assert.rejects(format.importProject(blob,other));
  const damaged=new Uint8Array(await blob.arrayBuffer());damaged[damaged.length-1]^=16;
  await assert.rejects(format.importProject(new Blob([damaged]),source));
  await assert.rejects(format.importProject(new Blob([new Uint8Array(200)]),source));
  await assert.rejects(format.importProject({size:format.maxFileBytes+1,arrayBuffer(){throw Error('should not read');}},source),/8 MiB/);
  assert.equal(source.saved.size,1);assert.equal(other.saved.size,1);
});

test('decrypted malformed project shape is rejected before saving',async()=>{
  const storage=await vault(),encoder=new TextEncoder();
  const header=encoder.encode('MO-PROJECT\0\x01'),iv=crypto.getRandomValues(new Uint8Array(12));
  const malformed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},storage.key,encoder.encode(JSON.stringify({...original,stageRequests:{}})));
  await assert.rejects(format.importProject(new Blob([header,iv,malformed]),storage));
  assert.equal(storage.saved.size,1);
});
