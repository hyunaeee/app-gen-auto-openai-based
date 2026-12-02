import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {job} from '../bridge/jobs.mjs';
const detailed=spec=>({...spec,featureDetails:spec.features.map(name=>({name,screen:spec.screens[0],actor:spec.audience,action:name,precondition:'화면을 열었다.',outcome:'결과가 표시된다.',acceptance:['결과 확인'],sourceIds:[]})),dataSources:[]});

const context=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,btoa,fetch:async url=>{
  assert.match(url,/^\/assets\/font-(?:gowundodum|gowunbatang|jua)(?:\.woff2|-OFL\.txt)$/);
  return new Response(await readFile(new URL('../dist'+url,import.meta.url)));
}});
context.window=context;
for(const filename of ['ui-kit-data.js','ui-kits.js','gallery-references.js','project-fonts.js','map-runtime.js','engine.js']){
  const source=await readFile(new URL('../dist/'+filename,import.meta.url),'utf8');
  vm.runInContext(source,context,{filename});
}
const engine=context.OfficeEngine;
const library=context.OfficeDesignLibrary;
const gallery=context.OfficeGalleryReferences;
const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>개인 메모</title></head><body><main><h1>개인 메모</h1><button class="mo-button" id="add"><span data-mo-icon="plus"></span>메모 추가</button><p id="result"></p></main><script>document.querySelector("#add").onclick=()=>{document.querySelector("#result").textContent="추가됨"}</script></body></html>';
const scenario={label:'메모 추가',steps:[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#result',value:'추가됨'}]};

test('phase workers hand their own artifacts to the selected composition without reusing the prototype layout',async()=>{
  const layouts=['grid','editorial','index','sidebar','focus'];
  for(const [id,layout] of layouts.entries()){
    const design={id,layout,tokens:{gap:20}};
    const input={brief:'기록장',design,phase:'final',html};
    const result=await job('build',input,{async runModel(args){
      assert.deepEqual(args.input.composition,{...library.compositionFor(design),guidance:library.compositionBrief({layout})});
      assert.match(args.instructions,new RegExp('data-mo-composition="'+layout+'"'));
      return {value:{html,acceptanceTests:[scenario]}};
    }});
    assert.equal(result.worker,'implementation');
    assert.deepEqual(result.composition,{version:1,layout,id});
    assert.ok(result.html.includes(library.compositionCSS(layout,20)));
    const prior=result.html.replace('</body>','<script>const example=\'<style data-mo-composition-contract="1">example</style>\'</script></body>');
    const repaired=await job('build',{...input,html:prior,checks:[{label:'조작',ok:false}]},{async runModel(args){
      assert.equal(args.input.componentRuntimeInstalled,true);
      assert.equal(args.input.html,globalThis.OfficeScreenComponents.strip(prior));
      return {value:{html:prior,acceptanceTests:[scenario]}};
    }});
    assert.equal(repaired.worker,'repair');
    assert.equal(repaired.html.split('</head>')[0].match(/data-mo-composition-contract=/g).length,1);
    assert.ok(repaired.html.includes('<style data-mo-composition-contract="1">example</style>'));
    const prototype=await job('build',{...input,phase:'prototype'},{async runModel({input}){
      assert.equal(input.composition,undefined);
      return {value:{html,acceptanceTests:[scenario]}};
    }});
    assert.equal(prototype.worker,'prototype');assert.equal(prototype.composition,undefined);
  }
});

test('independent supervisor checks each real handoff, preserves blockers and refuses contradictory verdicts',async()=>{
  const spec={name:'기록장',audience:'학생',description:'문장을 기록합니다.',screens:['기록'],features:['기록 추가']};
  const input={brief:'문장 기록',html,spec,checks:[{ok:true,label:'작동'}],wireLayout:0,releaseEvidence:{verified:true,sourceCount:1,blockers:[],sources:[{title:'Vercel CLI',url:'https://vercel.com/docs/cli',claim:'빌드의 배포 옵션을 확인했습니다.'}]}};
  const allow={passed:true,summary:'저장 동작과 결과를 확인했습니다.',findings:[]};
  const adjudicate=(data,verdict=allow)=>job('supervise',{...input,...data},{async runModel(args){
    assert.equal(args.route.model,'gpt-6.2-sol');assert.equal(args.review,false);
    assert.match(args.instructions,/독립 검수/);assert.deepEqual(Object.keys(args.schema.properties),['passed','summary','findings']);
    return {value:verdict,usage:{id:'separate-turn'}};
  }});
  for(let stage=0;stage<5;stage++){
    const answer=await adjudicate({handoffStage:stage});
    assert.equal(answer.worker,'supervisor');assert.equal(answer.usage.id,'separate-turn');assert.ok(answer.passed);
  }
  const revision={handoffStage:1,handoffArtifact:'wireframe-plan',html:undefined};
  assert.ok((await adjudicate(revision)).passed);
  assert.equal((await adjudicate({...revision,handoffArtifact:undefined})).passed,false);
  const blocked=await adjudicate({handoffStage:3,checks:[{ok:false,label:'동작 검증',severity:'block',detail:'저장 실패'}]});
  assert.equal(blocked.passed,false);assert.match(blocked.findings[0],/저장 실패/);
  assert.equal((await adjudicate({handoffStage:4,releaseEvidence:{verified:false,sourceCount:0,blockers:[]}})).passed,false);
  assert.equal((await adjudicate({handoffStage:4,releaseEvidence:{verified:true,sourceCount:1,blockers:[]}})).passed,false);
  assert.equal((await adjudicate({handoffStage:4,releaseEvidence:{verified:true,sourceCount:1,blockers:[],sources:[{title:'Mirror',url:'https://other.invalid/',claim:'A claim'}]}})).passed,false);
  assert.equal((await adjudicate({handoffStage:0},{passed:false,summary:'기획을 수정하세요.',findings:['요청한 공유 기능이 명세에 없습니다.']})).passed,false);
  await assert.rejects(adjudicate({handoffStage:3},{...allow,findings:['수정하세요.']}),{code:'invalid_output'});
  await assert.rejects(adjudicate({handoffStage:6}),{code:'invalid_input'});
});

test('all 15 registered specialists run in isolated roles and their verified deliverables reach the producer and supervisor',async()=>{
  const team=globalThis.OfficeTeam.members;
  assert.equal(team.length,15);
  for(const role of team){
    const data={brief:'책방 앱',roleId:role.id,purpose:'신간을 등록하는 과업 검토',specialistStage:2};
    const result=await job('specialist',data,{async runModel(args){
      assert.equal(args.review,false);assert.equal(args.route.model,'gpt-6.2-sol');
      assert.ok(args.instructions.includes(role.title)&&args.instructions.includes(role.output));
      return {value:{deliverable:'신간 등록 경로 확인',recommendations:['등록한 제목을 목록에 표시하세요.']},usage:{id:role.id}};
    }});
    assert.equal(result.roleId,role.id);assert.equal(result.worker,'specialist');assert.equal(result.purpose,data.purpose);
  }
  await assert.rejects(job('specialist',{brief:'책방 앱',roleId:'unknown',specialistStage:0,purpose:'검토'}),{code:'invalid_input'});
  await assert.rejects(job('specialist',{brief:'책방 앱',roleId:'sol',specialistStage:2,purpose:'검토'},{runModel:async()=>({value:{deliverable:'',recommendations:[]}})}),{code:'invalid_output'});
  const specialistAdvice=[{roleId:'sol',stage:2,purpose:'검토',deliverable:'입력 처리',recommendations:['입력 텍스트를 그대로 표시하세요.']}];
  const input={brief:'책방',specialistAdvice,html,checks:[{label:'버튼',ok:true}],spec:{name:'서점',audience:'독자',description:'책 찾기',features:['찾기'],screens:['서가']}};
  for(const kind of ['supervise','build']){
    const result=await job(kind,{...input,handoffStage:2},{async runModel(args){
      assert.equal(args.input.specialistAdvice[0].role,'보안 엔지니어');
      assert.equal(args.input.specialistAdvice[0].recommendations[0],specialistAdvice[0].recommendations[0]);
      assert.match(args.instructions,/specialistAdvice/);
      return kind==='supervise'?{value:{passed:true,summary:'확인',findings:[]}}:{value:{html,acceptanceTests:[scenario]}};
    }});
    assert.equal(result.available,true);
  }
});

test('map builds and repairs receive the shared map, a restricted embed policy and a supervised pin check',async()=>{
  const brief='북마크한 책방을 지도에 표시하고 좌표 핀을 선택하는 앱';
  const build=async(input,produce=html)=>job('build',{brief,phase:'prototype',...input},{async runModel(args){
    assert.equal(args.input.map?.provider,'OpenStreetMap');
    assert.match(args.instructions,/data-mo-map-lat/);
    return {value:{html:produce,acceptanceTests:[scenario]}};
  }});
  const prototype=await build({});
  assert.ok(globalThis.OfficeMaps.installed(prototype.html));
  assert.ok(prototype.html.includes("frame-src "+globalThis.OfficeMaps.frameSource));
  assert.ok(prototype.html.includes("connect-src 'none'"));
  const final=await build({phase:'final',html:prototype.html},prototype.html);
  const repair=await build({phase:'final',html:final.html,checks:[{label:'오류 확인',ok:false}]},final.html);
  assert.equal(repair.worker,'repair');
  assert.equal(repair.html.match(/<meta data-mo-artifact-policy="1"/g).length,1);
  const nonMap=await job('build',{brief:'개인 메모장'},{async runModel(){return {value:{html,acceptanceTests:[scenario]}};}});
  assert.ok(!globalThis.OfficeMaps.installed(nonMap.html));
  assert.ok(nonMap.html.includes("frame-src 'none'"));
  assert.ok(!nonMap.html.includes(globalThis.OfficeMaps.frameSource));
  const supervisorInput={brief,spec:{name:'책방',audience:'독자',description:'책방을 찾습니다.',features:['책방 지도'],screens:['지도']},handoffStage:2};
  const reviewMap=async(html,checks)=>job('supervise',{...supervisorInput,html,checks},{async runModel(args){
    assert.equal(args.input.map?.provider,'OpenStreetMap');assert.ok(!globalThis.OfficeMaps.installed(args.input.html));
    return {value:{passed:true,summary:'지도와 브라우저 검사 근거를 대조했습니다.',findings:[]}};
  }});
  const passedChecks=[{ok:true,label:'지도 핀 선택과 이동'}];
  assert.ok((await reviewMap(repair.html,passedChecks)).passed);
  assert.equal((await reviewMap(nonMap.html,passedChecks)).passed,false);
  assert.equal((await reviewMap(repair.html,[{ok:true,label:'일반 검사'}])).passed,false);
});

test('selected Korean fonts ship inside the offline HTML with the original OFL; projects and requests stay compact',async()=>{
  for(const [fontId,target,family] of [['gowundodum','web','Gowun Dodum'],['gowunbatang','ios','Gowun Batang'],['jua','android','Jua']]){
    const p=engine.createProject('기록 앱','guided',target);
    Object.assign(p,{fontId,generatedHtml:engine.applyProjectKit(p,html)});
    const source=p.generatedHtml,compact=engine.renderArtifact(p);
    assert.ok(engine.designs(p,0)[0].font.includes(family));
    assert.ok(compact.includes('data-mo-project-font="'+fontId+'"'));
    assert.ok(!compact.includes('data:font/woff2;base64,'));
    await context.OfficeProjectFonts.load(fontId);
    const files=engine.packageFiles(p),entry=files[target==='web'?'public/index.html':'www/index.html'];
    const binary=/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/.exec(entry)?.[1];
    assert.ok(binary);assert.deepEqual(Buffer.from(binary,'base64'),await readFile(new URL('../dist/assets/font-'+fontId+'.woff2',import.meta.url)));
    assert.equal(files['licenses/'+fontId+'-OFL.txt'],await readFile(new URL('../dist/assets/font-'+fontId+'-OFL.txt',import.meta.url),'utf8'));
    assert.equal(p.generatedHtml,source);assert.equal(engine.renderArtifact(p),compact);
  }
  const old={...engine.createProject('기존 작업','guided','web'),generatedHtml:html};
  assert.ok(!engine.renderArtifact(old).includes('data-mo-project-font'));
  assert.ok(!Object.keys(engine.packageFiles(old)).some(name=>name.endsWith('-OFL.txt')));
});

test('both creation modes use downloaded components and ship their notices on every target',()=>{
  for(const target of ['web','ios','android'])for(const mode of ['guided','auto']){
    const p=engine.createProject('메모를 모으는 앱',mode,target);
    assert.equal(p.designKit,'auto');
    const options=engine.designs(p,1);
    assert.equal(options.length,5);
    for(const option of options){
      assert.equal(option.kitId,library.select(target,option.id,'auto'));
      assert.equal(library.get(option.kitId).id,option.kitId);
    }
    p.designIndex=options[1].id;
    p.keyColor='#c76832';
    const files=engine.packageFiles(p);
    const source=files[target==='web'?'public/index.html':'www/index.html'];
    assert.match(source,/<svg\b/i);
    assert.ok(gallery.get(options[1].galleryId));
    assert.ok(Object.hasOwn(files,'licenses/design-gallery-LICENSE.txt'));
    assert.match(source,/class="mo-field"/);
    assert.match(source,/#c76832/i);
    assert.doesNotMatch(source,/<span data-mo-icon="(?:search|plus)"><\/span>/);
    const notices=library.licenses(source);
    assert.ok(Object.keys(notices).length>0);
    assert.equal(engine.checks(p).find(check=>check.label==='기본 디자인 리소스')?.ok,true);
    for(const [name,contents] of Object.entries(notices)){
      assert.equal(files[name],contents);
      assert.ok(contents.length>50);
    }
    const manual=library.list().at(-1).id;
    p.designKit=manual;
    assert.ok(engine.designs(p,0).every(option=>option.kitId===manual));
  }
});

test('gallery selection responds to target, requested subject, later edits and a pinned reference',()=>{
  const initial={brief:'친구끼리 대화하는 채팅 메신저',target:'android'};
  assert.equal(gallery.select(initial).id,'app-chat');
  const edits=[{stage:0,text:'여행 예약을 먼저 기획해 주세요.'},{stage:1,text:'첫 화면은 결제 수단을 선택하는 체크아웃으로 변경해 주세요.'}];
  assert.equal(gallery.select({...initial,stageRequests:edits}).id,'app-payment');
  for(const state of ['pending','failed','cancelled'])assert.equal(gallery.select({...initial,stageRequests:[{...edits[1],state}]}).id,'app-chat');
  assert.equal(gallery.select({...initial,stageRequests:edits,galleryReference:'bento-grid'}).id,'bento-grid');
  assert.equal(gallery.select({brief:'여행',target:'ios'}).id,'travel-app');
  assert.equal(gallery.select({brief:'여행',target:'web'}).id,'travel-lux');
  assert.equal(gallery.list().length,22);
  assert.equal(gallery.tokenCount,233);
});

test('app candidates stay within mobile kits and examples, preserving manual and previously approved choices',()=>{
  for(const target of ['ios','android']){
    const project=engine.createProject('대시보드 통계 bento dashboard','guided',target);
    const available=['material','ionic','framework7','antd-mobile'];
    for(const batch of [0,1,3,115]){
      for(const design of engine.designs(project,batch)){
        assert.ok(available.includes(design.kitId));
        assert.equal(design.platform,target);
        assert.equal(gallery.get(design.galleryId).category,'app');
      }
    }
    project.designKit='carbon';project.galleryReference='bento-grid';
    assert.equal(engine.chosenDesign(project).kitId,'carbon');
    assert.equal(engine.chosenDesign(project).galleryId,'bento-grid');
    const approved=engine.applyProjectKit(project,html);
    Object.assign(project,{stage:4,designKit:'auto',galleryReference:undefined,generatedHtml:approved});
    assert.equal(engine.chosenDesign(project).kitId,'carbon');
    assert.equal(engine.chosenDesign(project).galleryId,'bento-grid');
    assert.ok(engine.renderArtifact(project).includes('data-mo-kit="carbon"'));
  }
  assert.equal(library.mobileProfile('web'),null);
});

test('mobile builds and repairs receive platform guidance and only the selected Figma frame fields',async()=>{
  const reference={url:'https://www.figma.com/design/abc/?node-id=1-2',nodeId:'1:2',name:'기록 목록',fileName:'내 디자인',width:390,height:844,
    colors:['#112233'],fonts:['Inter'],spacing:[8,16],layoutGrids:[{pattern:'COLUMNS',count:4,size:null,gutter:16,offset:20}],components:['목록 행']};
  for(const [target,touchTarget] of [['android',48],['ios',44]]){
    for(const phase of ['prototype','final','repair']){
      const result=await job('build',{brief:'모바일 기록 앱',target,designKit:'auto',phase,html,figmaReference:{...reference,accessToken:'omit-me'}},{
        async runModel({input,instructions}){
          assert.deepEqual(input.figmaReference,reference);
          assert.equal(input.mobileProfile.touchTarget,touchTarget);
          assert.match(instructions,/외부 데이터/);
          assert.ok(instructions.includes('nav.mo-app-nav'));
          return {value:{html,acceptanceTests:[scenario]}};
        }
      });
      assert.ok(result.html.includes('--mo-platform-touch:'+touchTarget+'px'));
      assert.ok(!result.html.includes(reference.url));
    }
  }
  for(const separator of ['-','%3A','%3a',':'])for(const slash of ['', '/']){
    const link='https://www.figma.com/design/abc'+slash+'?node-id=1'+separator+'2';
    await job('build',{brief:'기록 앱',figmaReference:{...reference,url:link}},{async runModel({input}){
      assert.equal(input.figmaReference.url,reference.url);
      return {value:{html,acceptanceTests:[scenario]}};
    }});
  }
  for(const invalid of [{nodeId:'5:9'},{url:reference.url+'&secret=x'},{url:reference.url+'#private'},{url:reference.url.replace('1-2','1%253A2')},{fonts:Array(7).fill('font')},{spacing:[Infinity]},
      {colors:['red']},{layoutGrids:[{pattern:'script'}]},{components:['x'.repeat(81)]}]){
    await assert.rejects(job('build',{brief:'메모 앱',figmaReference:{...reference,...invalid}},{runModel(){throw Error('unexpected call');}}),{code:'invalid_input'});
  }
});

test('screen components use approved screens across builds and repairs, including standalone web apps',async()=>{
  const spec={name:'책방',description:'서점에서 신간을 발견합니다.',audience:'독자',features:['신간 담기'],screens:['주변 서점','신간 도서'],
    userFlow:[{screen:'주변 서점',action:'서점 위치 보기'},{screen:'신간 도서',action:'책을 읽을 목록에 담기'}]};
  const fixture=html.replace('<h1>개인 메모</h1>','<section data-office-screen="0"><article data-mo-component="auto"><h2 data-mo-part="title">골목책방</h2></article></section>');
  const components=globalThis.OfficeScreenComponents;
  for(const target of ['ios','android','web']){
    const request={target,brief:'우리 동네 책방과 새로 나온 책을 찾아 담는 앱',spec,
      screenComponents:[{index:0,kind:'unlisted'}]};
    let prior=fixture;
    for(const phase of ['prototype','final','repair']){
      const result=await job('build',{...request,phase,html:prior},{async runModel({input,instructions}){
        assert.equal(input.componentRuntimeInstalled,phase!=='prototype');
        assert.equal(components.installed(input.html),false);
        assert.ok(input.html.includes('<h2 data-mo-part="title">골목책방</h2>'));
        assert.deepEqual(input.screenComponents.map(row=>row.screen),spec.screens);
        assert.deepEqual(input.screenComponents.map(row=>row.index),[0,1]);
        assert.deepEqual(input.screenComponents.map(row=>row.kind),['place-card','media-card']);
        assert.match(instructions,/data-mo-component="auto"/);
        assert.match(instructions,/동적 생성 템플릿/);
        assert.equal(input.figmaReference,undefined);
        return {value:{html:input.html,acceptanceTests:[scenario]}};
      }});
      prior=result.html;
      assert.ok(components.installed(prior));
      assert.ok(prior.includes("connect-src 'none'"));
      assert.ok(prior.includes('document.querySelector("#add").onclick'));
    }
    await job('supervise',{...request,handoffStage:2,html:prior,checks:[{label:'기록 저장',ok:true}]},{async runModel({input}){
      assert.equal(input.componentRuntimeInstalled,true);
      assert.equal(components.installed(input.html),false);
      assert.equal(input.screenComponents.length,2);
      return {value:{summary:'조작 확인',passed:true,findings:[]}};
    }});
  }
});

test('generated artifacts use pinned gallery measurements and account for them in their own offline license',async()=>{
  const project=engine.createProject('가계부와 지출 기록','auto','android');
  const files=engine.packageFiles(project);
  const source=files['www/index.html'];
  assert.match(source,/<style data-mo-gallery="app-finance">/);
  assert.match(source,/--mo-gallery-spacing-row-y:13px/);
  assert.match(source,/\.mo-ref-summary\{padding:20px 18px\}/);
  assert.match(source,/<section id="overview" class="mo-card mo-ref-summary">/);
  const notice=files['licenses/design-gallery-LICENSE.txt'];
  assert.ok(notice.includes(gallery.revision+'/demos/app-finance.html')&&notice.includes('Third-party notices'));
  assert.match(notice,/Copyright \(c\) 2026 hyunaeee/);
  assert.equal(gallery.licenses(source)['licenses/design-gallery-LICENSE.txt'],notice);
  const safeBody=html.replace('</script>',";const sample='<style data-mo-gallery=\"fake\">a</style>';</script>");
  const decorated=engine.applyProjectKit(project,safeBody);
  assert.equal(engine.applyProjectKit(project,decorated),decorated);
  assert.ok(decorated.includes("const sample='<style data-mo-gallery=\"fake\">a</style>'"));
  const revised=await job('build',{brief:project.brief,designKit:'material',target:'android',stageRequests:[{stage:1,text:'핵심 화면을 결제 체크아웃으로 바꿔주세요.'}]},{
    async runModel({input,instructions}){
      assert.equal(input.galleryReference.id,'app-payment');
      assert.equal(input.galleryReference.layout.row,'9px');
      assert.match(input.galleryReference.source,/\/blob\/[a-f0-9]{40}\/demos\/app-payment\.html/);
      assert.ok(input.webReferences.every(row=>row.pattern&&row.url.startsWith('https://')));
      assert.match(instructions,/mo-ref-/);
      return {value:{html,acceptanceTests:[scenario]}};
    }
  });
  assert.match(revised.html,/<style data-mo-gallery="app-payment">/);
  await assert.rejects(job('plan',{brief:'예약',target:'web',designKit:'radix',galleryReference:'unknown'},{}),{code:'invalid_input'});
});

test('portable decoration is idempotent and leaves literal markup inside scripts and text inputs intact',()=>{
  const source=html.replace('</main>','<textarea id="example"><span data-mo-icon="home"></span></textarea></main>')
    .replace('</script>',";const literal='<span data-mo-icon=\"home\"></span>';</script>");
  const design={colors:['#254e45','#f6f8f4','#85dbc0']};
  const output=library.apply(source,'material',design);
  assert.equal(library.apply(output,'material',design),output);
  assert.match(output,/const literal='<span data-mo-icon="home"><\/span>'/);
  assert.match(output,/<textarea id="example"><span data-mo-icon="home"><\/span><\/textarea>/);
  assert.match(output,/<span data-mo-icon="plus">\s*<svg/);
  const withAttributes=source.replace('<span data-mo-icon="plus">','<span class="badge-icon" aria-hidden="true" data-mo-icon=plus>');
  const accessible=library.apply(withAttributes,'material',design);
  assert.match(accessible,/<span[^>]*class="badge-icon"[^>]*>\s*<svg/);
  assert.match(accessible,/<span[^>]*aria-hidden="true"[^>]*>\s*<svg/);
  const relocked=library.apply(output,'radix',design);
  assert.match(relocked,/data-mo-kit="radix"/);
  assert.doesNotMatch(relocked,/data-mo-kit="material"/);
  assert.ok(Object.keys(library.licenses(relocked)).every(path=>!path.includes('material')));
});

test('the project palette reaches generation and offline controls for every build phase',async()=>{
  for(const [colorMode,accent] of [['neutral','#525252'],['topic','#a74a29'],['custom','#ff9f21']]){
    const design={colorMode,colors:['#1d1d1d','#fafafa',accent]};
    for(const phase of ['prototype','final','repair']){
      const result=await job('build',{brief:'베이커리 예약 서비스',designKit:'radix',design,phase},{
        async runModel({input,instructions}){
          assert.deepEqual(input.design,design);
          assert.deepEqual(input.layoutGrid,{unit:4,desktopMinWidth:640,desktop:{columns:12,margin:32,gutter:24},mobile:{columns:4,margin:16,gutter:16}});
          assert.match(instructions,/mo-screen-grid/);
          assert.match(instructions,/design\.colors\[0\]/);
          if(colorMode==='neutral')assert.match(instructions,/무채색만/);
          return {value:{html,acceptanceTests:[scenario]}};
        }
      });
      const css=/<style data-mo-kit="radix">([\s\S]+?)<\/style>/.exec(result.html)[1];
      assert.match(css,/\.mo-screen-grid/);assert.doesNotMatch(css,/wire-guides/);
      assert.ok(css.includes('--mo-action:'+accent+';'));
      assert.ok(css.includes('--mo-paper:#fafafa;'));
      assert.doesNotMatch(css,/#85dbc0/i);
    }
  }
  assert.match(library.apply(html,'radix'),/--mo-accent:#525252;/);
  await assert.rejects(job('build',{brief:'예약',design:{colorMode:'custom',colors:['#1d1d1d','#fafafa','not a color']}},
    {runModel(){throw Error('unexpected model call');}}),{code:'invalid_input'});
});

test('the planner recommends a validated topic accent independently of the layout',async()=>{
  const spec={name:'동네 빵집',audience:'동네 주민',description:'오늘의 빵을 주문한다.',features:['빵 주문'],screens:['오늘의 빵'],
    userFlow:[{screen:'오늘의 빵',action:'빵을 고른다'},{screen:'오늘의 빵',action:'주문 결과를 확인한다'}]};
  for(const suggestion of ['#AF542F','invalid',undefined]){
    const recommendations={wireLayout:0,designSlot:0,reason:'제품을 카드로 살펴본다.',answers:[],topicKeyColor:suggestion};
    const plan=await job('plan',{brief:'빵을 예약하는 서비스'},{
      async runModel({instructions,schema}){
        assert.ok(schema.properties.recommendations.required.includes('topicKeyColor'));
        assert.match(instructions,/키|강조색/);
        assert.doesNotMatch(instructions,/녹색 유연한 카드/);
        return {value:{spec:detailed(spec),questions:[],recommendations}};
      }
    });
    assert.equal(plan.recommendations.designSlot,0);
    assert.equal(plan.recommendations.topicKeyColor,suggestion==='#AF542F'?'#af542f':undefined);
  }
});

test('builds, repairs and their export use the selected local kit without restyling saved legacy source',async()=>{
  const p=engine.createProject('개인 메모 만들기','guided','android');
  p.designIndex=3;
  p.keyColor='#ba4d24';
  const design=engine.designs(p,0)[3];
  const requests=[{stage:0,text:'목록을 먼저 보여 주세요.'},{stage:1,text:'첫 화면에 메모 입력부터 보여 주세요.'}];
  for(const phase of ['prototype','final','repair']){
    const result=await job('build',{brief:p.brief,target:p.target,mode:p.mode,design,designKit:design.kitId,stageRequests:requests,phase,html},{
      async runModel({input,instructions}){
        assert.equal(input.designKit,design.kitId);
        assert.equal(input.uiLibrary.name,library.get(design.kitId).name);
        assert.ok(input.uiLibrary.guidance.length>0);
        assert.deepEqual(input.stageRequests,requests);
        assert.match(instructions,/최신 요청/);
        return {value:{html,acceptanceTests:[scenario]}};
      }
    });
    assert.match(result.html,/<svg\b/);
    assert.doesNotMatch(result.html,/<span data-mo-icon="plus"><\/span>/);
    const stored=engine.applyProjectKit(p,result.html);
    assert.equal((stored.match(/<svg\b/gi)||[]).length,(result.html.match(/<svg\b/gi)||[]).length);
    const notices=library.licenses(result.html);
    assert.ok(Object.keys(notices).length>0);
    assert.deepEqual(Object.keys(library.licenses(stored)),Object.keys(notices));
  }
  delete p.designKit;
  p.generatedHtml=html;
  assert.equal(engine.applyProjectKit(p,html),html);
  assert.match(engine.renderArtifact(p),/<span data-mo-icon="plus"><\/span>/);
  assert.deepEqual(Object.keys(library.licenses(engine.renderArtifact(p))),[]);
  const legacy=await job('build',{brief:p.brief,html},{
    async runModel({input}){assert.equal(input.uiLibrary,undefined);return {value:{html,acceptanceTests:[scenario]}};}
  });
  assert.match(legacy.html,/<span data-mo-icon="plus"><\/span>/);
});

test('unknown kits, blank or oversized stage edits and invalid step numbers never reach generation',async()=>{
  const options={runModel(){throw Error('unexpected model call');}};
  for(const fields of [{designKit:'../../unlisted'},{stageRequests:[{stage:6,text:'안내'}]},
    {stageRequests:[{stage:1,text:' '}]},{stageRequests:[{stage:1,text:'a'.repeat(1201)}]},
    {stageRequests:Array.from({length:51},()=>({stage:0,text:'수정'}))}]){
    await assert.rejects(job('plan',{brief:'독서 앱',...fields},options),err=>err.code==='invalid_input');
  }
});

test('planning and release inspect the selected kit and ordered edits; document lookup uses only the official catalog',async t=>{
  const external=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    external.push({url:String(url),body:options?.body});
    return new Response('Offline test document',{headers:{'Content-Type':'text/plain'}});
  });
  const changes=[{stage:0,text:'연락처 대신 별명 사용'},{stage:4,text:'별명 공개 전에 동의 확인'}];
  const input={brief:'소규모 모임 기록',target:'web',mode:'auto',designKit:'auto',stageRequests:changes};
  for(const kind of ['plan','review']){
    const draft={name:'모임 기록',audience:'모임 참여자',description:'모임의 할 일을 기록합니다.',features:['할 일 작성'],screens:['시작'],userFlow:[{screen:'시작',action:'할 일을 작성한다'},{screen:'시작',action:'추가한 할 일을 확인한다'}]};
    const reported={id:'turn-'+kind,totalTokens:802};
    const result=await job(kind,{...input,...(kind==='review'?{html}:{})},{async runModel({input:payload,instructions,route}){
      assert.deepEqual(route,kind==='plan'?{model:'gpt-6.2-astra',effort:'high'}:{model:'gpt-6.2-sol',effort:'medium'});
      assert.deepEqual(payload.stageRequests,changes);
      assert.equal(payload.designKit,library.select('web',0,'auto'));
      assert.match(instructions,/최신 요청/);
      assert.ok(payload.uiLibrary.guidance);
      return {value:kind==='plan'?{spec:detailed(draft),questions:[]}:{summary:'검토 완료',outstanding:[],blockers:[],sources:[]},opened:new Set(),searches:0,usage:reported};
    }});
    assert.deepEqual(result.usage,reported);
  }
  assert.ok(external.length>0);
  assert.ok(external.every(item=>item.url.startsWith('https://vercel.com/docs/')&&!new URL(item.url).search&&!item.body));
});

test('a project journey survives planning, screen normalization and build, including repeated screens',async()=>{
  const saved={name:'내 메모',audience:'메모 작성자',description:'짧은 메모를 기록한다.',features:['메모 기록'],screens:['메모장']};
  const userFlow=[{screen:'메모장',action:'메모를 작성한다',trigger:{kind:'field',label:'오늘의 메모'}},{screen:'메모장',action:'추가된 메모를 확인한다',trigger:{kind:'none',label:''}}];
  const input={brief:'한 화면 메모장',spec:saved};
  const plan=await job('plan',input,{async runModel({input:payload,schema}){
    assert.equal(payload.spec.userFlow,undefined);
    assert.ok(schema.properties.spec.required.includes('userFlow'));
    assert.ok(schema.properties.spec.properties.userFlow.items.required.includes('trigger'));
    return {value:{spec:detailed({...saved,userFlow}),questions:[]}};
  }});
  const project={...engine.createProject(input.brief,'guided','web'),generatedSpec:plan.spec};
  const trailingAction={...scenario,steps:[...scenario.steps,{action:'click',selector:'#again',value:''}]};
  await assert.rejects(job('build',{...input,spec:plan.spec},{async runModel(){return {value:{html,acceptanceTests:[trailingAction]}};}}),{code:'invalid_output'});
  const rebuilt=await job('build',{brief:input.brief,spec:engine.spec(project),phase:'repair'},{async runModel({input:payload,route}){
    assert.deepEqual(route,{model:'gpt-6.2-sol',effort:'medium'});
    assert.deepEqual(payload.spec.userFlow,userFlow);
    return {value:{html,acceptanceTests:[scenario]},usage:{id:'turn-repair'}};
  }});
  assert.equal(rebuilt.usage.id,'turn-repair');
  for(const malformed of [undefined,[],[{screen:'다른 화면',action:'근거 없는 이동'},userFlow[1]],
    [{...userFlow[0],trigger:{kind:'redirect',label:'링크'}},userFlow[1]],
    [userFlow[0],{...userFlow[1],trigger:{kind:'button',label:'저장'}}]]){
    await assert.rejects(job('plan',input,{async runModel(){return {value:{spec:detailed({...saved,userFlow:malformed}),questions:[]}};}}),{code:'invalid_output'});
  }
});

test('a reply that fails validation is requested once more before the stage stops',async()=>{
  const data={brief:'책방 앱',roleId:globalThis.OfficeTeam.members[0].id,purpose:'신간을 등록하는 과업 검토',specialistStage:2};
  const good={deliverable:'신간 등록 경로 확인',recommendations:['등록한 제목을 목록에 표시하세요.']};
  let calls=0;
  const result=await job('specialist',data,{async runModel(){return {value:++calls===1?{deliverable:'',recommendations:[]}:good};}});
  assert.equal(calls,2);assert.equal(result.deliverable,good.deliverable);
  calls=0;
  await assert.rejects(job('specialist',data,{async runModel(){calls++;return {value:{deliverable:'',recommendations:[]}};}}),{code:'invalid_output'});
  assert.equal(calls,2);
});

test('specialist advice that runs past its limits is shortened and the stage goes on',async()=>{
  const data={brief:'물 마시기 기록 앱',roleId:'sol',purpose:'기록 저장 방식 검토',specialistStage:2};
  let calls=0,instructions='',seen='';
  const pasted='<!doctype html><html lang="ko"><body>'+'<p>물 한 컵</p>'.repeat(400)+'</body></html>';
  const result=await job('specialist',data,{async runModel(args){calls++;instructions=args.instructions;
    return {value:{deliverable:pasted,recommendations:Array.from({length:7},(_,i)=>i+'번 조건 '+'가'.repeat(600))}};}});
  assert.equal(calls,1,'An over-long reply is not asked for again');
  assert.equal(result.deliverable.length,1800);assert.ok(result.deliverable.endsWith('…'));
  assert.equal(result.recommendations.length,5);
  assert.ok(result.recommendations.every(text=>text.length===500&&text.endsWith('…')));
  assert.match(instructions,/1,500자 이내/);assert.match(instructions,/전체를 붙여 넣지 말고/);
  // The shortened advice is accepted when the next stage sends it back.
  const html='<!doctype html><html lang="ko"><head><title>물</title></head><body><p>물</p></body></html>';
  const advice=[{roleId:'sol',stage:2,purpose:data.purpose,deliverable:result.deliverable,recommendations:result.recommendations}];
  await job('supervise',{brief:'물 마시기 기록 앱',specialistAdvice:advice,html,handoffStage:2,checks:[{label:'버튼',ok:true}],spec:{name:'물',audience:'누구나',description:'물 기록',features:['기록'],screens:['오늘']}},
    {async runModel(args){seen=args.input.specialistAdvice[0].deliverable;return {value:{passed:true,summary:'확인',findings:[]}};}});
  assert.equal(seen,result.deliverable);
});

test('each design system brings its own shape and motion, and motion stops when reduced motion is requested',()=>{
  const sheets=library.list().map(kit=>library.previewCSS(kit.id,{colors:['#202020','#ffffff','#225bc7']}));
  const shape=css=>css.match(/--mo-control-radius:[^}]+/)[0];
  assert.equal(new Set(sheets.map(shape)).size,sheets.length);
  for(const [index,kit] of library.list().entries()){
    assert.match(sheets[index],/@keyframes mo-rise/);
    assert.match(sheets[index],/@media\(prefers-reduced-motion:reduce\)\{[^}]*\[data-mo-motion\][^}]*animation:none/);
    assert.match(library.guidance(kit.id),/data-mo-motion="stagger"/);
  }
  assert.match(library.previewCSS('carbon',{}),/--mo-control-radius:0px/);
  assert.match(library.previewCSS('material',{}),/--mo-control-radius:999px/);
});

test('every system carries result motions and tells the builder to choose one per key action unprompted',()=>{
  for(const kit of library.list()){
    const css=library.previewCSS(kit.id,{}),guide=library.guidance(kit.id);
    for(const name of ['stamp','pop','slide','fill','shake','draw','burst'])assert.match(css,new RegExp('@keyframes mo-'+name+'\\{'),kit.id+' '+name);
    for(const name of ['stamp','pop','celebrate','fill','slide','shake','draw'])assert.ok(guide.includes('"'+name+'"'),kit.id+' guidance '+name);
    assert.match(guide,/요청하지 않아도/);
    assert.match(css,/prefers-reduced-motion:reduce\)\{[^@]*celebrate"\]\)::after\{display:none\}/);
  }
});

test('the design study reads guidance the launcher fetched, gets no search tool, and stops when nothing could be fetched',async()=>{
  const study={brief:'카페 스탬프 앱',target:'ios',roleId:'bora',specialistStage:3,purpose:'디자인 지침 조사 · 공식 디자인 지침이 핵심 화면과 결과 순간을 어떻게 디자인하라고 하는지'};
  const good={deliverable:'Layout 문서는 중요한 내용을 위쪽에 두라고 권한다.',recommendations:['스탬프 카드를 첫 화면 상단에 두세요. (Layout)']};
  const documents=[{title:'Layout',url:'https://developer.apple.com/tutorials/data/design/human-interface-guidelines/layout.json',fetchedAt:'2026-11-30T00:00:00.000Z',excerpts:['Place the most important content near the top.']}];
  const seen=[],asked=[];
  const run=found=>({async readDesign(target){asked.push(target);return found;},
    async runModel(request){seen.push([request.review,request.input.designDocuments?.length||0]);return {value:good,searches:0,opened:new Set()};}});
  const result=await job('specialist',study,run(documents));
  // The platform alone picks the pages, and the model reads them without a search tool.
  assert.deepEqual(asked,['ios']);
  assert.deepEqual(seen.at(-1),[false,1]);
  assert.equal(result.recommendations.length,1);
  await assert.rejects(job('specialist',study,run([])),{code:'design_sources_unavailable'});
  assert.equal(seen.length,1);
  await job('specialist',{...study,purpose:'버튼 대비 검토'},run(documents));
  assert.deepEqual(seen.at(-1),[false,0]);
  await job('specialist',{...study,specialistStage:2},run(documents));
  assert.deepEqual(seen.at(-1),[false,0]);
  assert.equal(asked.length,2);
});
