import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {job} from '../bridge/jobs.mjs';
import '../dist/project-files.js';

const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+po3sAAAAASUVORK5CYII=';
const reference={dataUrl,width:1,height:1,digest:createHash('sha256').update(dataUrl).digest('hex')};
const html='<!doctype html><html><head><title>책방</title></head><body><main data-office-screen="0"><h1>책방</h1></main></body></html>';
const spec={name:'책방',description:'신간 안내',audience:'독자',screens:['목록'],features:['도서 목록']};
const payload={brief:'도서 목록',target:'web',phase:'final',spec,uiMockReference:reference};
const respond=async()=>({value:{html,acceptanceTests:[{label:'선택',steps:[{action:'click',selector:'button',value:''},{action:'assertText',selector:'main',value:'책방'}]}]}});

test('final and repair jobs send one opt-in image beside text, omit it from artifacts and receipts', async()=>{
  for(const phase of ['final','repair']){
    const build=await job('build',{...payload,phase},{runModel:async args=>{
      assert.equal(args.imageInput,dataUrl);assert.ok(!JSON.stringify(args.input).includes('base64'));
      assert.match(args.instructions,/시각 참고/);return respond();
    }});
    assert.equal(build.usedUIMockReference,true);assert.ok(!JSON.stringify(build).includes(dataUrl));
  }
  const independent={...payload};delete independent.uiMockReference;
  const build=await job('build',independent,{runModel:async args=>{assert.equal(args.imageInput,undefined);return respond();}});
  assert.equal(build.usedUIMockReference,undefined);
  await assert.rejects(job('build',{...payload,phase:'prototype'},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('supervise',{...payload,handoffStage:0},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('build',{...payload,uiMockReference:{...reference,digest:'a'.repeat(64)}},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('build',payload,{runModel:async()=>({value:{...(await respond()).value,html:html.replace('</main>','<img src="'+dataUrl+'"></main>')}})}),{code:'invalid_output'});
});
test('only bounded raster uploads pass and the encrypted project backup restores the attached reference',async()=>{
  const valid=globalThis.OfficeUIMock.valid;
  assert.ok(valid(reference));
  for(const patch of [{width:2},{dataUrl:dataUrl.replace('image/png','image/jpeg')},{dataUrl:'data:image/svg+xml;base64,PHN2Zz4='},{dataUrl:dataUrl+'A'.repeat(820000)},{extra:'metadata'}])assert.equal(valid({...reference,...patch}),false);
  const project={id:'local',name:'책방',brief:'도서 목록',stage:3,mode:'auto',target:'web',uiMockReference:reference};
  const vault={key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),read:async id=>({id}),decode:async()=>project,save:async()=>{}};
  const files=globalThis.OfficeProjectFiles;
  const {blob}=await files.exportProject('local',vault);
  assert.ok(!Buffer.from(await blob.arrayBuffer()).includes(Buffer.from(reference.dataUrl)));
  assert.deepEqual((await files.importProject(blob,vault)).uiMockReference,reference);
});
