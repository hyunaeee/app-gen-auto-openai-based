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

test('a completed app is replanned and built from its existing source and storage contract',async()=>{
  const html='<!doctype html><html><head><title>도서관</title></head><body><main>내 책</main><script>localStorage.getItem("library.books.v1")</script></body></html>';
  const request={brief:spec.description,appRevision:true,html,spec,stageRequests:[{stage:4,text:'목록에 읽은 책 표시'}]};
  for(const kind of ['plan','build']){
    await job(kind,{...request,phase:'final'},{
      loadTemplate(){assert.fail('a version update must use the app as its template');},
      runModel:async({input,instructions})=>{
        assert.match(input.html,/library\.books\.v1/);assert.equal(input.spec.name,spec.name);
        assert.equal(input.appRevision,true);assert.equal(input.screenRecipe,undefined);
        assert.match(instructions,/저장 키와 데이터 형식/);assert.doesNotMatch(instructions,/첫 기획의 spec 및 design은 임시 표본/);
        return {value:kind==='plan'?{spec,questions:[]}:{html,acceptanceTests:[{label:'목록 열기',steps:[
          {action:'click',selector:'#list',value:''},{action:'assertText',selector:'#books',value:'내 책'}
        ]}]}};
      }
    });
  }
  for(const field of ['html','spec','stageRequests']){
    await assert.rejects(job('plan',{...request,[field]:undefined},{runModel(){assert.fail();}}),{code:'invalid_input'});
  }
});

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

test('a mobile project plans the emulator steps before building and keeps them through redesign and repair',async()=>{
  const brief='기차 여행에 챙길 물건을 적고 짐 목록을 확인하는 앱';
  const first='준비물 입력',last='짐 목록',goal='여행 짐 추가';
  const journey={label:'새 준비물을 짐 목록에서 확인',steps:[
    {action:'fill',selector:'#packing-item',value:'우산'},
    {action:'click',selector:'#add-item',value:''},
    {action:'assertText',selector:'#packed-items',value:'우산'}
  ]};
  const details={name:'기차 여행 짐',audience:'여행자',description:brief,features:[goal],screens:[first,last],dataSources:[],
    featureDetails:[{name:goal,screen:first,actor:'여행자',action:'물건을 입력하고 짐 목록에 추가한다.',precondition:'빈 짐 목록을 연다.',outcome:'입력한 물건이 짐 목록에 보인다.',acceptance:['추가한 우산이 짐 목록에 보인다.'],sourceIds:[]}],
    userFlow:[{screen:first,action:'물건 이름을 입력한다.',trigger:{kind:'field',label:'물건 이름'}},
      {screen:first,action:'짐 목록에 물건을 추가한다.',trigger:{kind:'button',label:'목록에 추가'}},
      {screen:last,action:'추가한 물건을 확인한다.',trigger:{kind:'none',label:''}}]};
  for(const target of ['ios','android']){
    const input={target,brief,mobileReviewVersion:1,selfCheckVersion:1};
    const plan=await job('plan',input,{runModel:async args=>{
      assert.ok(args.schema.properties.spec.required.includes('mobileJourney'));
      return {value:{spec:{...details,mobileJourney:journey},questions:[]}};
    }});
    for(const phase of ['prototype','final','repair']){
      await job('build',{...input,phase,spec:plan.spec},{runModel:async args=>{
        assert.deepEqual(args.input.spec.mobileJourney,journey);
        assert.match(args.instructions,/지정한 id/);
        return {value:{html:'<!doctype html><html><head><title>짐</title></head><body><main>짐 목록</main></body></html>',acceptanceTests:[{...journey,feature:goal}]}};
      }});
    }
    for(const invalid of [undefined,{...journey,steps:journey.steps.slice(1)},
      {...journey,steps:[{...journey.steps[0],action:'click',value:''},...journey.steps.slice(1)]},
      {...journey,steps:[{...journey.steps[0],selector:'input:nth-child(1)'},...journey.steps.slice(1)]},
      {...journey,steps:[...journey.steps.slice(0,2),{action:'assertPresent',selector:'#shell',value:''}]}]){
      await assert.rejects(job('plan',input,{runModel:async()=>({value:{spec:{...details,mobileJourney:invalid},questions:[]}})}),{code:'invalid_output'});
    }
    await assert.rejects(job('build',{...input,spec:details},{runModel(){assert.fail('a new mobile build needs a planned journey');}}),{code:'invalid_input'});
  }
  for(const input of [{brief,target:'android'},{brief,target:'web',mobileReviewVersion:1}]){
    await job('plan',input,{runModel:async args=>{
      assert.ok(!args.schema.properties.spec.required.includes('mobileJourney'));
      return {value:{spec:details,questions:[]}};
    }});
  }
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
