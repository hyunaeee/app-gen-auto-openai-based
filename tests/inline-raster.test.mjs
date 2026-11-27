import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';

const source=await readFile(new URL('../dist/samples/design-methods/app-f.txt',import.meta.url),'utf8');
const request=globalThis.OfficeVisualAssets.modelRequest;
const original={brief:'동네책방',target:'ios',phase:'repair',html:source};
const art=html=>JSON.parse(html.match(/<script id="bookshop-art" type="application\/json">([^<]+)<\/script>/)[1]);
const token=/mo-raster:[a-f0-9]{64}/g;
const scenario={label:'책장',steps:[{action:'click',selector:'button',value:''},{action:'assertText',selector:'main',value:'책장'}]};

test('the bookshop model request round-trips every byte without modifying its project or the request',async()=>{
  assert.ok(Buffer.byteLength(JSON.stringify(original))>750000);
  let compact;
  const echo=async(kind,input,scope,retry,id)=>{
    assert.equal(kind,'build');assert.equal(scope,'local');assert.equal(retry,false);assert.equal(id,'op');
    assert.ok(Buffer.byteLength(JSON.stringify(input))<750000);assert.ok(input.html.length<400000);
    assert.doesNotMatch(input.html,/data:image\/webp;base64,/i);
    assert.equal(new Set(input.html.match(token)).size,Object.keys(art(source)).length);
    if(compact)assert.equal(compact,input.html);compact=input.html;
    return {html:input.html};
  };
  for(let i=0;i<2;i++)assert.equal((await request(echo,'build',original,'local',false,'op')).html,source);
  assert.equal(original.html,source);
  for(const kind of ['plan','review','supervise','specialist']){
    const result=await request(async(k,input)=>{assert.equal(k,kind);assert.equal(input.html,compact);return {ok:true};},kind,original);
    assert.deepEqual(result,{ok:true});
  }
});

test('the real bridge accepts the compact repair, and the browser receives the existing images after the mocked model edit',async()=>{
  await assert.rejects(job('build',original,{runModel(){assert.fail('the original exceeds the existing launcher input limit');}}),{code:'invalid_input'});
  const result=await request((kind,input)=>job(kind,input,{runModel:async({input:prompt,instructions})=>{
    assert.match(instructions,/mo-raster:/);
    const html=prompt.html.replace('</head>','<meta name="updated" content="yes"></head>');
    return {value:{html,acceptanceTests:[scenario]}};
  }}),'build',original);
  assert.match(result.html,/name="updated"/);assert.doesNotMatch(result.html,/mo-raster:/);
  assert.deepEqual(art(result.html),art(source));
});

test('the real release review reads the full compact source without changing the local artifact',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:503}));
  const result=await request((kind,input)=>job(kind,input,{runModel:async({input:review,review:isReview})=>{
    assert.ok(isReview);assert.ok(review.html.includes('bookshop-art'));
    assert.equal(new Set(review.html.match(token)).size,Object.keys(art(source)).length);
    return {value:{summary:'동네책방 소스 확인',sources:[],outstanding:[],blockers:[]},opened:new Set(),searches:[]};
  }}),'review',original);
  assert.equal(result.summary,'동네책방 소스 확인');assert.equal(result.verified,false);
  assert.equal(original.html,source);
});

test('missing and unknown references reject an update without writing to the original document',async()=>{
  for(const edit of [html=>html.replace(token,''),html=>html.replace(token,'mo-raster:unknown')]){
    await assert.rejects(request(async(_kind,input)=>({html:edit(input.html)}),'build',original),{code:'embedded_artwork_missing'});
  }
  assert.equal(original.html,source);
  const small={html:'<p>Regular text</p>'};
  await request(async(_kind,input)=>{assert.equal(input,small);return {ok:true};},'review',small);
});
