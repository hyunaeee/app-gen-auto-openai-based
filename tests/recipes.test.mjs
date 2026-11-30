import assert from 'node:assert/strict';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';
import {recipe,recipeIds} from '../bridge/recipes.mjs';

const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>가게</title></head><body><main><h1>가게</h1><button id="add">보기</button><p id="count">0</p></main><script>document.querySelector("#add").onclick=()=>{document.querySelector("#count").textContent="1"}</script></body></html>';
const tests=[{feature:'',label:'보기',steps:[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#count',value:'1'}]}];

test('a recipe follows what the request is about and the kind of screen it is for',()=>{
  assert.equal(recipe({brief:'동네 치과 진료 안내 사이트',target:'web'}).id,'web-clinic');
  assert.equal(recipe({brief:'우리 가게 소개',target:'web',answers:{q1:'커피와 디저트 메뉴를 보여 주고 싶어요'}}).id,'web-food');
  assert.equal(recipe({brief:'무언가를 알리는 페이지',target:'web'}).id,'web-general');
  assert.equal(recipe({brief:'카페 도장 적립 앱',target:'ios'}).id,'app-shop');
  assert.equal(recipe({brief:'물 마신 양 기록',target:'android'}).id,'app-record');
  assert.equal(recipe({brief:'메모',target:'ios'}).id,'app-general');
  assert.equal(recipe({brief:'x',target:'web',spec:{name:'여름 축제',features:['공연 일정']}}).id,'web-event');
  const row=recipe({brief:'포트폴리오',target:'web'});
  assert.equal(row.kind,'web');assert.ok(row.sections.length>=3);assert.match(row.motion,/prefers-reduced-motion/);
  assert.equal(new Set(recipeIds()).size,recipeIds().length);
});

test('the final build receives the recipe and is told not to invent content for it; the prototype does not',async()=>{
  let seen;
  const build=data=>job('build',{brief:'동네 치과 진료 안내 사이트',target:'web',...data},{async runModel(args){seen=args;return {value:{html,acceptanceTests:tests}};}});
  await build({phase:'final'});
  const sent=seen.input;
  assert.equal(sent.screenRecipe.id,'web-clinic');
  assert.match(seen.instructions,/screenRecipe는 이 종류의 웹사이트가/);
  assert.match(seen.instructions,/지어내지 마세요/);
  assert.match(seen.instructions,/구간마다 화면 폭을 넓게/);
  assert.match(sent.artDirection.hierarchy,/screenRecipe/);
  await build({phase:'prototype'});
  assert.equal(seen.input.screenRecipe,undefined);
  assert.doesNotMatch(seen.instructions,/screenRecipe/);
  await job('build',{brief:'카페 도장 적립 앱',target:'ios',phase:'final'},{async runModel(args){seen=args;return {value:{html,acceptanceTests:tests}};}});
  assert.equal(seen.input.screenRecipe.id,'app-shop');
  assert.doesNotMatch(seen.instructions,/구간마다 화면 폭을 넓게/);
});
