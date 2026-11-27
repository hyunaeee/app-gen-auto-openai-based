import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import '../dist/ui-mock-reference.js';
import '../dist/visual-assets.js';

const slots=[{id:'book-cover',screen:'신간',kind:'illustration',aspect:'portrait',subject:'산수화 표지',alt:'표지 "바람" <&>'}];
const picture=await readFile(new URL('../dist/assets/mo-shelf-chat.png',import.meta.url));
const file={assetId:slots[0].id,alt:slots[0].alt,stage:'visual-asset',provider:'higgsfield',workspaceType:'private',model:'nano_banana_pro',dataUrl:'data:image/png;base64,'+picture.toString('base64')};
const files={[slots[0].id]:file};
const source='<!doctype html><html><head><title>책방</title><meta name="viewport" content="width=device-width"></head><body><section data-office-screen="0"><h1>신간</h1><img data-mo-asset="book-cover" class="cover" alt="임시" onerror="foo()" srcset="bad"></section><section data-office-screen="1"><h2>책장</h2><img data-mo-asset="book-cover"></section></body></html>';
const art=globalThis.OfficeVisualAssets;

test('only named slots are hydrated, across repeated uses and offline packages',async()=>{
  const html=art.decorate(source,slots,files);
  assert.equal(html.split(file.dataUrl).length,3);assert.equal(art.decorate(html,slots,files),html);
  assert.match(html,/alt="표지 &quot;바람&quot; &lt;&amp;&gt;"/);assert.doesNotMatch(html,/srcset=|onerror=/);
  assert.deepEqual(art.audit(source,slots,files,['신간','책장']),{missingFiles:[],missingSlots:[],wrongScreen:[],unplanned:[]});
  const ctx=vm.createContext({OfficeVisualAssets:art,TextEncoder,crypto});ctx.window=ctx;
  vm.runInContext(await readFile(new URL('../dist/engine.js',import.meta.url),'utf8'),ctx);
  const engine=ctx.OfficeEngine,p=engine.createProject('신간','auto');
  Object.assign(p,{stage:4,generatedHtml:source,visualAssetsVersion:1,generatedSpec:{screens:['신간','책장'],visualAssets:slots},visualAssetFiles:files,designKit:null});
  assert.equal(engine.spec(p).visualAssets[0].id,'book-cover');
  assert.match(engine.renderArtifact(p),/data:image\/png;base64,/);
  assert.equal(engine.packageFiles(p)['public/index.html'].split(file.dataUrl).length,3);
  p.target='ios';assert.equal(engine.packageFiles(p)['www/index.html'].split(file.dataUrl).length,3);
  p.visualAssetFiles={};assert.throws(()=>engine.packageFiles(p),/화면별 이미지 연결/);
});

test('audit ignores inert lookalikes and rejects missing, swapped or unplanned artwork',()=>{
  const other=source.replaceAll('data-office-screen="0"','data-office-screen="1"');
  assert.deepEqual(art.audit(other,slots,files,['신간','책장']).wrongScreen,['book-cover']);
  const pretend=['<script>let sample=\'<img data-mo-asset="book-cover">\'</script>','<!-- <img data-mo-asset="book-cover"> -->','<template><img data-mo-asset="book-cover"></template>'].join('');
  assert.equal(art.decorate(pretend,slots,files),pretend);
  assert.deepEqual(art.audit(pretend+'<img src="stock.jpg">',slots,{}),{missingFiles:['book-cover'],missingSlots:['book-cover'],wrongScreen:[],unplanned:['<img>']});
  assert.equal(art.validFile({...file,workspaceType:'shared'},slots[0].id),false);
  assert.equal(art.validFile({...file,assetId:'another'},slots[0].id),false);
  assert.equal(art.validFile({...file,dataUrl:'data:image/png;base64,PHN2Zz4='},slots[0].id),false);
  const oversized=Array.from({length:49},(_,i)=>({...slots[0],id:'cover-'+i}));
  assert.equal(art.validSlots(oversized.slice(0,48),['신간']),true);assert.equal(art.validSlots(oversized,['신간']),false);
});
