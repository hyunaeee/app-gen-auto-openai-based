import assert from 'node:assert/strict';
import test from 'node:test';
import '../dist/workflow-history.js';

const H=globalThis.OfficeWorkflowHistory;
test('a durable in-flight call keeps its ID on resume and a later attempt keeps its previous outcome',()=>{
  const input={stage:3,key:'build-fingerprint',kind:'agent',title:'구현',detail:'화면 만들기'};
  const p={log:[{stage:0,title:'기획 접수',at:1}]};
  const original=H.start(p,input);
  const restored=JSON.parse(JSON.stringify(p));
  const resumed=H.start(restored,input);
  assert.equal(resumed.id,original.id);
  H.finish(resumed,'waiting','연결 대기');resumed.resumePending=true;
  assert.equal(H.start(restored,input),resumed);
  assert.equal(resumed.state,'working');
  H.finish(resumed,'done','결과 확인',undefined,['material-guidelines','bad <html>','material-guidelines']);
  assert.deepEqual(resumed.appliedSkills,['material-guidelines']);
  const next=H.start(restored,input);
  assert.notEqual(next.id,resumed.id);
  assert.deepEqual(H.events(restored).map(row=>row.state),['done','done','working']);
  assert.equal(H.events(restored)[0].title,'기획 접수');
});

test('a stage snapshot describes observed assets and remains unchanged by later edits',()=>{
  const p={planned:true,generatedSpec:{name:'동네책방',description:'책방 검색',screens:['서점','도서']},
    generatedHtml:'<html>app</html>',browserReview:{checks:[{label:'화면 컴포넌트 실행',ok:true,detail:'검수 중 화면에 표시된 유형 · 장소 카드'}]}};
  const kit={catalog:()=>[{label:'장소 카드'},{label:'콘텐츠 카드'}]};
  const preview=H.artifact(p,3,{name:'활자',colors:['#ffffff','#333333']},kit);
  assert.deepEqual(preview.components,['장소 카드']);
  p.generatedSpec.screens.push('책장');
  assert.deepEqual(preview.screens,['서점','도서']);
  assert.equal(H.artifact(p,4),undefined);
  assert.equal(H.artifact(p,1),undefined);
  assert.equal(H.artifact(p,0).summary,'책방 검색');
});
