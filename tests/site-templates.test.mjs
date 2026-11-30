import assert from 'node:assert/strict';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';
import {pickTemplate,loadTemplate,referenceSource,creditTemplate,creditedTemplate,templateCount} from '../bridge/site-templates.mjs';

const page='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>볕</title></head><body><main><h1>볕</h1><button id="add">보기</button><p id="count">0</p></main><script>document.querySelector("#add").onclick=()=>{document.querySelector("#count").textContent="1"}</script></body></html>';
const tests=[{feature:'',label:'보기',steps:[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#count',value:'1'}]}];
const template='<!doctype html>\n<!-- Free template -->\n<html lang="en"><head><meta property="og:image" content="https://x.example/p.png"><link rel="stylesheet" href="https://fonts.example/a.css"><style>@font-face{font-family:A;src:url(https://fonts.example/a.woff2)}.hero{background:url("https://images.example/h.jpg")}.beans{animation-timeline:view()}</style></head><body><section class="hero"><img src="https://images.example/1.jpg" srcset="https://images.example/1.jpg 2x" alt="Beans"><a href="https://maker.example/">Design</a></section><script src="https://cdn.example/lib.js"></script><script>document.documentElement.dataset.live="";</script></body></html>';

test('a web request finds the template for its kind of business; an app or an unrelated request finds none',()=>{
  assert.ok(templateCount()>=100);
  assert.equal(pickTemplate({brief:'연남동 로스터리 카페 소개',target:'web'}).id,'coffee-roaster');
  assert.equal(pickTemplate({brief:'필라테스 스튜디오 수업 안내',target:'web'}).id,'pilates-studio');
  assert.equal(pickTemplate({brief:'우리 가게',target:'web',spec:{name:'달빛 꽃집',features:[]}}).id,'florist');
  assert.equal(pickTemplate({brief:'로스터리 카페 도장 앱',target:'ios'}),null);
  assert.equal(pickTemplate({brief:'메모 페이지',target:'web'}),null);
  const picked=pickTemplate({brief:'동네 빵집',target:'web'});
  assert.match(picked.sha,/^[0-9a-f]{40}$/);assert.equal(picked.license,'MIT');assert.equal(picked.source,'https://github.com/8bsite/bakery-website-template');
});

test('the reference keeps layout and motion and drops photos, fonts and every outside address',async()=>{
  const reference=referenceSource(template);
  assert.doesNotMatch(reference,/https?:\/\//);
  assert.doesNotMatch(reference,/@font-face|og:image|srcset|Free template|<link/);
  assert.match(reference,/animation-timeline:view\(\)/);assert.match(reference,/dataset\.live/);assert.match(reference,/alt="Beans"/);
  const picked=pickTemplate({brief:'동네 빵집',target:'web'});
  let asked;
  const loaded=await loadTemplate(picked,{fetcher:async url=>{asked=url;return {ok:true,text:async()=>template};}});
  assert.equal(asked,'https://raw.githubusercontent.com/8bsite/bakery-website-template/'+picked.sha+'/index.html');
  assert.equal(loaded,reference);
  assert.equal(await loadTemplate({...picked,sha:'a'.repeat(40)},{fetcher:async()=>({ok:false})}),null);
  assert.equal(await loadTemplate({...picked,sha:'b'.repeat(40)},{fetcher:async()=>{throw new Error('offline');}}),null);
  assert.equal(await loadTemplate({...picked,sha:'main'},{fetcher:async()=>({ok:true,text:async()=>template})}),null);
  // Without a fetcher of its own, a test run stays off the network.
  assert.equal(await loadTemplate({...picked,sha:'c'.repeat(40)}),null);
});

test('the licence notice is written once, read back, and removed when no template was used',()=>{
  const credited=creditTemplate(creditTemplate(page,'bakery'),'bakery');
  assert.equal(credited.match(/id="mo-site-template"/g).length,1);
  assert.equal(creditedTemplate(credited),'bakery');
  const notice=JSON.parse(/<script type="application\/json" id="mo-site-template">([\s\S]*?)<\/script>/.exec(credited)[1]);
  assert.equal(notice.license,'MIT');assert.match(notice.copyright,/8B/);assert.match(notice.permission,/Permission is hereby granted/);assert.match(notice.source,/bakery-website-template$/);
  assert.equal(creditTemplate(credited,null),page);
  assert.equal(creditedTemplate(page),null);
  assert.equal(creditedTemplate(page.replace('</head>','<script type="application/json" id="mo-site-template">{"id":"nope"}</script></head>')),null);
});

test('the final site build starts from the template and carries its notice; a repair keeps the notice without the template',async()=>{
  let seen,fetched=0;
  const options={async runModel(args){seen=args;return {value:{html:page,acceptanceTests:tests}};},async loadTemplate(picked){fetched++;assert.equal(picked.id,'coffee-roaster');return referenceSource(template);}};
  const base={brief:'연남동 로스터리 카페 소개 사이트',target:'web'};
  const final=await job('build',{...base,phase:'final'},options);
  assert.equal(seen.input.siteTemplate.name,'coffee-roaster-website-template');
  assert.match(seen.instructions,/siteTemplate\.html은 같은 업종을 위해 공개된 MIT 라이선스/);
  assert.match(seen.instructions,/하나도 옮기지 말고/);
  assert.equal(final.siteTemplate,'coffee-roaster');
  assert.equal(creditedTemplate(final.html),'coffee-roaster');
  const repaired=await job('build',{...base,phase:'repair',html:final.html,checks:[{label:'버튼',ok:false,detail:'반응 없음'}]},options);
  assert.equal(fetched,1);
  assert.equal(seen.input.siteTemplate,undefined);
  assert.equal(creditedTemplate(repaired.html),'coffee-roaster');
  const offline=await job('build',{...base,phase:'final'},{...options,loadTemplate:async()=>null});
  assert.equal(seen.input.siteTemplate,undefined);assert.equal(creditedTemplate(offline.html),null);assert.equal(offline.siteTemplate,undefined);
  await job('build',{...base,phase:'prototype'},options);
  assert.equal(fetched,1);
});

test('a studio that asks for it gets a one-page site: sections instead of screens, no first-screen candidate, no app components',async()=>{
  const {isSitePage}=await import('../bridge/site-templates.mjs');
  assert.equal(isSitePage({brief:'연남동 로스터리 카페를 소개하는 웹사이트',target:'web'}),true);
  assert.equal(isSitePage({brief:'동네 빵집',target:'web'}),true);
  assert.equal(isSitePage({brief:'카페 매출 관리자 대시보드 사이트',target:'web'}),false);
  assert.equal(isSitePage({brief:'할 일 정리',target:'web'}),false);
  assert.equal(isSitePage({brief:'카페 소개 앱',target:'ios'}),false);
  let seen;
  const options={async runModel(args){seen=args;return {value:{html:page,acceptanceTests:tests}};},loadTemplate:async()=>null};
  const base={brief:'연남동 로스터리 카페를 소개하는 웹사이트',target:'web',design:{id:0,layout:'editorial',colors:['#111111','#ffffff','#aa3311'],colorMode:'custom'}};
  const site=await job('build',{...base,phase:'final',sitePageVersion:1},options);
  assert.equal(site.sitePage,true);assert.equal(site.composition,undefined);
  assert.equal(seen.input.sitePage,true);assert.equal(seen.input.composition,undefined);assert.equal(seen.input.componentCatalog,undefined);
  assert.match(seen.instructions,/한 장으로 이어지는 소개 웹사이트/);
  assert.match(seen.instructions,/브랜드 웹사이트처럼/);
  assert.doesNotMatch(seen.instructions,/data-mo-component="auto"를 붙이세요/);
  assert.doesNotMatch(seen.instructions,/data-mo-region="lead"/);
  const proto=await job('build',{...base,phase:'prototype',sitePageVersion:1},options);
  assert.equal(proto.sitePage,true);assert.match(seen.instructions,/탭 구성은 만들지 마세요/);
  // An earlier studio expects the candidate contract, so it keeps the screen form.
  const old=await job('build',{...base,phase:'final'},options);
  assert.equal(old.sitePage,undefined);assert.equal(old.composition.version,1);
  assert.match(seen.instructions,/data-mo-component="auto"/);
  const tool=await job('build',{...base,brief:'카페 매출 관리자 대시보드',phase:'final',sitePageVersion:1},options);
  assert.equal(tool.sitePage,undefined);assert.equal(tool.composition.version,1);
});
