import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import {cleanFeatureSpec} from '../bridge/feature-spec.mjs';
import {job} from '../bridge/jobs.mjs';

const actor='도서관 회원',name='대출 가능한 신간 확인',screen='신간 목록';
const source={id:'catalog',name:'도서관 카탈로그',url:'',method:'unresolved',status:'sample',fields:['도서 ID','대출 상태'],policy:'제공처와 이용 조건을 확인한다.',refresh:'발행 주기 확인 전',dedup:'도서 ID로 중복 제거',validation:'도서 ID와 대출 상태 확인',fallback:'출처 연결 대기와 예시 목록을 표시한다.'};
const feature={name,screen,actor,action:'신간을 선택한다.',precondition:'도서가 목록에 있다.',outcome:'대출 상태가 표시된다.',acceptance:['이용 가능한 책 한 권의 상태가 표시된다.'],sourceIds:['catalog']};
const spec={name:'동네 도서관',audience:actor,description:'신간 대출 가능 여부 확인',screens:[screen],features:[name],userFlow:[{screen,action:feature.action},{screen,action:feature.outcome}],featureDetails:[feature],dataSources:[source]};
const ctx=vm.createContext({});ctx.window=ctx;
for(const file of ['sample-data','feature-plan','engine'])vm.runInContext(await readFile(new URL('../dist/'+file+'.js',import.meta.url),'utf8'),ctx);

test('a new catalog plan must include distinct parent and child records used in builds and reviews',async()=>{
  const records=['산책','마루','물결'].map((name,i)=>({name,detail:['연필과 판화','독립 출판','사진과 여행'][i],children:[name+' 시집',name+' 문예지']}));
  const group={id:'shops',screen,kind:'related',saved:'children',records};
  const sampleData={reason:'서점마다 다른 신간을 확인한다.',collections:[group]};
  const plan=sample=>job('plan',{brief:spec.description,sampleDataVersion:1},{runModel:async({schema,instructions})=>{
    assert.ok(schema.properties.spec.required.includes('sampleData'));assert.match(instructions,/실데이터만/);
    return {value:{spec:{...spec,sampleData:sample},questions:[]}};
  }});
  const planned=await plan(sampleData),restored=JSON.parse(JSON.stringify(ctx.OfficeEngine.spec({generatedSpec:planned.spec})));
  assert.deepEqual(restored.sampleData,sampleData);assert.match(ctx.OfficeFeaturePlan.render(restored),/물결 문예지/);
  for(const invalid of [{...group,records:records.slice(0,1)},{...group,records:[records[0],records[0],records[2]]},
    {...group,records:[{...records[0],children:['한 권']},...records.slice(1)]},{...group,kind:'list'}])
    await assert.rejects(plan({...sampleData,collections:[invalid]}));
  await assert.rejects(plan({reason:'예시 데이터 목록을 건너뜁니다.',collections:[]}));
  for(const phase of ['prototype','final','repair']){
    await job('build',{brief:spec.description,sampleDataVersion:1,phase,spec:restored},{runModel:async({input,instructions})=>{
      assert.deepEqual(input.spec.sampleData,sampleData);assert.match(instructions,/data-mo-sample-child/);assert.match(instructions,/빈 상태/);
      return {value:{html:'<!doctype html><html><head><title>도서</title></head><body>도서</body></html>',acceptanceTests:[{label:'저장',steps:[{action:'click',selector:'#save',value:''},{action:'assertText',selector:'#status',value:'저장됨'}]}]}};
    }});
  }
  assert.ok(globalThis.OfficeSampleData.valid({reason:'입력한 두 수만 계산합니다.',collections:[]},['계산']));
});

test('a versioned plan returns the complete per-screen inventory, including an intentionally empty one',async()=>{
  const slots=Array.from({length:9},(_,i)=>({id:'cover-'+i,screen,kind:'illustration',subject:'표지 '+i,alt:'신간 표지 '+i,aspect:'portrait'}));
  const plan=visualAssets=>job('plan',{brief:spec.description,visualAssetsVersion:1},{runModel:async({schema,instructions})=>{
    assert.ok(schema.properties.spec.required.includes('visualAssets'));assert.match(instructions,/48px/);
    return {value:{spec:{...spec,visualAssets},questions:[]}};
  }});
  assert.deepEqual((await plan(slots)).spec.visualAssets,slots);
  assert.deepEqual((await plan([])).spec.visualAssets,[]);
  await assert.rejects(plan(undefined));await assert.rejects(plan([slots[0],slots[0]]));
  await assert.rejects(plan([...slots,{...slots[0],id:'foreign',screen:'없음'}]));
});

test('planner returns detailed features and source plans and subsequent jobs use the complete saved spec',async()=>{
  const result=await job('plan',{brief:spec.description},{runModel:async({schema,instructions})=>{
    assert.ok(schema.properties.spec.required.includes('featureDetails'));assert.ok(schema.properties.spec.required.includes('dataSources'));assert.match(instructions,/robots/);
    return {value:{spec,questions:[]}};
  }});
  const restored=JSON.parse(JSON.stringify(ctx.OfficeEngine.spec({brief:spec.description,generatedSpec:result.spec})));
  assert.deepEqual(restored.featureDetails,spec.featureDetails);assert.deepEqual(restored.dataSources,spec.dataSources);
  await job('specialist',{brief:spec.description,spec:restored,roleId:'sol',purpose:'검토',specialistStage:2},{runModel:async({input,instructions})=>{
    assert.deepEqual(input.spec.featureDetails[0],feature);assert.equal(input.spec.dataSources[0].status,'sample');assert.match(instructions,/외부 수집/);
    return {value:{deliverable:'인계',recommendations:['예시 상태를 표시한다.']}};
  }});
  assert.throws(()=>cleanFeatureSpec({...spec,dataSources:[{...source,status:'live'}]},spec,()=>Error('bad')));
  assert.equal(cleanFeatureSpec({...spec,dataSources:[{...source,method:'manual',status:'sample'}]},spec,()=>Error('bad')).dataSources[0].status,'sample');
  assert.throws(()=>cleanFeatureSpec({...spec,featureDetails:[{...feature,sourceIds:['unknown']}]},spec,()=>Error('bad')));
  assert.throws(()=>cleanFeatureSpec({...spec,dataSources:[{...source,url:'https://example.invalid/?api_key=demo'}]},spec,()=>Error('bad')));
  assert.deepEqual(cleanFeatureSpec({},spec,()=>Error('bad')),{}); // Saved legacy projects can keep building.
});

test('Dosik Mermaid flow uses trusted syntax and safe labels even for imported projects',()=>{
  const label='제목"]\nclick F0 "javascript:foo()"\n%%{init}<img src=x> &quot;';
  const hostile={...spec,featureDetails:[{...feature,name:label}],dataSources:[{...source,name:'<script>alert(1)</script>'}]};
  const mmd=ctx.OfficeFeaturePlan.diagram(hostile);
  assert.match(mmd,/^flowchart LR\n/);assert.match(mmd,/V0 --> F0/);
  assert.ok(mmd.split('\n').filter(Boolean).slice(1).every(line=>/^  [A-Z]\d+\["[^"<>\n]*"\]$|^  [A-Z]\d+(?: --> [A-Z]\d+)+$/.test(line)));
  const html=ctx.OfficeFeaturePlan.render(hostile);
  assert.doesNotMatch(html,/<script>|<img src=x>/i);assert.match(html,/예시 데이터/);assert.match(html,/Dosik v0.1.0/);
  assert.match(html,/대출 상태/);assert.match(html,/공급|제공처/);
});
