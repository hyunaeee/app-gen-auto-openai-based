import assert from 'node:assert/strict';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';

const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>도장</title></head><body><main><h1>단골도장</h1><button id="add">도장 찍기</button><p id="count">0개</p></main><script>let n=0;document.querySelector("#add").onclick=()=>{document.querySelector("#count").textContent=++n+"개"}</script></body></html>';
const steps=[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#count',value:'1개'}];
const names=['도장 찍기','쿠폰 받기'];
const spec={name:'단골도장',audience:'손님',description:'도장을 모읍니다.',features:names,screens:['도장'],dataSources:[],
  featureDetails:names.map(name=>({name,screen:'도장',actor:'손님',action:name,precondition:'화면을 열었다.',outcome:'결과가 표시된다.',acceptance:['결과 확인'],sourceIds:[]}))};

test('a build for a planned app is told to prove every feature, and each scenario keeps only a planned feature name',async()=>{
  const reply=[{feature:'도장 찍기',label:'도장 한 개',steps},{feature:' 쿠폰 받기 ',label:'쿠폰',steps},{feature:'없는 기능',label:'기타',steps}];
  const result=await job('build',{brief:'도장 적립 앱',spec,phase:'prototype',selfCheckVersion:1},{async runModel(args){
    assert.match(args.instructions,/spec\.featureDetails의 기능마다 시나리오를 하나 이상/);
    assert.match(args.instructions,/조작을 하기 전에는 참이 아니어야/);
    assert.match(args.instructions,/눌러도 아무 변화가 없는 버튼/);
    assert.ok(args.schema.properties.acceptanceTests.items.required.includes('feature'));
    return {value:{html,acceptanceTests:reply}};
  }});
  assert.deepEqual(result.acceptanceTests.map(row=>row.feature),['도장 찍기','쿠폰 받기','']);
  assert.deepEqual(result.acceptanceTests[0].steps,steps);
});

test('an app without a feature plan keeps the short brief, and too many or too long scenarios are refused',async()=>{
  const build=(acceptanceTests,data={})=>job('build',{brief:'도장 적립 앱',phase:'prototype',...data},{async runModel(args){
    if(!data.spec)assert.match(args.instructions,/실행 시나리오 1개 또는 2개/);
    return {value:{html,acceptanceTests}};
  }});
  const one={feature:'도장 찍기',label:'도장',steps};
  assert.deepEqual((await build([one],{selfCheckVersion:1})).acceptanceTests,[{feature:'',label:'도장',steps}]);
  await assert.rejects(build(Array(3).fill(one),{selfCheckVersion:1}),{code:'invalid_output'});
  const strict={spec,selfCheckVersion:1};
  assert.equal((await build(Array(8).fill(one),strict)).acceptanceTests.length,8);
  await assert.rejects(build(Array(9).fill(one),strict),{code:'invalid_output'});
  await assert.rejects(build([{...one,steps:[...Array(8).fill(steps[0]),steps[1]]}],strict),{code:'invalid_output'});
});

test('a studio from before the strict self-check gets the short form it can read',async()=>{
  const one={feature:'도장 찍기',label:'도장',steps};
  const result=await job('build',{brief:'도장 적립 앱',spec,phase:'prototype'},{async runModel(args){
    assert.match(args.instructions,/실행 시나리오 1개 또는 2개/);assert.doesNotMatch(args.instructions,/기능마다 시나리오를 하나 이상/);
    return {value:{html,acceptanceTests:[one]}};
  }});
  assert.deepEqual(result.acceptanceTests,[{label:'도장',steps}]);
  await assert.rejects(job('build',{brief:'도장 적립 앱',spec,phase:'prototype'},{runModel:async()=>({value:{html,acceptanceTests:Array(3).fill(one)}})}),{code:'invalid_output'});
});
