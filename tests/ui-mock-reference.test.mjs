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
const observed={observations:['사진 아래에 서점 이름이 있다.'],estimates:{insetLeftPx:16,insetRightPx:16,photoAspect:1.5,titlePx:28,buttonHeightPx:48,sectionGapPx:null},palette:['#123456'],uncertainties:['정확한 글꼴은 알 수 없다.']};

test('image first reads the real reference separately and binds its estimates to the exact asset used to build',async()=>{
  const input={brief:'서점 찾기',target:'ios',roleId:'bora',specialistStage:3,purpose:'첫 화면에서 디자인 규칙 읽기',inspectUIMock:true,uiMockReference:reference};
  const analysis=await job('specialist',input,{runModel:async args=>{
    assert.equal(args.imageInput,dataUrl);assert.equal(args.input.referenceWidth,390);
    assert.ok(!JSON.stringify(args.input).includes('base64'));assert.ok(args.schema.properties.estimates);
    return {value:observed};
  }});
  assert.deepEqual(analysis.uiMockRules,{digest:reference.digest,referenceWidth:390,...observed});
  const made=await job('build',{...payload,design:{id:0,layout:'grid'},uiMockRules:analysis.uiMockRules},{runModel:async args=>{
    assert.deepEqual(args.input.uiMockRules.estimates,observed.estimates);
    assert.equal(args.imageInput,dataUrl);assert.match(args.instructions,/이미지에서 읽은 수치/);return respond();
  }});
  assert.equal(made.composition,undefined);assert.equal(made.uiMockRulesDigest,reference.digest);
  assert.ok(!made.html.includes('data-mo-composition-contract'));
  await assert.rejects(job('specialist',{...input,roleId:'moa'},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('specialist',input,{runModel:async()=>({value:{...observed,estimates:{...observed.estimates,buttonHeightPx:900}}})}),{code:'invalid_output'});
  await assert.rejects(job('build',{...payload,uiMockRules:{...analysis.uiMockRules,digest:'2'.repeat(64)}},{runModel:respond}),{code:'invalid_input'});
});

test('final and repair jobs send one opt-in image beside text, omit it from artifacts and receipts', async()=>{
  for(const phase of ['final','repair']){
    const build=await job('build',{...payload,phase},{runModel:async args=>{
      assert.equal(args.imageInput,dataUrl);assert.ok(!JSON.stringify(args.input).includes('base64'));
      assert.match(args.instructions,/시각 참고/);assert.match(args.instructions,/data-mo-keyline="content"/);return respond();
    }});
    assert.equal(build.usedUIMockReference,true);assert.ok(!JSON.stringify(build).includes(dataUrl));assert.match(build.html,/name="mo-ui-reference"/);
  }
  const independent={...payload};delete independent.uiMockReference;
  const build=await job('build',independent,{runModel:async args=>{assert.equal(args.imageInput,undefined);return respond();}});
  assert.equal(build.usedUIMockReference,undefined);
  assert.ok(!build.html.includes('name="mo-ui-reference"'));
  await assert.rejects(job('build',{...payload,phase:'prototype'},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('supervise',{...payload,handoffStage:0},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('build',{...payload,uiMockReference:{...reference,digest:'a'.repeat(64)}},{runModel:respond}),{code:'invalid_input'});
  await assert.rejects(job('build',payload,{runModel:async()=>({value:{...(await respond()).value,html:html.replace('</main>','<img src="'+dataUrl+'"></main>')}})}),{code:'invalid_output'});
});
test('only bounded raster uploads pass and the encrypted project backup restores the attached reference',async()=>{
  const valid=globalThis.OfficeUIMock.valid;
  assert.ok(valid(reference));
  for(const patch of [{width:2},{dataUrl:dataUrl.replace('image/png','image/jpeg')},{dataUrl:'data:image/svg+xml;base64,PHN2Zz4='},{dataUrl:dataUrl+'A'.repeat(820000)},{extra:'metadata'}])assert.equal(valid({...reference,...patch}),false);
  const project={id:'local',name:'책방',brief:'도서 목록',stage:3,mode:'auto',target:'web',uiMockReference:reference,automaticUIMock:true,uiMockProvider:'higgsfield'};
  const vault={key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),read:async id=>({id}),decode:async()=>project,save:async()=>{}};
  const files=globalThis.OfficeProjectFiles;
  const {blob}=await files.exportProject('local',vault);
  assert.ok(!Buffer.from(await blob.arrayBuffer()).includes(Buffer.from(reference.dataUrl)));
  const restored=await files.importProject(blob,vault);
  assert.deepEqual(restored.uiMockReference,reference);assert.equal(restored.uiMockProvider,'higgsfield');
});
