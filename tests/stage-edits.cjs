// Isolated localhost origin: real encrypted IndexedDB and Web Locks, synthetic generator and review.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright');
const root = path.join(__dirname,'..');
const projectId = 'p-test-revisions';

function fixtures() {
  const {createProject} = window.OfficeEngine, id = 'p-test-revisions';
  const spec = {name:'독서실',audience:'학생',description:'독서 기록',features:['도서 추가'],screens:['목록']};
  const html = text => '<!doctype html><html lang="ko"><head><title>독서실</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><p>'+text+'</p></body></html>';
  const seed = createProject('독서실 기록 앱',fixtureMode==='auto'?'auto':'guided','web');
  Object.assign(seed,{id,name:spec.name,planned:true,designIndex:0,stage:['auto','select'].includes(fixtureMode)?3:5,generatedSpec:spec,generatedQuestions:[],
    answers:{},log:[],wireLayout:0,generatedHtml:html('기존 최종본'),prototypeHtml:html('기존 초안')});
  if(fixtureMode==='version')Object.assign(seed,{answers:{audience:'단골 독자'},figmaUrl:'https://www.figma.com/design/Abc123/example',
    research:{verified:true,summary:'이전 버전 검수'},generatedQuestions:[{id:'audience',question:'누가 쓰나요?',options:['단골 독자']}]});
  if(fixtureMode==='select'){
    delete seed.designIndex;
    Object.assign(seed,{name:'동네책방',designKit:'radix',colorMode:'neutral',
      generatedSpec:{name:'동네책방',audience:'동네 독자',description:'독립서점을 찾고 관심 있는 신간을 내 책장에 담습니다.',
        features:['주변 서점 찾기','신간 살펴보기','책장에 담기'],screens:['서점 목록','서점의 신간','내 책장']}});
    const prototype='<!doctype html><html lang="ko"><head><title>동네책방</title></head><body><main>'+
      seed.generatedSpec.screens.map((screen,index)=>'<section data-office-screen="'+index+'"><h1>'+screen+'</h1><p>승인된 기능 초안</p></section>').join('')+
      '</main></body></html>';
    seed.generatedHtml=seed.prototypeHtml=prototype;
  }
  if(['legacy-network','interrupted-repair'].includes(fixtureMode))Object.assign(seed,{mode:'guided',stage:4,target:'android',error:'Failed to fetch'});
  const supervised=fixtureMode.startsWith('supervisor-');
  const specialists=fixtureMode==='specialist-demo';
  if(specialists)seed.stage=1;
  if(fixtureMode==='ui-mock')seed.stage=3;
  const generatedMock=['ui-mock-auto','ui-mock-generated','ui-mock-pro'].includes(fixtureMode);
  const proAvailable=['ui-mock-pro','ui-mock-home'].includes(fixtureMode);
  if(generatedMock)Object.assign(seed,{stage:3,mode:fixtureMode==='ui-mock-auto'?'auto':'guided',automaticUIMock:fixtureMode==='ui-mock-auto'});
  if(fixtureMode==='ui-mock-pro')Object.assign(seed,{mode:'auto',automaticUIMock:true,uiMockProvider:'higgsfield',uiMockOrder:'image-first'});
  if(fixtureMode==='crew-directory')seed.specialistRuns=[{roleId:'danbi',stage:2,status:'done',purpose:'회귀 검토',deliverable:'저장 후 목록에 표시되는지 확인했습니다.',at:Date.now()}];
  const imageFixture=fixtureMode.startsWith('images-');
  const visualFixture=fixtureMode.startsWith('visual-');
  if(visualFixture){
    const subjects=['골목 안 모퉁이책방','이달의 신간 표지','빈 책장 아이콘','서가 사이 통로','동네 서점 입구','추천 에세이 표지','책갈피가 걸린 책장'];
    const slots=subjects.map((subject,i)=>({id:'art-'+i,screen:'목록',kind:['photo','illustration','icon','photo','photo','illustration','icon'][i],aspect:[2,6].includes(i)?'square':'landscape',subject,alt:subject}));
    Object.assign(seed,{mode:fixtureMode==='visual-auto'?'auto':'guided',stage:3,visualAssetsVersion:1,uiMockOrder:'rules-first',
      generatedSpec:{...spec,name:'동네책방',description:'주변 책방과 신간을 둘러보고 내 책장에 담습니다.',visualAssets:slots}});
    if(fixtureMode==='visual-auto')seed.visualAssetApproval={provider:'higgsfield',remaining:6};
  }
  if(imageFixture){
    Object.assign(seed,{stage:1,brief:'여행 사진 포트폴리오 전시',mode:fixtureMode==='images-auto'?'auto':'guided',automaticImages:fixtureMode==='images-auto'});
  }
  if(supervised){
    Object.assign(seed,{mode:'guided',stage:['supervisor-layout','supervisor-look'].includes(fixtureMode)?3:1,designIndex:0,designKit:null,generatedHtml:null,prototypeHtml:null});
    seed.generatedSpec={...spec,features:['도서 추가','책 목록 보기'],screens:['목록','상세'],
      userFlow:[{screen:'목록',action:'책을 선택합니다.'},{screen:'상세',action:'상세 정보를 읽습니다.'}]};
  }
  window.fixture = {calls:supervised?JSON.parse(sessionStorage.getItem('fixture-calls')||'[]'):[],
    fail:false,hold:fixtureMode==='auto',notices:[],reconnections:0};
  class Vault extends window.OfficeProjectVault {
    constructor(...args){super(...args);window.store=this;this.pc=null;}
    async open(...args){await super.open(...args);if(!await this.read(id))await this.save(seed);}
    async save(...args){
      await super.save(...args);
      if(fixture.delayBackup){
        fixture.delayBackup=false;
        await new Promise(resolve=>fixture.finishBackup=resolve);
      }
    }
    async sync(){}
  }
  window.OfficeProjectVault=Vault;
  window.record=async()=>store.decode(await store.read(id));
  window.OfficeConnection={
    workspace:{subject:'A'.repeat(43),isOwner:true,uiMockReferenceVersion:1,imageGenerationAvailable:!proAvailable&&(imageFixture||generatedMock),uiMockProviderVersion:proAvailable?1:0,higgsfieldImageAvailable:proAvailable,specialistWorkflowVersion:specialists?1:0,...(supervised?{agentWorkflowVersion:1}:{}),...(fixtureMode==='supervisor-look'?{screenLookVersion:1}:{})},async ensure(force){if(force)fixture.reconnections++;return {...this.workspace,vaultKey:btoa('0'.repeat(32))};},
    async api(name,data,projectId,resume,operationId){
      if(visualFixture&&name==='plan')return {spec:seed.generatedSpec,questions:[],recommendations:{wireLayout:1}};
      if(visualFixture&&name==='design-image'){
        const mock=data.stage==='ui-mock';
        if(data.provider!=='higgsfield'||!data.layout.includes('keyline')||!data.palette?.length||!mock&&(data.stage!=='visual-asset'||data.asset.screen!==data.screen))throw Error('Artwork contract mismatch');
        if(!operationId||!projectId||JSON.stringify(data).includes('data:image'))throw Error('Unexpected artwork request context');
        const log=JSON.parse(sessionStorage.getItem('visual-calls')||'[]');
        const asset=mock?'ui-mock':data.asset.id;
        log.push({asset,resume:Boolean(resume),operationId});
        sessionStorage.setItem('visual-calls',JSON.stringify(log));
        if(fixtureMode==='visual-guided'&&log.length===1)throw Object.assign(new Error('Network interrupted'),{transport:true});
        if(fixtureMode==='visual-home'&&asset==='art-2'&&!resume)await new Promise(()=>{});
        const canvas=document.createElement('canvas');canvas.width=128;canvas.height=96;
        if(window.captureArtwork){
          const source=await (await fetch('/samples/design-methods/app-f.txt')).text();
          const art=JSON.parse(new DOMParser().parseFromString(source,'text/html').getElementById('bookshop-art').textContent);
          const keys=['corner','alley','empty','green','postcards','fern','wave'];
          const image=new Image();image.src=mock?'/samples/design-methods/pro-system.webp':art[keys[Number(asset.slice(4))]];
          await image.decode();canvas.width=420;canvas.height=Math.round(420*image.height/image.width);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        }else canvas.getContext('2d').fillRect(1,1,48,48);
        return {stage:data.stage,assetId:asset,model:'nano_banana_pro',provider:'higgsfield',workspaceType:'private',dataUrl:canvas.toDataURL('image/png'),alt:data.asset?.alt||'첫 화면 시안'};
      }
      if(visualFixture&&name==='build'){
        const {uiMockReference,...rest}=data;
        if(data.visualAssetsVersion!==1||data.spec.visualAssets.length!==7||JSON.stringify(rest).includes('data:image'))throw Error('Build did not receive the artwork manifest');
        if(fixtureMode==='visual-home'&&data.phase==='final'&&!OfficeUIMock.valid(uiMockReference))throw Error('First screen reference missing');
        return {html:html('<section data-office-screen="0" data-variant="'+data.design.id+'"><h1>동네책방</h1>'+(data.phase==='prototype'?'<p>주변 책방과 새 책을 찾아보세요.</p>':data.spec.visualAssets.map(s=>'<img data-mo-asset="'+s.id+'" alt="'+s.alt+'">').join(''))+'</section>'),acceptanceTests:[]};
      }
      if(fixtureMode==='ui-mock'&&name==='build')fixture.referenceSent=data.phase==='final'&&OfficeUIMock.valid(data.uiMockReference);
      if(generatedMock && name==='design-image'){
        if(data.stage!=='ui-mock'||!data.screen||data.target!=='web')throw Error('Unexpected UI mock request');
        if(proAvailable?data.provider!=='higgsfield':data.provider!==undefined)throw Error('Wrong paid provider selected');
        if(fixtureMode==='ui-mock-pro'&&data.order!=='image-first')throw Error('Wrong image generation order');
        sessionStorage.setItem('mock-generations',String(Number(sessionStorage.getItem('mock-generations'))+1));
        const canvas=document.createElement('canvas');canvas.width=64;canvas.height=32;
        canvas.getContext('2d').fillRect(1,1,20,10);
        return {model:proAvailable?'nano_banana_pro':'gpt-image-2',stage:'ui-mock',alt:'화면 시안',dataUrl:canvas.toDataURL(proAvailable?'image/png':'image/jpeg')};
      }
      if(fixtureMode==='ui-mock-pro'&&name==='specialist'&&data.inspectUIMock){
        sessionStorage.setItem('mock-inspections',String(Number(sessionStorage.getItem('mock-inspections'))+1));
        return {roleId:'bora',uiMockRules:{digest:data.uiMockReference.digest,referenceWidth:1280,observations:['제목 아래 버튼이 있습니다.'],estimates:{insetLeftPx:24,insetRightPx:24,photoAspect:null,titlePx:32,buttonHeightPx:48,sectionGapPx:16},palette:['#334455'],uncertainties:['글꼴 종류']},usage:{model:'gpt-6.2-sol',inputTokens:120,outputTokens:40}};
      }
      if(generatedMock&&name==='build'){
        fixture.referenceSent=data.phase==='final'&&OfficeUIMock.valid(data.uiMockReference);
        if(fixtureMode==='ui-mock-pro'&&data.uiMockRules?.digest!==data.uiMockReference.digest)throw Error('Extracted design rules missing');
        if(!fixture.referenceSent)throw Error('Generated UI reference missing');
        if(['ui-mock-auto','ui-mock-pro'].includes(fixtureMode)&&!sessionStorage.getItem('build-started')){
          sessionStorage.setItem('build-started','1');await new Promise(()=>{});
        }
        if(fixtureMode==='ui-mock-pro')return {html:html('시안에서 읽은 규칙을 쓴 화면'),acceptanceTests:[],usedUIMockReference:true,uiMockRulesDigest:data.uiMockRules.digest};
      }
      const last=data.stageRequests?.at(-1), state=await record();
      fixture.calls.push({name,stage:last?.stage,text:last?.text,designId:data.design?.id,handoffStage:data.handoffStage,durable:state.stageRequests?.find(r=>r.text===last?.text)?.state,
        ...(fixtureMode==='version'?{id:data.projectId,revision:data.appRevision,source:data.html,plan:data.spec.description,storedHtml:state.generatedHtml}:{}),
        capture:data.screenCaptureId,captureOnly:data.captureOnly,previous:data.previousFindings?.length,lookChecks:data.checks?.filter(row=>row.label==='화면 캡처 검토').length||undefined});
      if(specialists){
        if(name==='specialist')return {worker:'specialist',roleId:data.roleId,purpose:data.purpose,deliverable:'입력과 결과 화면을 검토했습니다.',recommendations:['저장된 기록을 목록에 표시하세요.'],usage:{id:'fixture-'+data.roleId,model:'gpt-6.2-sol'}};
        if(name==='build')fixture.forwarded=data.specialistAdvice;
      }
      if(imageFixture){
        if(JSON.stringify(data).includes('data:image/jpeg'))throw Error('Provider received stored image bytes');
        if(name==='design-image'){
          if(JSON.stringify(Object.keys(data).sort())!==JSON.stringify(['brief','instruction','layout','palette','projectName','screen','stage']))throw Error('Unexpected image input');
          if(fixture.fail)throw Error('테스트 이미지 생성 보류');
          const canvas=document.createElement('canvas');canvas.width=32;canvas.height=16;
          const brush=canvas.getContext('2d');brush.fillStyle=data.stage==='wireframe'?'#ccc':'#547ee5';brush.fillRect(0,0,32,16);
          return {model:'gpt-image-2',stage:data.stage,alt:'테스트 여행 사진',dataUrl:canvas.toDataURL('image/jpeg')};
        }
      }
      if(supervised){
        sessionStorage.setItem('fixture-calls',JSON.stringify(fixture.calls));
        if(name==='look'){
          // The screen arrives whole, as the launcher needs it to take a picture.
          if(!data.html.startsWith('<!doctype html')||data.target!=='web'||!data.spec.screens.length)throw Error('Unexpected capture request');
          if(data.captureOnly)return {captureId:'capture-only',captures:['첫 화면']};
          const first=fixture.calls.filter(call=>call.name==='look').length===1;
          return {worker:'visual-review',captureId:first?'capture-1':'capture-2',captures:['첫 화면'],summary:first?'버튼 글자가 잘려 보입니다.':'정돈된 화면입니다.',
            findings:first?[{screen:'첫 화면',problem:'버튼 글자가 오른쪽에서 잘립니다.',fix:'버튼 너비를 넓히세요.'}]:[],usage:{id:'look-'+fixture.calls.length,model:'gpt-6.2-sol',inputTokens:100,outputTokens:20}};
        }
        if(name==='build' && ['supervisor-layout','supervisor-look'].includes(fixtureMode)){
          const attempt=fixture.calls.filter(call=>call.name==='build').length,look=fixtureMode==='supervisor-look';
          const css=OfficeDesignLibrary.compositionCSS('grid',16)+(attempt===2&&!look?'@media(min-width:640px){[data-mo-region="collection"]{display:block!important}}':'');
          return {worker:'implementation',composition:{version:1,layout:'grid',id:attempt===1&&!look?1:0},
            html:'<!doctype html><html lang="ko"><head><title>동네책방</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main data-office-screen="0" data-mo-composition="grid"><section data-mo-region="lead"><h1>목록</h1><button id="show">책 정보 보기</button></section><section data-mo-region="collection"><article id="info">신간 안내</article><article>이달의 책'+(look?' '+attempt:'')+'</article></section></main><script>document.getElementById("show").onclick=()=>document.getElementById("info").textContent="선택한 책의 정보";</script></body></html>',
            acceptanceTests:[{label:'책 정보 열기',steps:[{action:'click',selector:'#show'},{action:'assertText',selector:'#info',value:'선택한 책의 정보'}]}]};
        }
        if(name==='build')return {worker:'prototype',html:'<!doctype html><html lang="ko"><head><title>책장</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>main{display:grid;gap:12px}button{min-height:48px}</style></head><body><main><section data-office-screen="0"><h1>목록</h1><button id="show">상세로</button></section><section data-office-screen="1"><h2>상세</h2><p id="info">책을 고르세요.</p></section></main><script>document.getElementById("show").onclick=()=>document.getElementById("info").textContent="책 제목을 확인했습니다.";</script></body></html>',
          acceptanceTests:[{label:'책 상세 확인',steps:[{action:'click',selector:'#show',value:''},{action:'assertText',selector:'#info',value:'책 제목을 확인했습니다.'}]}]};
        if(name==='supervise'){
          if(fixtureMode==='supervisor-retry' && fixture.calls.filter(call=>call.name==='supervise').length===1)
            throw Object.assign(new Error('감독 점검 통신 중단'),{code:'codex_network'});
          if(fixtureMode==='supervisor-hold')return {worker:'supervisor',passed:false,summary:'감독이 검토를 보류했습니다.',findings:['목록에서 책 정보를 더 확인해야 합니다.']};
          return {worker:'supervisor',passed:true,summary:'사용자 동선 인계를 확인했습니다.',findings:[]};
        }
      }
      if(fixture.hold){fixture.waiting=true;await new Promise(resolve=>{fixture.resume=resolve;});fixture.waiting=false;fixture.hold=false;}
      if(fixture.fail||fixture.failAt===name)throw Error('검증용 모델 실패');
      if(fixtureMode==='interrupted-repair'){
        if(name==='review' && data.html.includes('기존 최종본'))return {blockers:['저장 확인 필요']};
        if(name==='build' && !sessionStorage.getItem('repair-interrupted')){
          sessionStorage.setItem('repair-interrupted','1');throw new TypeError('Failed to fetch');
        }
      }
      if(name==='plan')return {spec:{...spec,description:'반영 '+(last?.text||''),features:['도서 추가','분류 '+(last?.text?.length||0)],screens:['도서','상세 '+(last?.text?.length||0)]},questions:[],recommendations:{wireLayout:1}};
      if(name==='build')return {html:html('생성 '+fixture.calls.length+' '+data.phase+' '+(last?.text?.length||0)),acceptanceTests:[]};
      if(name==='review')return {verified:true,summary:'검수 완료',sources:[{url:'https://vercel.com/docs',title:'공식 문서'}],blockers:[]};
      throw Error(name);
    }
  };
  if(visualFixture)Object.assign(OfficeConnection.workspace,{visualAssetsVersion:1,uiMockProviderVersion:1,higgsfieldImageAvailable:true});
  if(!supervised)window.OfficeEngine={...OfficeEngine,verifyArtifact:async()=>({checks:[]}),checks:()=>[{ok:true,label:'검사',detail:'완료'}]};
  window.OfficeNotifications={async completed(event){const p=await record();fixture.notices.push({event,stage:p.stage,revision:p.revision});}};
  if(fixtureMode==='version')window.OfficeProjectDeploy={...window.OfficeProjectDeploy,async onRelease(p){
    const saved=await record();
    fixture.release={id:p.id,html:p.generatedHtml,savedHtml:saved.generatedHtml,applied:saved.stageRequests.at(-1).state};
  }};
}
(async()=>{
  const view=(await fs.readFile(path.join(root,'views','studio.html'),'utf8'))
    .replace('<script defer src="/connection.js"></script>','')
    .replace('<script defer src="/studio.js">','<script defer src="/fixtures.js"></script><script defer src="/studio.js">');
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost'), pathname=decodeURIComponent(url.pathname);
      if(pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(view);}
      if(pathname==='/fixtures.js'){res.setHeader('Content-Type','text/javascript');return res.end('('+fixtures.toString()+')()');}
      const dir=path.join(root,'dist'), file=path.resolve(dir,'.'+pathname);
      if(!file.startsWith(dir+path.sep))throw Error();
      const body=await fs.readFile(file);
      const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge',headless:true});
    const url='http://127.0.0.1:'+server.address().port+'/#project/'+projectId;
    const setup=async mode=>{
      const context=await browser.newContext();
      await context.addInitScript(m=>window.fixtureMode=m,mode);
      if(process.env.ARTWORK_SCREENSHOTS&&mode==='visual-home')await context.addInitScript(()=>window.captureArtwork=true);
      const page=await context.newPage();page.setDefaultTimeout(6500);
      page.on('pageerror',e=>console.error('Browser:',e.message));
      await page.goto(url);await page.locator('.stage-edits').waitFor();
      return {context,page};
    };
    async function fill(page,text){
      await page.getByLabel('변경할 내용').fill(text);
      await page.locator('.stage-edits button[type=submit]').click();
    }
    const state=page=>page.evaluate(()=>record());
    async function until(check) {
      const deadline=Date.now()+12000;
      while(Date.now()<deadline){if(await check())return;await new Promise(r=>setTimeout(r,40));}
      throw Error('저장 결과를 기다리는 시간이 지났습니다.');
    }
    async function waitRow(page,txt,value){
      await until(async()=>(await state(page)).stageRequests?.some(r=>r.text===txt&&r.state===value));
    }
    {
      const {context,page}=await setup('version'),old=await state(page),request='기존 책에 완독 표시를 추가해 주세요.';
      await page.getByRole('button',{name:'새 버전 만들기'}).waitFor();
      await page.evaluate(()=>fixture.failAt='review');
      await fill(page,request);await waitRow(page,request,'failed');
      const failed=await state(page);
      assert.equal(failed.stage,5);assert.equal(failed.generatedHtml,old.generatedHtml);
      assert.deepEqual(failed.generatedSpec,old.generatedSpec);assert.deepEqual(failed.research,old.research);
      assert.equal(failed.stageRequests.at(-1).newVersion,true);assert.equal(await page.evaluate(()=>fixture.release),undefined);
      await page.reload();await page.getByRole('button',{name:'다시 반영'}).click();
      await waitRow(page,request,'applied');await until(()=>page.evaluate(()=>Boolean(fixture.release)));
      const updated=await state(page),{calls,release}=await page.evaluate(()=>fixture);
      assert.deepEqual(calls.map(call=>call.name),['plan','build','review']);
      assert.ok(calls.every(call=>call.durable==='pending'&&call.id===old.id&&call.revision&&call.storedHtml===old.generatedHtml));
      assert.equal(calls[0].source,old.generatedHtml);assert.equal(calls[0].plan,old.generatedSpec.description);
      assert.equal(calls[1].source,old.generatedHtml);assert.equal(calls[1].plan,updated.generatedSpec.description);
      assert.equal(calls[2].source,updated.generatedHtml);
      assert.deepEqual(release,{id:old.id,html:updated.generatedHtml,savedHtml:updated.generatedHtml,applied:'applied'});
      assert.equal(updated.stage,5);assert.equal(updated.id,old.id);assert.equal(updated.figmaUrl,old.figmaUrl);
      assert.deepEqual(updated.answers,old.answers);assert.deepEqual(updated.generatedQuestions,old.generatedQuestions);
      assert.equal(updated.previousArtifact.generatedHtml,old.generatedHtml);assert.deepEqual(updated.previousArtifact.generatedSpec,old.generatedSpec);
      assert.equal(updated.prototypeHtml,old.prototypeHtml);assert.equal(updated.research.verified,true);
      await context.close();
      if(process.argv.includes('--version-only')){console.log('Completed app version, failed review, retry, and deployment handoff passed.');return;}
    }
    for(const mode of ['visual-guided','visual-auto']){
      const {context,page}=await setup(mode),panel=page.locator('[data-visual-panel]');
      async function artworkButton(selector){
        const button=panel.locator(selector);
        if(!await button.isVisible())await panel.locator('[data-visual-items] summary').click();
        await button.click();
      }
      const calls=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('visual-calls')||'[]'));
      if(mode==='visual-guided'){
        await page.locator('[data-act=advance]').click();
        await until(async()=>(await state(page)).errorCode==='visual_assets_waiting');
        assert.equal((await calls()).length,0);
        await artworkButton('[data-slot="art-0"]');
        await until(async()=>(await state(page)).imageAttempts?.['visual-art-0']?.status==='interrupted');
        await page.reload();await artworkButton('[data-slot="art-0"]');
        await until(async()=>Boolean((await state(page)).visualAssetFiles?.['art-0']));
        const attempts=await calls();assert.equal(attempts[0].operationId,attempts[1].operationId);assert.equal(attempts[1].resume,true);
        await artworkButton('[data-act=visual-batch]');
        await until(async()=>Object.keys((await state(page)).visualAssetFiles||{}).length===7);
        await artworkButton('[data-slot="art-1"]');
        await until(async()=>(await calls()).length===9);
        await page.locator('[data-act=advance]').click();
        await until(async()=>(await state(page)).stage===4);
        const restored=await page.evaluate(async()=>{
          const source=await record(),file=await OfficeProjectFiles.exportProject(source.id,store);
          const p=await OfficeProjectFiles.importProject(file.blob,store);
          return [Object.keys(p.visualAssetFiles).length,p.visualAssetsVersion,p.visualAssetApproval||null];
        });
        assert.deepEqual(restored,[7,1,null]);
        const activeKey=(await state(page)).visualAssetFiles['art-0'].designKey;
        await page.locator('[data-act=step][data-step="3"]').click();
        await page.locator('.design[data-index="1"]').click();
        await artworkButton('[data-act=visual-batch]');
        await until(async()=>Object.keys((await state(page)).visualAssetDraftFiles||{}).length===6);
        assert.equal((await state(page)).visualAssetFiles['art-0'].designKey,activeKey);
        await artworkButton('[data-act=visual-batch]');
        await until(async()=>Object.keys((await state(page)).visualAssetDraftFiles||{}).length===7);
        await page.locator('[data-act=apply-design]').click();
        await until(async()=>{const p=await state(page),failed=p.stageRequests?.find(r=>r.state==='failed');if(failed)throw Error(failed.error);return p.designIndex===1&&p.stageRequests?.some(r=>r.state==='applied');});
        assert.notEqual((await state(page)).visualAssetFiles['art-0'].designKey,activeKey);
      }else{
        await until(async()=>(await state(page)).errorCode==='visual_assets_waiting');
        assert.equal((await calls()).length,6);
        await page.reload();await artworkButton('[data-act=visual-batch]');
        await until(async()=>(await state(page)).stage===5);
        assert.equal((await calls()).length,7);
      }
      await context.close();
    }
    {
      const {context,page}=await setup('visual-home');
      await page.locator('a.company').click();
      await page.locator('#brief').fill('책방마다 고유한 그림이 있는 독서 앱');
      assert.equal(await page.locator('#visual-workflow,.ui-mock-picker,[data-visual-panel],.mo-figma-link').count(),0);
      if(process.env.ARTWORK_SCREENSHOTS)await page.locator('#brief-form').screenshot({path:path.join(process.env.ARTWORK_SCREENSHOTS,'idea-form.png')});
      await page.locator('#brief-form button[type=submit]').click();
      const modelPanel=page.locator('[data-visual-panel]');
      await modelPanel.getByRole('button',{name:'이 설정으로 제작 계속'}).waitFor();
      await until(()=>page.evaluate(async()=>{const id=location.hash.split('/')[1];return id&&(await store.decode(await store.read(id))).errorCode==='visual_assets_waiting';}));
      assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('visual-calls')||'[]').length),0);
      await modelPanel.locator('[data-visual-provider]').selectOption('higgsfield');
      await modelPanel.locator('[data-visual-limit]').selectOption('48');
      await modelPanel.locator('[data-remember-design]').check();
      if(process.env.ARTWORK_SCREENSHOTS)await modelPanel.screenshot({path:path.join(process.env.ARTWORK_SCREENSHOTS,'design-stage-image-settings.png')});
      await modelPanel.locator('[data-act=authorize-artwork]').click();
      await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('visual-calls')||'[]').some(r=>r.asset==='art-2'));
      const progress=page.locator('[data-artwork-progress]');
      await progress.getByText('2 / 7장 저장').waitFor();
      if(process.env.ARTWORK_SCREENSHOTS){
        await page.setViewportSize({width:1366,height:960});
        await page.locator('[data-workflow-history]').screenshot({path:path.join(process.env.ARTWORK_SCREENSHOTS,'rules-first-workflow-running.png')});
      }
      await page.reload();
      await until(()=>page.evaluate(async()=>{const id=location.hash.split('/')[1];return window.store?.db&&id&&(await store.decode(await store.read(id))).stage===5;}));
      await progress.getByText('7 / 7장 저장').waitFor();
      if(process.env.ARTWORK_SCREENSHOTS)await page.locator('[data-workflow-history]').screenshot({path:path.join(process.env.ARTWORK_SCREENSHOTS,'rules-first-workflow-complete.png')});
      const result=await page.evaluate(async()=>{
        const p=await store.decode(await store.read(location.hash.split('/')[1]));
        const root=new DOMParser().parseFromString(OfficeEngine.renderArtifact(p),'text/html');
        const images=root.querySelectorAll('img[data-mo-asset]');
        if(images.length!==7)throw Error('Missing final app artwork');
        await Promise.all([...images].map(async img=>{const image=new Image();image.src=img.src;await image.decode();if(!image.naturalWidth)throw Error('Image did not decode');}));
        return {calls:JSON.parse(sessionStorage.getItem('visual-calls')),stage:p.stage,error:p.error,order:p.uiMockOrder,mock:OfficeUIMock.valid(p.uiMockReference),n:Object.keys(p.visualAssetFiles).length,ready:p.visualAssetApproval.remaining};
      });
      assert.deepEqual([result.order,result.mock,result.n,result.ready],['rules-first',true,7,0],JSON.stringify(result));
      assert.equal(result.calls.filter(r=>!r.resume).length,8);
      assert.equal(result.calls.filter(r=>r.asset==='ui-mock').length,1);
      assert.deepEqual(result.calls.filter(r=>r.asset==='art-2').map(r=>r.resume),[false,true]);
      assert.equal(new Set(result.calls.filter(r=>r.asset==='art-2').map(r=>r.operationId)).size,1);
      assert.deepEqual(await page.evaluate(()=>OfficeProjectVisuals.defaults(OfficeConnection.workspace)),{provider:'higgsfield',limit:48,mock:true});
      assert.equal(await page.evaluate(()=>OfficeProjectVisuals.defaults({subject:'B'.repeat(43)})),null);
      await page.locator('a.company').click();await page.locator('#brief').fill('두 번째 자동 독서 앱');
      await page.locator('#brief-form button[type=submit]').click();
      await until(()=>page.evaluate(async()=>{const id=location.hash.split('/')[1];if(!id)return false;const row=await store.read(id);if(!row)return false;const p=await store.decode(row);return p.brief==='두 번째 자동 독서 앱'&&p.visualAssetApproval?.provider==='higgsfield'&&p.automaticUIMock;}));
      await context.close();
    }
    if(process.argv.includes('--visual-only')){console.log('Passed full rules-first flow from home, one mock + seven assets, bounded consent, reload recovery, individual regeneration and restored backup in real Chromium.');return;}
    const active=await setup('select'), activePage=active.page;
    const checked=page=>page.locator('.design-grid [role=radio][aria-checked=true]');
    const firstChoice=activePage.getByRole('radiogroup',{name:'디자인 후보'}).getByRole('radio').first();
    assert.equal(await firstChoice.getAttribute('aria-checked'),'true');
    assert.match(await firstChoice.innerText(),/플로우/);
    assert.equal(await checked(activePage).getAttribute('data-index'),'4');
    await activePage.locator('#project-board .board-frame:visible iframe').contentFrame().locator('[data-mo-composition="focus"]').waitFor();
    await activePage.getByRole('button',{name:'다른 5개 보기'}).click();
    assert.match(await firstChoice.innerText(),/플로우/);
    assert.equal(await firstChoice.getAttribute('data-index'),'8');
    assert.equal(await checked(activePage).count(),0);
    // A vault refresh may replace the in-memory project while someone browses a later batch.
    await activePage.evaluate(async()=>{
      const updated=await window.record();
      updated.name='동네책방 새 기록';
      await window.store.save(updated);
      window.dispatchEvent(new Event('focus'));
    });
    await activePage.getByRole('heading',{name:'동네책방 새 기록',exact:true}).waitFor();
    assert.equal(await firstChoice.getAttribute('data-index'),'8');
    await activePage.getByRole('button',{name:'선택한 후보 보기'}).click();
    await activePage.setViewportSize({width:1440,height:960});
    const layouts=['grid','editorial','index','sidebar','focus'];
    const selectedPreview=activePage.locator('#project-board .board-frame:visible iframe').contentFrame();
    const geometries=new Set();
    for(const [id,layout] of layouts.entries()){
      await activePage.locator('.design[data-index="'+id+'"]').click();
      const root=selectedPreview.locator('[data-mo-composition="'+layout+'"]');
      await root.waitFor();
      const geometry=await root.evaluate(el=>{
        const outer=el.getBoundingClientRect();
        const relative=node=>{
          const box=node.getBoundingClientRect();
          return [box.x-outer.x,box.y-outer.y,box.width,box.height].map(n=>Math.round(n/8));
        };
        const lead=el.querySelector(':scope > [data-mo-region="lead"]');
        const collection=el.querySelector(':scope > [data-mo-region="collection"]');
        if(!lead||!collection||![lead,collection].every(node=>node.offsetWidth>0 && node.offsetHeight>0))return null;
        return [relative(lead),relative(collection)];
      });
      assert.ok(geometry,'Both content regions render for '+layout);
      geometries.add(JSON.stringify(geometry));
      assert.equal(await checked(activePage).getAttribute('data-index'),String(id));
      assert.equal((await state(activePage)).generatedHtml,(await state(activePage)).prototypeHtml);
      assert.ok(!(await root.textContent()).includes('승인된 기능 초안'),'Design panel should show the chosen candidate rather than an older screen');
    }
    assert.equal(geometries.size,5,'Five options must lay out the same content differently with a fixed palette and library');
    if(process.env.CANDIDATE_SCREENSHOT_DIR){
      await activePage.locator('.design-grid').evaluate(el=>el.scrollIntoView({block:'center'}));
      await activePage.screenshot({path:path.join(process.env.CANDIDATE_SCREENSHOT_DIR,'mo-design-candidates-desktop.png'),animations:'disabled'});
    }
    await activePage.setViewportSize({width:390,height:844});
    const boardToggle=activePage.locator('[data-act="toggle-board"]');
    if(await boardToggle.getAttribute('aria-expanded')==='true')await boardToggle.click();
    await activePage.locator('.design[data-index="3"] .design-thumb-space').click();
    assert.equal(await boardToggle.getAttribute('aria-expanded'),'true','Selecting a design should reveal the preview on a phone');
    await selectedPreview.locator('[data-mo-composition="sidebar"]').waitFor();
    const picker=activePage.getByRole('combobox',{name:'디자인 후보',exact:true});
    assert.equal(await picker.inputValue(),'3');
    await picker.selectOption('1');
    await selectedPreview.locator('[data-mo-composition="editorial"]').waitFor();
    assert.equal(await checked(activePage).getAttribute('data-index'),'1');
    assert.ok(await activePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.CANDIDATE_SCREENSHOT_DIR){
      await activePage.locator('.design-grid').screenshot({path:path.join(process.env.CANDIDATE_SCREENSHOT_DIR,'mo-design-candidates-mobile.png'),animations:'disabled'});
    }
    await activePage.setViewportSize({width:1440,height:960});
    await activePage.locator('.design[data-index="0"]').click();
    await until(async()=>(await state(activePage)).designIndex===0);
    await activePage.evaluate(()=>fixture.delayBackup=true);
    await activePage.locator('.design[data-index="1"]').click();
    await activePage.waitForFunction(()=>typeof fixture.finishBackup==='function');
    await checked(activePage).press('ArrowRight');
    assert.equal(await checked(activePage).getAttribute('data-index'),'2');
    assert.equal(await checked(activePage).count(),1);
    assert.ok(await checked(activePage).evaluate(el=>document.activeElement===el));
    await activePage.evaluate(()=>fixture.finishBackup());
    await until(async()=>(await state(activePage)).designIndex===2);
    await activePage.reload();await checked(activePage).waitFor();
    assert.equal(await checked(activePage).getAttribute('data-index'),'2');
    await selectedPreview.locator('[data-mo-composition="index"]').waitFor();
    await activePage.evaluate(id=>{location.hash='board/'+id;},projectId);
    await picker.selectOption('3');
    await until(async()=>(await state(activePage)).designIndex===3);
    await activePage.locator('.board-workspace .board-frame iframe').first().contentFrame().locator('[data-mo-composition="sidebar"]').waitFor();
    await activePage.locator('.board-heading a').click();
    assert.equal(await checked(activePage).getAttribute('data-index'),'3');
    const fonts=activePage.locator('.project-fonts');
    assert.equal(await fonts.getByRole('radio').count(),4);
    await fonts.getByRole('radio',{name:'고운바탕'}).check();
    await until(async()=>(await state(activePage)).fontId==='gowunbatang');
    const sample=activePage.locator('.stage-kit iframe').contentFrame().locator('body');
    await until(async()=>sample.evaluate(async body=>{
      await document.fonts.ready;
      return getComputedStyle(body).fontFamily.includes('Gowun Batang') && [...document.fonts].some(f=>f.family.includes('Gowun Batang')&&f.status==='loaded');
    }).catch(error=>{if(/Execution context was destroyed|Frame was detached/.test(error.message))return false;throw error;}));
    await activePage.reload();await fonts.waitFor();assert.ok(await fonts.getByRole('radio',{name:'고운바탕'}).isChecked());
    await fonts.getByRole('radio',{name:'시안 기본 글꼴'}).check();await until(async()=>!(await state(activePage)).fontId);
    await active.context.close();
    const mock=await setup('ui-mock'),mockPage=mock.page;
    await mockPage.locator('.ui-mock-picker summary').click();
    await mockPage.getByRole('button',{name:'Nano Banana Pro 프롬프트 보기'}).click();
    const briefField=mockPage.getByLabel('이 프로젝트의 UI 프롬프트');
    assert.match(await briefField.inputValue(),/독서실/);assert.match(await briefField.inputValue(),/12-column/);
    assert.equal(await mockPage.getByRole('button',{name:'Nano Banana Pro로 UI 시안 만들기'}).isDisabled(),true);
    await mock.context.grantPermissions(['clipboard-read','clipboard-write']);
    await mockPage.getByRole('button',{name:'프롬프트 복사'}).click();
    assert.equal((await mockPage.evaluate(()=>navigator.clipboard.readText())).replaceAll('\r\n','\n'),await briefField.inputValue());
    const upload=mockPage.getByLabel('시안 파일 · PNG, JPEG');
    const file=await mockPage.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=900;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#edddca';ctx.fillRect(0,0,1800,900);ctx.fillStyle='#333';ctx.fillRect(60,70,320,400);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const attach=async()=>upload.setInputFiles({name:'mock.png',mimeType:'image/png',buffer:Buffer.from(file,'base64')});
    await attach();
    await until(async()=>(await state(mockPage)).uiMockReference?.width===1600);
    await mockPage.reload();await mockPage.getByAltText('프로젝트에 첨부한 UI 시안').waitFor();
    await mockPage.getByRole('button',{name:'시안 제거'}).click();
    await until(async()=>!(await state(mockPage)).uiMockReference);
    await attach();await mockPage.getByAltText('프로젝트에 첨부한 UI 시안').waitFor();
    await mockPage.locator('[data-act="advance"]').click();
    await until(async()=>await mockPage.evaluate(()=>fixture.referenceSent===true));
    await mock.context.close();
    const generated=await setup('ui-mock-generated');
    await generated.page.locator('.ui-mock-picker summary').click();
    await generated.page.getByRole('button',{name:'GPT Image로 UI 시안 만들기'}).click();
    await until(async()=>(await state(generated.page)).imageAttempts?.['ui-mock']?.status==='saved');
    await generated.page.reload();await generated.page.getByAltText('프로젝트에 첨부한 UI 시안').waitFor();
    await generated.page.locator('[data-act="advance"]').click();
    await until(async()=>generated.page.evaluate(()=>fixture.referenceSent===true));
    assert.equal(await generated.page.evaluate(()=>sessionStorage.getItem('mock-generations')),'1');
    await generated.context.close();
    const generatedAuto=await setup('ui-mock-auto');
    await until(async()=>generatedAuto.page.evaluate(()=>sessionStorage.getItem('build-started')==='1'));
    assert.equal((await state(generatedAuto.page)).imageAttempts['ui-mock'].status,'saved');
    await generatedAuto.page.reload();
    await until(async()=>generatedAuto.page.evaluate(()=>fixture.referenceSent===true));
    await until(async()=>(await state(generatedAuto.page)).stage>=4);
    assert.equal(await generatedAuto.page.evaluate(()=>sessionStorage.getItem('mock-generations')),'1');
    await generatedAuto.context.close();
    const pro=await setup('ui-mock-pro');
    await until(async()=>pro.page.evaluate(()=>sessionStorage.getItem('build-started')==='1'));
    assert.equal((await state(pro.page)).imageAttempts['ui-mock'].request.provider,'higgsfield');
    await pro.page.reload();
    await until(async()=>pro.page.evaluate(()=>fixture.referenceSent===true));
    await until(async()=>(await state(pro.page)).stage>=4);
    assert.equal(await pro.page.evaluate(()=>sessionStorage.getItem('mock-generations')),'1');
    assert.equal(await pro.page.evaluate(()=>sessionStorage.getItem('mock-inspections')),'1');
    assert.equal((await state(pro.page)).uiMockRules.estimates.titlePx,32);
    assert((await state(pro.page)).workflowHistory.some(row=>row.title.includes('시안에서 규칙 읽기')&&row.state==='done'));
    assert((await state(pro.page)).workflowHistory.some(row=>row.title.includes('Nano Banana Pro')&&row.state==='done'));
    await pro.context.close();
    const openWireTeam=async page=>{
      const fold=page.locator('[data-wire-section="team"]');
      if(!await fold.evaluate(el=>el.open))await fold.locator(':scope > summary').click();
    };
    const actual=await setup('specialist-demo'),activePanel=actual.page.locator('.specialist-panel');
    await openWireTeam(actual.page);
    assert.equal(await activePanel.locator('[data-specialist-role] option').count(),15);
    await activePanel.getByLabel('호출할 직무').selectOption('sol');
    await activePanel.getByLabel('맡길 일').fill('기록 입력 검토');
    await activePanel.getByRole('button',{name:'전문가 호출'}).click();
    await until(async()=>(await state(actual.page)).specialistRuns?.some(r=>r.roleId==='sol'&&r.status==='done'));
    await activePanel.getByText('기록 입력 검토').waitFor();
    await actual.page.locator('[data-act="advance"]').click();
    await until(async()=>(await state(actual.page)).stage===2);
    assert.deepEqual((await actual.page.evaluate(()=>fixture.forwarded.map(a=>a.roleId))).sort(),['rumi','sol']);
    assert.equal((await state(actual.page)).modelUsage.filter(r=>r.kind==='specialist').length,2);
    await actual.context.close();
    const held=await setup('supervisor-hold');
    await held.page.locator('[data-act="advance"]').click();
    await until(async()=>Boolean((await state(held.page)).error));
    assert.equal((await state(held.page)).stage,1,'A supervisor hold must keep the project on the reviewed stage');
    await openWireTeam(held.page);
    await held.page.locator('.work-supervision').getByText(/목록에서 책 정보를 더 확인해야 합니다/).waitFor();
    assert.ok(await held.page.locator('[data-step="2"]').isDisabled());
    assert.equal(await held.page.evaluate(()=>fixture.notices.length),0);
    if(process.env.CANDIDATE_SCREENSHOT_DIR){
      await held.page.setViewportSize({width:1440,height:960});
      await held.page.locator('.work-supervision').scrollIntoViewIfNeeded();
      await held.page.screenshot({path:path.join(process.env.CANDIDATE_SCREENSHOT_DIR,'mo-supervisor-hold.png'),animations:'disabled'});
    }
    await held.context.close();
    const retry=await setup('supervisor-retry');
    await retry.page.locator('[data-act="advance"]').click();
    await until(async()=>Boolean((await state(retry.page)).error));
    assert.equal((await state(retry.page)).stage,1);
    await retry.page.reload();
    await retry.page.locator('[data-act="retry"]').click();
    await until(async()=>(await state(retry.page)).stage===2);
    const supervisedCalls=await retry.page.evaluate(()=>fixture.calls);
    assert.deepEqual(supervisedCalls.map(call=>call.name),['build','supervise','supervise'],'A supervisor retry must reuse the completed worker output');
    assert.ok(supervisedCalls.filter(call=>call.name==='supervise').every(call=>call.handoffStage===1));
    await retry.page.locator('[data-step="1"]').click();
    await openWireTeam(retry.page);
    await retry.page.locator('.work-supervision').getByText(/사용자 동선 인계를 확인했습니다/).waitFor();
    await retry.context.close();
    const layout=await setup('supervisor-layout');
    await layout.page.locator('[data-act="advance"]').click();
    await until(async()=>Boolean((await state(layout.page)).error));
    const wrongCandidate=await state(layout.page);
    assert.equal(wrongCandidate.stage,3);
    assert.match(wrongCandidate.error,/다른 디자인/);
    await layout.page.locator('[data-act="retry"]').click();
    await until(async()=>(await state(layout.page)).agentReviews?.[3]?.status==='blocked');
    const wrongLayout=await state(layout.page);
    const layoutChecks=p=>p.browserReview.checks.filter(c=>c.label.startsWith('후보 레이아웃')).map(c=>[c.label,c.ok]);
    assert.deepEqual(layoutChecks(wrongLayout),[['후보 레이아웃 · 모바일',true],['후보 레이아웃 · 데스크톱',false]]);
    assert.equal(wrongLayout.agentReviews[3].source,'browser');
    await layout.page.locator('.work-supervision').getByText(/후보 레이아웃 · 데스크톱/).waitFor();
    await layout.page.locator('[data-act="retry"]').click();
    await until(async()=>(await state(layout.page)).stage===4);
    const repaired=await state(layout.page);
    assert.deepEqual(layoutChecks(repaired),[['후보 레이아웃 · 모바일',true],['후보 레이아웃 · 데스크톱',true]]);
    assert.equal(repaired.agentReviews[3].status,'passed');
    assert.deepEqual(await layout.page.evaluate(()=>fixture.calls.map(c=>c.name)),['build','build','build','supervise']);
    await layout.context.close();
    // The finished design is photographed and reviewed; a finding goes back to the builder with the picture, then the repaired screen is reviewed again.
    const looked=await setup('supervisor-look');
    await looked.page.locator('[data-act="advance"]').click();
    await until(async()=>(await state(looked.page)).stage===4);
    const lookCalls=await looked.page.evaluate(()=>fixture.calls);
    assert.deepEqual(lookCalls.map(call=>call.name),['build','look','build','look','supervise']);
    assert.equal(lookCalls[2].capture,'capture-1');assert.equal(lookCalls[2].lookChecks,1);
    assert.equal(lookCalls[1].previous,undefined);assert.equal(lookCalls[3].previous,1);
    assert.equal(lookCalls[4].capture,'capture-2','The supervisor is shown the picture of the screen it judges');
    const reviewed=await state(looked.page);
    assert.equal(reviewed.visualReview.rounds,1);assert.deepEqual(reviewed.visualReview.findings,[]);
    assert.match(reviewed.generatedHtml,/이달의 책 2/);
    assert.equal(reviewed.log.filter(row=>row.title==='화면 캡처 검토').length,2);
    assert.equal(reviewed.agentReviews[3].status,'passed');
    await looked.context.close();
    const pictured=await setup('images-guided'),imagePage=pictured.page;
    await imagePage.locator('[data-image-instruction]').fill('첫 화면 여행 사진');
    await imagePage.locator('[data-act="generate-image"]').click();
    await until(async()=>(await state(imagePage)).imageAttempts?.wireframe?.status==='saved');
    const boardImage=()=>imagePage.locator('#project-board .board-frame:visible iframe').contentFrame().locator('figure[data-mo-generated-image] img');
    await until(async()=>boardImage().evaluate(img=>img.complete&&img.naturalWidth===32));
    await imagePage.locator('[data-act="advance"]').click();await until(async()=>(await state(imagePage)).stage===2);
    await imagePage.locator('[data-act="advance"]').click();await until(async()=>(await state(imagePage)).stage===3);
    await imagePage.locator('[data-act="generate-image"]').click();await until(async()=>(await state(imagePage)).imageAttempts?.design?.status==='saved');
    await imagePage.evaluate(()=>fixture.fail=true);await imagePage.locator('[data-act="generate-image"]').click();
    await until(async()=>(await state(imagePage)).imageAttempts?.design?.status==='failed');
    const previousAsset=(await state(imagePage)).designImages.design.dataUrl;
    await imagePage.reload();await imagePage.locator('.project-image-result').waitFor();
    assert.equal(await imagePage.locator('.project-image-result').getAttribute('src'),previousAsset);
    await imagePage.locator('[data-act="advance"]').click();await until(async()=>(await state(imagePage)).stage===4);
    const exported=await imagePage.evaluate(async()=>{const p=await record();return {html:OfficeEngine.packageFiles(p)['public/index.html'],stored:p.generatedHtml};});
    assert.ok(exported.html.includes(previousAsset));assert.ok(!exported.stored.includes(previousAsset));
    const offline=await pictured.context.newPage();let remoteReads=0;
    await offline.route(/^https?:/,route=>{remoteReads++;return route.abort();});await offline.setContent(exported.html);
    assert.equal(await offline.locator('figure[data-mo-generated-image="design"] img').evaluate(async img=>{await img.decode();return img.naturalWidth;}),32);
    assert.equal(remoteReads,0);await pictured.context.close();
    const imageAuto=await setup('images-auto');
    await until(async()=>(await state(imageAuto.page)).stage===5);
    assert.equal(await imageAuto.page.evaluate(()=>fixture.calls.filter(call=>call.name==='design-image').length),2);
    assert.equal(await imageAuto.page.evaluate(()=>OfficeDesignImages.useful({brief:'내부 지출 승인 대시보드'})),false);
    await imageAuto.context.close();
    const archived=await setup('guided'), archive=archived.page;
    const openDesign=()=>archive.locator('button[data-step="3"]').click();
    await openDesign();
    await archive.getByRole('button',{name:'다른 5개 보기'}).click();
    await archive.locator('.design[data-index="7"]').click();
    await until(async()=>(await state(archive)).designDraft?.designIndex===7);
    const original=await state(archive);
    assert.equal(original.designIndex,0);assert.equal(original.stage,5);
    assert.equal(await archive.evaluate(()=>fixture.calls.length),0);
    await archive.reload();await archive.locator('.stage-edits').waitFor();await openDesign();
    assert.equal(await checked(archive).getAttribute('data-index'),'7');
    await archive.getByRole('button',{name:'선택 변경 취소'}).click();
    await until(async()=>!(await state(archive)).designDraft);
    assert.equal(await checked(archive).getAttribute('data-index'),'0');
    await archive.getByRole('button',{name:'다른 5개 보기'}).click();
    await archive.locator('.design[data-index="7"]').click();
    await archive.locator('.project-fonts').getByRole('radio',{name:'주아'}).check();
    await archive.evaluate(()=>fixture.fail=true);
    await archive.getByRole('button',{name:'선택 변경 반영하고 다시 제작'}).click();
    await until(async()=>(await state(archive)).stageRequests?.at(-1)?.state==='failed');
    assert.equal((await state(archive)).generatedHtml,original.generatedHtml);
    assert.equal((await state(archive)).stage,5);assert.equal((await state(archive)).designIndex,0);
    await archive.evaluate(()=>fixture.fail=false);
    await archive.getByRole('button',{name:'다시 반영'}).click();
    await until(async()=>(await state(archive)).stageRequests.at(-1).state==='applied');
    const rebuilt=await state(archive);
    assert.equal(rebuilt.previousArtifact.generatedHtml,original.generatedHtml);
    assert.equal(rebuilt.previousArtifact.designIndex,0);assert.equal(rebuilt.designIndex,7);
    assert.equal(rebuilt.stage,4);assert.equal(rebuilt.designDraft,null);
    assert.equal(rebuilt.fontId,'jua');assert.ok(!rebuilt.generatedHtml.includes('data:font/woff2;base64,'));
    assert.deepEqual(await archive.evaluate(()=>fixture.calls.filter(c=>c.name==='build').map(c=>c.designId)),[7,7]);
    await archived.context.close();
    const guided=await setup('guided'), p=guided.page;
    const hostile='<img src=x onerror=window.bad=1> 모바일 여백 수정';
    await p.evaluate(()=>fixture.fail=true);
    await fill(p,hostile);await waitRow(p,hostile,'failed');
    assert.equal((await state(p)).stage,5);
    assert.match((await state(p)).generatedHtml,/기존 최종본/);
    assert.equal(await p.locator('.stage-edits li img').count(),0);
    await p.reload();await p.getByRole('button',{name:'다시 반영'}).click();await waitRow(p,hostile,'applied');
    const delivered=await state(p);
    assert.equal(delivered.stage,5);assert.ok(delivered.research.verified);assert.match(delivered.previousArtifact.generatedHtml,/기존 최종본/);
    const calls=await p.evaluate(()=>fixture.calls);
    assert.deepEqual(calls.map(c=>c.name),['plan','build','review']);assert.equal(calls[0].durable,'pending');
    const download=p.waitForEvent('download');await p.getByRole('button',{name:'수정 전 버전 다운로드'}).click();
    assert.equal((await download).suggestedFilename(),'mo-previous-revision.zip');
    for(const stage of [3,2,1,0]){
      await p.locator('[data-act="step"][data-step="'+stage+'"]').click();
      const request='요청 '+stage+' '+('가'.repeat(stage+2));
      await fill(p,request);await waitRow(p,request,'applied');
      const saved=await state(p);assert.equal(saved.stage,stage);
      if(stage>=2){assert.match(saved.generatedHtml,/생성/);assert.equal(saved.research,null);}
      else {assert.equal(saved.generatedHtml,null);assert.equal(saved.wireLayout,1);assert.match(saved.generatedSpec.description,/반영/);}
    }
    assert.equal(await p.evaluate(()=>fixture.notices.length),0);
    assert.ok(await p.evaluate(()=>{
      try {OfficeStageEdits.change(0,'가'.repeat(1201),'test');return false;}catch{}
      try {OfficeStageEdits.change(0,'추가','new')(Array.from({length:50},(_,i)=>({id:''+i})));return false;}catch{return true;}
    }));
    await guided.context.close();
    const recovery=await setup('legacy-network');
    const issue=recovery.page.locator('[data-connection-issue]');
    assert.match(await issue.innerText(),/로컬 네트워크/);
    assert.doesNotMatch(await issue.innerText(),/Failed to fetch/);
    const before=await state(recovery.page);
    assert.equal(before.stage,4);assert.equal(await recovery.page.locator('.delivery').count(),0);
    const guide=recovery.page.locator('.store-submission');
    assert.equal(await guide.locator('summary').count(),6);
    await guide.locator('summary').filter({hasText:'계정에 필요한 테스트 마치기'}).click();
    assert.match(await guide.innerText(),/12명 이상이 연속 14일/);
    await recovery.page.evaluate(()=>OfficeLocale.setLang('en'));
    assert.match(await guide.innerText(),/12 testers must stay opted in/);
    await recovery.page.evaluate(()=>OfficeLocale.setLang('ko'));
    const appleGuide=await recovery.page.evaluate(()=>OfficeEngine.storeGuide('ios'));
    assert.equal(appleGuide.steps.length,6);
    assert.ok(appleGuide.steps.some(step=>step.detail.includes('심사를 위해 제출')));
    assert.ok(appleGuide.steps.some(step=>step.commands.includes('npx cap open ios')));
    await issue.getByRole('button',{name:'다시 연결하고 이어가기'}).click();
    await until(async()=>(await state(recovery.page)).stage===5);
    const recovered=await state(recovery.page);
    const readme=await recovery.page.evaluate(p=>OfficeEngine.packageFiles(p)['배포-안내.md'],recovered);
    assert.match(readme,/\.aab/);assert.match(readme,/14151465/);assert.match(readme,/npx cap open android/);
    assert.equal(recovered.generatedHtml,before.generatedHtml);assert.equal(recovered.prototypeHtml,before.prototypeHtml);
    assert.equal(recovered.research.verified,true);
    assert.deepEqual(await recovery.page.evaluate(()=>fixture.calls.map(call=>call.name)),['review']);
    assert.equal(await recovery.page.evaluate(()=>fixture.reconnections),1);
    await recovery.context.close();
    const repair=await setup('interrupted-repair'), repairPage=repair.page;
    await repairPage.getByRole('button',{name:'다시 연결하고 이어가기'}).click();
    await until(async()=>{const p=await state(repairPage);return p.releaseRepair&&p.error;});
    assert.deepEqual(await repairPage.evaluate(()=>fixture.calls.map(call=>call.name)),['review','build']);
    await repairPage.reload();
    await repairPage.getByRole('button',{name:'다시 연결하고 이어가기'}).click();
    await until(async()=>(await state(repairPage)).stage===5);
    assert.deepEqual(await repairPage.evaluate(()=>fixture.calls.map(call=>call.name)),['build','review']);
    assert.equal((await state(repairPage)).releaseRepair,undefined);
    await repair.context.close();
    const automatic=await setup('auto'), a=automatic.page;
    await a.waitForFunction(()=>fixture.waiting);
    const other=await automatic.context.newPage();await other.goto(url);
    await fill(other,'다른 탭의 메모');
    await other.locator('#toast').filter({hasText:/다른 탭/}).waitFor();
    assert.equal(await other.getByLabel('변경할 내용').inputValue(),'다른 탭의 메모');
    await other.close();
    await a.locator('[data-act="step"][data-step="2"]').click();
    const queued='검색 버튼을 하단에 추가';
    await fill(a,queued);await waitRow(a,queued,'pending');
    assert.equal((await state(a)).stage,3);
    assert.match((await state(a)).generatedHtml,/기존 최종본/);
    await a.getByLabel('변경할 내용').fill('보관할 다른 초안');
    await a.locator('[data-act="step"][data-step="1"]').click();await a.locator('[data-act="step"][data-step="2"]').click();
    assert.equal(await a.getByLabel('변경할 내용').inputValue(),'보관할 다른 초안');
    await a.evaluate(()=>fixture.resume());
    await waitRow(a,queued,'applied');
    await until(async()=>(await state(a)).stage===5&&await a.evaluate(()=>fixture.notices.length===1));
    const notices=await a.evaluate(()=>fixture.notices);assert.equal(notices[0].stage,5);
    assert.equal(notices[0].event.revision,notices[0].revision);
    await a.reload();await a.locator('.stage-edits').waitFor();assert.equal(await a.evaluate(()=>fixture.notices.length),0);
    await automatic.context.close();
    const directory=await setup('crew-directory'),crew=directory.page;
    await crew.locator('[data-act="nav"][data-view="team"]').first().click();
    const roleIds=await crew.locator('.crew-card').evaluateAll(nodes=>nodes.map(el=>el.dataset.member));assert.equal(roleIds.length,15);
    const examples=new Set();
    for(const id of roleIds){
      const role=crew.locator('.crew-card[data-member="'+id+'"]');await role.focus();await role.press('Enter');
      await crew.waitForURL('**/#team/'+id);
      assert.equal(await role.getAttribute('aria-pressed'),'true');
      examples.add(await crew.locator('.crew-workflow dd').nth(1).innerText());
    }
    assert.equal(examples.size,15);
    await crew.locator('.crew-card[data-member="danbi"]').click();await crew.waitForURL('**/#team/danbi');
    await crew.locator('.crew-receipt').getByText('저장 후 목록에 표시되는지 확인했습니다.').waitFor();
    const toolHelp=crew.locator('.crew-tools summary');await toolHelp.focus();await toolHelp.press('Enter');
    await crew.locator('.crew-tools code').getByText('POST /api/specialist').waitFor();
    if(process.env.CANDIDATE_SCREENSHOT_DIR){
      await crew.setViewportSize({width:1440,height:960});await crew.locator('#crew-profile').scrollIntoViewIfNeeded();
      await crew.screenshot({path:path.join(process.env.CANDIDATE_SCREENSHOT_DIR,'mo-crew-role-guide.png'),animations:'disabled'});
    }
    await crew.setViewportSize({width:390,height:844});assert.ok(await crew.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await crew.evaluate(()=>OfficeLocale.setLang('en'));await crew.getByRole('heading',{name:'QA engineer'}).waitFor();
    await crew.getByText('Example deliverable',{exact:true}).waitFor();await crew.locator('[data-crew-project]').click();
    await crew.waitForURL('**/#project/'+projectId);assert.ok(await crew.locator('[data-step="2"]').evaluate(el=>el.classList.contains('here')));
    assert.equal(await crew.evaluate(()=>fixture.calls.length),0);await directory.context.close();
    const deletion=await setup('guided'),library=deletion.page;
    await library.locator('[data-act="nav"][data-view="library"]').first().click();
    const erase=library.getByRole('button',{name:'독서실 삭제'}),dialog=library.getByRole('dialog',{name:'프로젝트를 삭제할까요?'});
    await erase.click();
    assert.equal(await dialog.locator('strong').textContent(),'독서실');
    assert.match(await dialog.textContent(),/한 번 삭제하면 되돌릴 수 없습니다/);
    assert.match(await dialog.textContent(),/직접 내려받은 ZIP/);
    assert.ok(await dialog.getByRole('button',{name:'취소'}).evaluate(el=>el===document.activeElement));
    if(process.env.CANDIDATE_SCREENSHOT_DIR){
      await library.setViewportSize({width:1440,height:960});
      await library.screenshot({path:path.join(process.env.CANDIDATE_SCREENSHOT_DIR,'mo-project-deletion-confirmation.png'),animations:'disabled'});
    }
    await library.keyboard.press('Escape');await erase.waitFor();assert.equal(await dialog.count(),0);
    await library.evaluate(async()=>{
      for(const name of ['지도 실험','보관할 프로젝트']){
        const p=OfficeEngine.createProject(name,'guided','web');p.name=name;await store.save(p);
      }
    });
    await library.reload();
    const locked=library.getByRole('checkbox',{name:'독서실 선택'}),ready=library.getByRole('checkbox',{name:'지도 실험 선택'});
    const keep=library.getByRole('checkbox',{name:'보관할 프로젝트 선택'});
    assert.ok(await library.getByRole('button',{name:'선택한 0개 삭제'}).isDisabled());
    await locked.check();await ready.check();
    const bulk=library.getByRole('button',{name:'선택한 2개 삭제'}),both=library.getByRole('dialog',{name:'프로젝트 2개를 삭제할까요?'});
    await bulk.click();
    assert.deepEqual((await both.locator('li').allTextContents()).sort(),['독서실','지도 실험'].sort());
    assert.match(await both.textContent(),/영구 삭제/);
    assert.ok(await both.getByRole('button',{name:'취소'}).evaluate(el=>el===document.activeElement));
    await both.getByRole('button',{name:'취소'}).click();
    assert.ok(await locked.isChecked()&&await ready.isChecked());assert.ok(!await keep.isChecked());
    const workingTab=await deletion.context.newPage();await workingTab.goto(url);
    await workingTab.evaluate(id=>{void navigator.locks.request('little-office-'+id,()=>new Promise(r=>window.unlockDeleteTest=r));},projectId);
    await workingTab.waitForFunction(()=>typeof window.unlockDeleteTest==='function');
    await bulk.click();await both.getByRole('button',{name:'프로젝트 삭제'}).click();
    await library.locator('#toast').getByText(/제작 중입니다/).waitFor();assert.ok(await locked.isChecked());assert.equal(await ready.count(),0);
    assert.ok(!await keep.isChecked());assert.ok(await library.getByRole('button',{name:'선택한 1개 삭제'}).isEnabled());
    await workingTab.evaluate(()=>unlockDeleteTest());await workingTab.close();
    await keep.check();await bulk.click();await both.getByRole('button',{name:'프로젝트 삭제'}).click();
    await library.getByText('아직 프로젝트가 없습니다').waitFor();
    assert.deepEqual(await library.evaluate(()=>store.load()),[]);
    await library.reload();await library.getByText('아직 프로젝트가 없습니다').waitFor();await deletion.context.close();
    console.log('Passed candidate geometry and persistence, rejected and retried handoffs, mobile and desktop composition checks, all five stage edits, competing tabs and durable completion.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
