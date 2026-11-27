// Run with Playwright; the normal studio uses a disposable vault and a fixture generator.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.join(__dirname, '..');
const origin = 'http://127.0.0.1:4318';

function fixture() {
  const session = {isOwner:true, subject:'A'.repeat(43), vaultKey:btoa('1'.repeat(32)),modelPolicyVersion:1,designReferenceVersion:1,figmaDraftVersion:1};
  const planUsage={id:'turn-fixture-plan',model:'gpt-6.2-astra',effort:'high',elapsedMs:92000,inputTokens:10000,cachedInputTokens:2000,outputTokens:3000,totalTokens:13000};
  const spec = {name:'동네책방', description:'우리 동네 독립서점을 찾고 다음에 읽을 책을 담습니다.',
    audience:'동네 독자', features:['서점 탐색','신간 확인','읽을 책 저장'], screens:['우리 동네 서점','서점의 신간','내 책장'],
    userFlow:[{screen:'우리 동네 서점',action:'가까운 독립서점을 고릅니다.'},{screen:'서점의 신간',action:'관심 있는 신간을 담습니다.'},{screen:'내 책장',action:'다음에 읽을 책을 확인합니다.'},{screen:'우리 동네 서점',action:'다른 서점을 고릅니다.'}]};
  const html = '<!doctype html><html lang="ko"><head><title>동네책방</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main>'+
    spec.screens.map((s,i)=>'<section data-office-screen="'+i+'" class="mo-card mo-ref-summary"><h1>'+s+'</h1></section>').join('')+'</main></body></html>';
  window.workspaceCalls = [];
  window.OfficeConnection = {workspace:session, async ensure(){return session;},
    async figma(action,data={}){
      const response=await fetch('/api/figma/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...data,expectedSubject:session.subject})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.reason);
      return result;
    }, async api(name,data) {
    workspaceCalls.push({name,colors:data.design?.colors,figmaReference:data.figmaReference});
    if(name==='figma-draft'){
      const history=JSON.parse(sessionStorage.getItem('fixture-figma-drafts')||'[]');
      history.push(data);sessionStorage.setItem('fixture-figma-drafts',JSON.stringify(history));
      if(data.action==='plans')return {userId:'author1',plans:[{key:'studio',name:'공동 작업실'},{key:'personal',name:'개인 작업실'}]};
      if(data.action==='create')return {url:'https://www.figma.com/design/FixtureNewFile?node-id=10-2'};
    }
    if(name==='plan')return {spec, questions:[], recommendations:{wireLayout:0},usage:planUsage};
    if(name==='build')return {html, acceptanceTests:[]};
    throw Error('Unexpected fixture endpoint '+name);
  }};
  window.OfficeProjectVault = class extends window.OfficeProjectVault {
    constructor(...args){super(...args);this.pc=null;window.readWorkspace=async id=>this.decode(await this.read(id));}
    async saveFigmaUrl(project,url){
      if(window.blockLocalSave)throw Error('브라우저 저장 실패');
      if(!window.blockBackup)return super.saveFigmaUrl(project,url);
      this.pc={field:'base',name:'테스트 백업',api:async()=>{throw Error('오프라인');}};
      try{return await super.saveFigmaUrl(project,url);}finally{this.pc=null;}
    }
    async sync(){}
  };
}

async function run() {
  const html = (await fs.readFile(path.join(root, 'views/studio.html'),'utf8'))
    .replace('<script defer src="/studio.js">','<script defer src="/workspace-fixture.js"></script><script defer src="/studio.js">');
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:960}});
    let figmaConfigured=false,figmaConnected=false;
    const oauth=new URL('https://www.figma.com/oauth?client_id=fixture&state=sample');
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.href===oauth.href)return route.fulfill({status:302,headers:{Location:origin+'/api/figma/callback?code=fixture&state=sample'}});
      if(url.origin==='https://embed.figma.com')return route.fulfill({contentType:'text/html',body:'<title>Figma fixture</title>'});
      if(url.origin!==origin)return route.abort();
      if(url.pathname.startsWith('/api/figma/')){
        const action=url.pathname.split('/').pop();
        if(action==='callback' && route.request().method()==='GET')return route.fulfill({contentType:'text/html',body:'<script src="/figma-callback.js"></script>'});
        assert.equal(route.request().method(),'POST');
        const payload=route.request().postDataJSON();
        if(action==='callback'){
          assert.deepEqual(payload,{code:'fixture',state:'sample'});
          figmaConnected=true;
        }else assert.equal(payload.expectedSubject,'A'.repeat(43));
        if(action==='connect')return route.fulfill({json:{authorizationUrl:oauth.href}});
        if(action==='disconnect')figmaConnected=false;
        if(action==='frame'){
          if(!figmaConnected)return route.fulfill({status:409,json:{reason:'먼저 Figma에 로그인하세요.'}});
          assert.equal(payload.url,'https://www.figma.com/design/BookshopFixture?node-id=4-7');
          return route.fulfill({json:{reference:{url:payload.url,nodeId:'4:7',fileName:'동네책방',name:'책방 첫 화면',
            width:390,height:844,colors:['#111111','#AAEECD'],fonts:['Inter'],spacing:[8,16],
            components:['Tab bar'],layoutGrids:[{pattern:'COLUMNS',count:4,gutter:16}]}}});
        }
        return route.fulfill({json:{configured:figmaConfigured,connected:figmaConnected,accountName:figmaConnected?'Fixture Designer':null}});
      }
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
      if(url.pathname==='/workspace-fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+fixture.toString()+')()'});
      if(url.pathname==='/connection.js')return route.fulfill({contentType:'text/javascript',body:''});
      if(!/^\/(assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
      try{await route.fulfill({path:path.join(root,'dist',url.pathname)});}catch{await route.fulfill({status:404});}
    });
    const page=await context.newPage();
    page.setDefaultTimeout(7000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin);
    const accountEntry=page.locator('[data-view="connections"]').first();
    await accountEntry.click();
    const account=page.locator('[data-figma-account]');
    const signIn=account.locator('[data-figma-action="connect"]');
    await account.getByText('운영자 설정 대기 중',{exact:true}).waitFor();
    assert.ok(await account.locator('[data-figma-setup]').isVisible());
    assert.equal(await signIn.count(),0);
    figmaConfigured=true;
    await account.locator('[data-figma-action="refresh"]').click();
    await signIn.click();
    await account.getByText(/Fixture Designer/).waitFor();
    assert.ok(!new URL(page.url()).searchParams.has('figma'));
    assert.equal(new URL(page.url()).hash,'#connections');
    await page.reload();
    await account.getByText(/Fixture Designer/).waitFor();
    await account.locator('[data-figma-action="disconnect"]').click();
    await signIn.waitFor();
    assert.equal(figmaConnected,false);
    await signIn.click();
    await account.getByText(/Fixture Designer/).waitFor();
    await page.goto(origin);
    const mobileEvidence=await page.evaluate(()=>{
      const make=(target)=>Object.assign(OfficeEngine.createProject('상품 검색', 'guided',target),{designKit:'ionic'});
      const ios=make('ios'),android=make('android');
      const refs=project=>OfficeWebReferences.select(project).map(row=>row.id);
      const parse=(project,selected)=>{
        const panel=document.createElement('template');
        panel.innerHTML=OfficeDesignEvidence.render(project,selected,'en');
        return {title:panel.content.querySelector('summary').textContent,result:panel.content.querySelector('[data-design-result]').textContent,
          sources:[...panel.content.querySelectorAll('[data-design-pattern]')].map(node=>node.dataset.designPattern)};
      };
      const selected=OfficeEngine.chosenDesign(android);
      const raw='<html><head></head><body><button class="mo-button">검색</button>'+
        '<script>const sample=\'<button class="mo-button mo-ref-summary">fake</button>\'</script>'+
        '<template><p class="mo-card mo-ref-summary"></p></template></body></html>';
      const planned=parse(android,selected);
      android.generatedHtml=OfficeEngine.applyProjectKit(android,raw);
      const observed=parse(android,selected);
      const otherKit={...selected,kitId:'material'};
      return {ios:refs(ios),android:refs(android),edited:refs({...ios,stageRequests:[{stage:0,state:'applied',text:'결제 주문'}]}),
        planned,observed,changed:parse(android,otherKit),installed:OfficeDesignLibrary.get('ionic').name};
    });
    assert.deepEqual(mobileEvidence.ios,['ios-tabs','ionic-search']);
    assert.deepEqual(mobileEvidence.android,['android-nav','ionic-search']);
    assert.deepEqual(mobileEvidence.edited,['ios-tabs','govuk']);
    assert.match(mobileEvidence.planned.result,/after a screen is generated/);
    assert.match(mobileEvidence.observed.result,/1 UI elements?/);
    assert.match(mobileEvidence.observed.result,/0 elements with gallery styles/);
    assert.match(mobileEvidence.observed.result,/48px/);
    assert.equal(mobileEvidence.changed.result,mobileEvidence.observed.result);
    assert.notEqual(mobileEvidence.changed.title,mobileEvidence.observed.title);
    assert.deepEqual(mobileEvidence.observed.sources,mobileEvidence.android);
    await page.getByRole('button',{name:'질문하며 진행'}).click();
    const openColor=page.locator('[data-act="draft-colors"]');
    assert.match(await openColor.textContent(),/키컬러\s*·\s*흑백/);
    const forecast=page.locator('[data-usage-forecast]');
    const estimate=page.locator('.mo-model-estimate');
    const smallForecast=await forecast.innerText();
    assert.match(smallForecast,/크레딧 상당.*분/);
    await page.locator('#brief').fill('원격 근무자가 실시간으로 협업하는 공간을 만듭니다.');
    assert.notEqual(await forecast.innerText(),smallForecast);
    const estimateDetails=estimate.locator('summary');
    await estimateDetails.focus();await estimateDetails.press('Enter');
    assert.match(await estimate.innerText(),/기획 GPT-6\.2 Astra.*제작·검수 GPT-6\.2 Sol/);
    assert.ok(await estimate.getByRole('link',{name:/크레딧 기준/}).isVisible());
    if(process.env.USAGE_FORECAST_SCREENSHOT)await estimate.screenshot({path:process.env.USAGE_FORECAST_SCREENSHOT,animations:'disabled'});
    await page.setViewportSize({width:320,height:568});
    assert.ok(await estimate.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.setViewportSize({width:1440,height:960});
    await page.locator('#brief').fill('우리 동네 독립서점과 신간을 살펴보는 웹 서비스를 만들고 싶어요.');
    await openColor.click();
    const dialog=page.getByRole('dialog');
    const neutral=dialog.getByRole('radio',{name:'흑백',exact:true});
    const custom=dialog.getByRole('radio',{name:'직접 선택',exact:true});
    const hex=dialog.getByRole('textbox',{name:'HEX 색상 코드'});
    const apply=dialog.getByRole('button',{name:'이 조합 적용'});
    await neutral.focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await dialog.locator('input[value="topic"]').isChecked());
    assert.ok(!await hex.isVisible());
    await page.keyboard.press('ArrowRight');
    assert.ok(await custom.isChecked());
    await page.setViewportSize({width:320,height:568});
    assert.ok(await dialog.evaluate(node=>{
      const box=node.getBoundingClientRect();
      return box.left>=0 && box.right<=innerWidth+1 && node.scrollWidth<=node.clientWidth+1;
    }),'The palette should fit the smallest phone viewport');
    await hex.fill('#d5');
    assert.ok(await apply.isDisabled());
    assert.equal(await hex.getAttribute('aria-invalid'),'true');
    const hexError=await hex.getAttribute('aria-describedby');
    assert.ok(await dialog.locator('#'+hexError).isVisible());
    await page.keyboard.press('Escape');
    assert.ok(!await dialog.count());
    assert.match(await openColor.textContent(),/흑백/);
    await openColor.click();
    assert.ok(await neutral.isChecked());
    await custom.check();
    await hex.fill('#d55a35');
    assert.equal(await dialog.locator('.palette-values code').nth(2).textContent(),'#D55A35');
    await apply.click();
    await page.setViewportSize({width:1440,height:960});
    await page.getByRole('button',{name:'제작 시작'}).click();
    await page.locator('.planning-view .plan-summary').waitFor();
    const id=decodeURIComponent(new URL(page.url()).hash.split('/').pop());
    const stored=()=>page.evaluate(id=>readWorkspace(id),id);
    const receipts=page.locator('.mo-usage-history');
    await receipts.locator('summary').click();
    assert.match(await receipts.innerText(),/GPT-6\.2 Astra/);
    assert.match(await receipts.innerText(),/13,000 토큰 · 92초/);
    assert.match(await receipts.innerText(),/4\.62 크레딧 상당/);
    assert.equal((await stored()).modelUsage.length,1);
    await page.evaluate(()=>OfficeLocale.setLang('en'));
    assert.match(await receipts.innerText(),/1 call completed/);
    assert.match(await receipts.innerText(),/1 metered call · 4\.62 credit equivalents/);
    await page.evaluate(()=>OfficeLocale.setLang('ko'));
    assert.equal((await stored()).keyColor,'#d55a35');
    assert.equal((await stored()).colorMode,'custom');
    assert.equal(await page.evaluate(()=>workspaceCalls.find(c=>c.name==='plan').colors[2]),'#d55a35');
    const toggle=page.locator('[data-act="toggle-board"]');
    assert.equal(await toggle.count(),0);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'기획 확정',exact:true}).click();
    await toggle.waitFor();
    const target=await toggle.getAttribute('aria-controls');
    assert.ok(target,'Board switch needs to identify its panel');
    const panel=page.locator('[id="'+target+'"]');
    const editor=page.getByLabel('변경할 내용');
    const url=page.url();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert.ok(await panel.isVisible());
    await page.setViewportSize({width:1440,height:960});
    const flowView=panel.locator('[data-wire-view="flow"]');
    await flowView.focus();await page.keyboard.press('Enter');
    const flowSteps=panel.locator('button[data-wire-step]');
    assert.equal(await flowSteps.count(),4,'A return visit should keep its own step');
    assert.match(await flowSteps.first().getAttribute('aria-label'),/우리 동네 서점/);
    assert.match(await flowSteps.last().getAttribute('aria-label'),/우리 동네 서점/);
    const routeCards=panel.locator('.wire-route-card');
    assert.equal(await routeCards.first().locator('strong').innerText(),'우리 동네 서점');
    assert.equal(await routeCards.first().locator('p').innerText(),'가까운 독립서점을 고릅니다.');
    assert.equal(await routeCards.last().locator('p').innerText(),'다른 서점을 고릅니다.');
    await flowSteps.last().focus();await page.keyboard.press('Enter');
    const selectedTitle=panel.locator('.board-frame:visible .board-caption');
    assert.equal(await selectedTitle.innerText(),'우리 동네 서점');
    await panel.locator('[data-wire-prev]').click();
    assert.equal(await selectedTitle.innerText(),'내 책장');
    await panel.locator('[data-wire-next]').click();
    assert.equal(await selectedTitle.innerText(),'우리 동네 서점');
    assert.equal(await panel.locator('[data-wire-next]').isDisabled(),true);
    await page.evaluate(()=>OfficeLocale.setLang('en'));
    await panel.getByRole('button',{name:'User flow',exact:true}).click();
    assert.equal(await flowSteps.last().getAttribute('aria-current'),'step');
    assert.match(await flowSteps.last().getAttribute('aria-label'),/View step 4/);
    await panel.getByRole('button',{name:'Screens',exact:true}).click();
    await page.evaluate(()=>OfficeLocale.setLang('ko'));
    await editor.fill('신간 목록에 서점 이름도 표시해 주세요.');
    await toggle.click();
    assert.equal(await page.url(),url);
    assert.ok(!await panel.isVisible());
    assert.equal(await editor.inputValue(),'신간 목록에 서점 이름도 표시해 주세요.');
    const outline=page.locator('[data-wire-section="outline"]');
    assert.equal(await outline.evaluate(el=>el.open),false);
    await outline.locator('summary').click();
    await page.locator('[data-act="wire-screen"][data-screen-index="1"]').click();
    assert.equal(await panel.locator('[data-layer="1"]').getAttribute('aria-pressed'),'true');
    assert.equal(await editor.inputValue(),'신간 목록에 서점 이름도 표시해 주세요.');
    assert.equal(await page.url(),url);
    await toggle.click();
    await page.reload();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.ok(!await panel.isVisible());
    await toggle.click();
    await panel.waitFor();
    const stage=page.locator('.stage-panel'), stageRect=await stage.boundingBox(), dockRect=await panel.boundingBox();
    assert.ok(dockRect.x>=stageRect.x+stageRect.width-2,'The desktop board should sit beside the step panel');
    const layout=page.locator('[data-act="wire"][data-layout="1"]');
    const frame=panel.locator('.board-frame iframe').first();
    const before=await frame.getAttribute('srcdoc');
    await layout.click();
    await page.waitForFunction(async id=>(await readWorkspace(id)).wireLayout===1,id);
    await page.waitForFunction(previous=>{
      const next=document.querySelector('#project-board .board-frame iframe')?.getAttribute('srcdoc');
      return next && next!==previous;
    },before);
    if(process.env.WORKSPACE_BOARD_SCREENSHOT){
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:process.env.WORKSPACE_BOARD_SCREENSHOT,animations:'disabled'});
    }
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+width+'px');
    }
    const designTab=page.getByRole('tab',{name:'Figma',exact:true});
    await designTab.click();
    const useFrame=page.locator('[data-use-frame]');
    const removeFrame=page.locator('[data-remove-frame]');
    const savedDesign='https://www.figma.com/design/BookshopFixture?node-id=4-7';
    assert.ok(await page.getByRole('button',{name:'Figma 시안 만들기',exact:true}).isVisible());
    assert.ok(!await page.getByRole('textbox',{name:'Figma 공유 링크'}).isVisible());
    await page.getByRole('button',{name:'이미 있는 Figma 파일 연결'}).click();
    await page.getByRole('textbox',{name:'Figma 공유 링크'}).fill(savedDesign);
    await page.getByRole('button',{name:'링크 연결'}).click();
    await useFrame.click();
    await page.waitForFunction(async id=>(await readWorkspace(id)).figmaReference?.nodeId==='4:7',id);
    await page.locator('[data-reference-summary]').filter({hasText:/책방 첫 화면.*390 × 844.*Inter/}).waitFor();
    await removeFrame.click();
    await page.waitForFunction(async id=>!(await readWorkspace(id)).figmaReference,id);
    assert.equal((await stored()).figmaUrl,savedDesign);
    await useFrame.click();
    await page.waitForFunction(async id=>(await readWorkspace(id)).figmaReference?.nodeId==='4:7',id);
    await page.getByRole('tab',{name:'화면 보드',exact:true}).click();
    await page.getByRole('button',{name:'와이어프레임 승인',exact:true}).click();
    await page.getByRole('heading',{name:'기능·보안 검수',exact:true}).waitFor();
    const sentFrame=await page.evaluate(()=>workspaceCalls.find(c=>c.name==='build').figmaReference);
    assert.equal(sentFrame.nodeId,'4:7');
    assert.deepEqual(sentFrame.spacing,[8,16]);
    assert.deepEqual(sentFrame.layoutGrids,[{pattern:'COLUMNS',count:4,gutter:16}]);
    const evidence=page.locator('[data-design-evidence]');
    await evidence.waitFor();
    assert.match(await evidence.locator('[data-design-result]').innerText(),/UI 요소 3개/);
    await evidence.locator('details:not([data-component-plan]) summary').click();
    await evidence.locator('[data-component-plan] summary').click();
    assert.match(await evidence.locator('[data-component-plan]').innerText(),/장소 카드/);
    assert.equal(await evidence.locator('[data-design-frame] a').getAttribute('href'),savedDesign);
    assert.match(await evidence.locator('[data-design-frame]').innerText(),/Inter.*8 \/ 16px/);
    assert.equal(await evidence.locator('[data-design-pattern] a').count(),2);
    assert.ok(await evidence.locator('a[href^="https://hyunaeee.github.io/design-gallery/demos/"]').isVisible());
    await page.evaluate(()=>OfficeLocale.setLang('en'));
    await evidence.getByRole('heading',{name:'Design references'}).waitFor();
    assert.match(await evidence.locator('[data-design-result]').innerText(),/3 UI elements/);
    await page.evaluate(()=>OfficeLocale.setLang('ko'));
    assert.ok(await panel.isVisible());
    assert.ok(await panel.locator('iframe').count()>0);
    assert.equal((await stored()).keyColor,'#d55a35');
    assert.deepEqual(errors,[]);
    const figmaTab=page.getByRole('tab',{name:'Figma',exact:true});
    const nativeTab=page.getByRole('tab',{name:'화면 보드',exact:true});
    const urlField=page.getByRole('textbox',{name:'Figma 공유 링크'});
    const connect=page.getByRole('button',{name:'링크 연결'});
    await nativeTab.focus();
    await nativeTab.press('ArrowRight');
    assert.ok(await figmaTab.evaluate(el=>el===document.activeElement));
    assert.equal(await page.getByRole('link',{name:'동네책방 예시'}).getAttribute('href'),'/samples/bookshop/compare.html');
    await page.getByRole('button',{name:'링크 변경'}).click();
    for(const invalid of ['http://figma.com/design/TestKey','https://figma.com.other.example/design/TestKey','https://x@www.figma.com/design/TestKey','https://www.figma.com/embed?url=example']){
      await urlField.fill(invalid);await connect.click();
      assert.equal(await urlField.getAttribute('aria-invalid'),'true');
      assert.equal((await stored()).figmaUrl,savedDesign);
    }
    const original='https://www.figma.com/proto/TestBookshopKey?node-id=4-7&starting-point-node-id=4%3A7';
    const share=original+'&t=tracking&redirect=discard';
    await urlField.fill(share);
    await urlField.evaluate(el=>{el.setSelectionRange(4,7);OfficeLocale.setLang('en');});
    const englishUrl=page.getByRole('textbox',{name:'Figma share link'});
    assert.equal(await englishUrl.inputValue(),share);
    assert.deepEqual(await englishUrl.evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,4,7]);
    await page.evaluate(()=>OfficeLocale.setLang('ko'));
    await toggle.click();await toggle.click();
    assert.equal(await urlField.inputValue(),share);
    await page.evaluate(()=>window.blockLocalSave=true);await connect.click();
    await page.getByText('브라우저 저장 실패',{exact:true}).waitFor();
    assert.equal(await urlField.inputValue(),share);assert.equal((await stored()).figmaUrl,savedDesign);
    await page.evaluate(()=>{window.blockLocalSave=false;window.blockBackup=true;});await connect.click();
    const originalLink=page.getByRole('link',{name:'Figma에서 열기'});
    await page.getByText('이 브라우저에 저장했습니다. 백업 동기화 대기 중입니다.').waitFor();
    assert.equal(await originalLink.getAttribute('href'),original);
    assert.equal((await stored()).figmaUrl,original);
    assert.equal((await stored()).figmaReference,undefined);
    assert.ok(!await useFrame.isVisible());
    const iframe=page.locator('.board-figma-screen iframe');
    assert.equal(await iframe.getAttribute('src'),original.replace('www.','embed.')+'&embed-host=me-owner');
    assert.ok(await page.getByRole('button',{name:'링크 변경'}).evaluate(el=>el===document.activeElement));
    await page.reload();await figmaTab.click();await iframe.waitFor();
    assert.equal(await originalLink.getAttribute('href'),original);
    await page.evaluate(id=>location.hash='board/'+id,id);
    await page.locator('.board-workspace .board-figma-screen iframe').waitFor();
    await nativeTab.click();
    await page.locator('.board-workspace .board-runtime-screen iframe').waitFor();
    await page.locator('.board-workspace [data-board-mode="screens"]').click();
    assert.ok(await page.locator('.board-workspace .board-viewport').isVisible());
    await page.setViewportSize({width:1440,height:960});
    await page.locator('.board-heading a').click();
    await page.getByRole('button',{name:'스튜디오 홈',exact:true}).click();
    await page.getByRole('button',{name:'질문하며 진행'}).click();
    await page.locator('#brief').fill('출근 일지를 작성하는 웹 서비스를 만들고 싶어요.');
    await page.getByRole('button',{name:'제작 시작'}).click();
    await page.getByRole('button',{name:'기획 확정',exact:true}).click();
    await toggle.waitFor();
    if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    await figmaTab.click();
    assert.ok(!await urlField.isVisible());assert.equal(await iframe.count(),0);
    await page.evaluate(id=>location.hash='project/'+id,id);
    await figmaTab.click();
    assert.equal(await originalLink.getAttribute('href'),original);
    await page.getByRole('button',{name:'링크 변경'}).click();
    await page.getByRole('button',{name:'연결 해제'}).click();
    await page.getByText('연결을 해제했습니다.',{exact:true}).waitFor();
    assert.equal((await stored()).figmaUrl,'');assert.equal(await iframe.count(),0);
    const draftCalls=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('fixture-figma-drafts')||'[]'));
    await page.getByRole('button',{name:'Figma 시안 만들기',exact:true}).click();
    const team=page.getByRole('combobox',{name:'저장할 Figma 팀'});
    await team.waitFor();
    assert.deepEqual(await team.locator('option').allTextContents(),['공동 작업실','개인 작업실']);
    assert.deepEqual((await draftCalls()).map(row=>row.action),['plans'],'A team choice must precede file creation');
    await team.selectOption({label:'개인 작업실'});await page.getByRole('button',{name:'이 팀에 시안 만들기'}).click();
    const created='https://www.figma.com/design/FixtureNewFile?node-id=10-2';
    await page.waitForFunction(async({id,created})=>(await readWorkspace(id)).figmaUrl===created,{id,created});
    const draft=(await draftCalls())[1];
    assert.equal(draft.action,'create');assert.equal(draft.userId,'author1');assert.equal(draft.planKey,'personal');assert.equal(draft.projectId,id);
    assert.deepEqual(draft.spec.screens,['우리 동네 서점','서점의 신간','내 책장']);
    assert.deepEqual(draft.spec.userFlow.map(row=>row.screen),['우리 동네 서점','서점의 신간','내 책장','우리 동네 서점']);
    const play=page.getByRole('link',{name:'프로토타입 재생'});
    assert.equal(await play.getAttribute('href'),created.replace('/design/','/proto/'));
    await page.reload();await figmaTab.click();
    assert.equal(await originalLink.getAttribute('href'),created);
    assert.equal(await play.getAttribute('href'),created.replace('/design/','/proto/'));
    assert.match(await iframe.getAttribute('src'),/^https:\/\/embed\.figma\.com\/design\/FixtureNewFile\?/);
    assert.equal((await draftCalls()).length,2,'Opening a saved file must not create another file');
    const generationCount=()=>page.evaluate(()=>workspaceCalls.filter(({name})=>['plan','build','review','specialist','supervise','design-image'].includes(name)).length);
    const beforeWalk=await stored(),callsBeforeWalk=await generationCount();
    await page.getByRole('button',{name:'내 프로젝트',exact:true}).click();
    const savedWalk=page.locator('a[href="#wireframe/'+id+'"]');
    await savedWalk.click();
    const archivedBoard=page.locator('[data-project-wire-preview]');
    await archivedBoard.locator('[data-layer="0"]').click();
    const archivedFrame=archivedBoard.locator('.board-frame:not([hidden]) iframe').contentFrame();
    await archivedFrame.getByRole('button',{name:'서점 이름',exact:true}).click();
    await archivedFrame.getByRole('heading',{name:'서점의 신간',level:1,exact:true}).waitFor();
    await page.locator('a.project-wire-back').click();await savedWalk.waitFor();
    assert.deepEqual(await stored(),beforeWalk,'Trying an existing project must not change the saved draft, stage or timeline');
    assert.equal(await generationCount(),callsBeforeWalk,'Trying a saved wireframe needs no generator call');
    assert.deepEqual(errors,[]);
    console.log('Passed Figma account and frame-to-build flows, reference evidence, wireframe navigation, palette, usage and project isolation.');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
