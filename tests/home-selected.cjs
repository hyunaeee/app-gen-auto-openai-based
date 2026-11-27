// Run with the same Playwright installation as browser-flow.cjs. All requests, including the bridge, stay in this fixture.
const assert = require('node:assert/strict');
const {createCipheriv,createHash,randomBytes,randomUUID} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root=path.join(__dirname,'..'), origin='http://127.0.0.1:41938', bridge='http://127.0.0.1:4317';
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.html':'text/html'};
const account=()=>({subject:randomBytes(32).toString('base64url'),key:randomBytes(32),records:[]});

function record(person,name,stage,updated,artifacts={}) {
  const id=randomUUID(), revision=1, iv=randomBytes(12);
  const project={id,revision,brief:name+' 서비스',name,planned:true,paused:true,answers:{},log:[],
    target:'web',mode:'guided',stage,updated,designIndex:0,generatedQuestions:[],
    generatedSpec:{name,description:'격리된 예제입니다.',audience:'테스트 사용자',features:['목록 보기'],screens:['시작 화면']},...artifacts};
  const cipher=createCipheriv('aes-256-gcm',person.key,iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(project)),cipher.final(),cipher.getAuthTag()]);
  person.records.push({id,revision,iv:iv.toString('base64'),data:data.toString('base64'),
    tag:createHash('sha256').update(iv).update(data).digest('hex')});
  return id;
}

async function captures(page,state) {
  const folder=process.env.OFFICE_HOME_SCREENSHOTS;
  await page.locator('.mo-shelf .mo-starter-card').nth(3).waitFor();
  for(const [selector,count,nativeSize] of [['.mo-step-icon img',5,24],['.mo-starter-card .mo-cover img',4,32],['.mo-floating-idea img',3,32]]){
    const icons=await page.locator(selector).evaluateAll(async images=>Promise.all(images.map(async img=>{
      await img.decode();
      return {url:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight,rendering:getComputedStyle(img).imageRendering};
    })));
    assert.equal(icons.length,count);
    assert.equal(new Set(icons.map(img=>img.url)).size,count);
    assert.ok(icons.every(img=>img.width===nativeSize&&img.height===nativeSize&&img.rendering==='pixelated'));
  }
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:width>700?1000:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),state+' overflows at '+width);
    const compose=page.locator('.mo-composer textarea');
    const box=await compose.boundingBox();
    assert.ok(box&&box.width>120&&box.x>=0&&box.x+box.width<=width+1,state+' composer clipped at '+width);
    const art=await page.locator('.mo-scene img').boundingBox(), caption=await page.locator('.mo-brand-caption').boundingBox();
    const title=page.locator('.mo-greeting :is(h1,h2)'),heading=await title.boundingBox();
    const fontSize=await title.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    assert.equal(fontSize,15,state+' prompt title size at '+width);
    assert.ok(art&&[122,244].includes(Math.round(art.width))&&Math.abs(art.width/art.height-122/45)<.01);
    assert.ok(Math.abs((art.x+art.width/2)-(box.x+box.width/2))<2 && art.y+art.height<=caption.y+1);
    assert.ok(caption.y+caption.height<=heading.y+1 && heading.y+heading.height<=box.y+1);
    const examples=await page.locator('.mo-floating-idea').all();
    const occupied=[art,caption,heading,box];
    for(const example of examples){
      const area=await example.boundingBox();
      assert.ok(area.width>=44&&area.height>=44&&area.x>=0&&area.x+area.width<=width+1);
      for(const other of occupied)assert.ok(area.x+area.width<=other.x+1||other.x+other.width<=area.x+1||
        area.y+area.height<=other.y+1||other.y+other.height<=area.y+1,'Floating idea overlaps another element');
      occupied.push(area);
    }
    const road=await page.locator('.mo-roadmap').boundingBox(), shelf=await page.locator('.mo-shelf').boundingBox();
    const scroll=await page.evaluate(()=>({y:window.scrollY,height:innerHeight}));
    assert.ok(box.y+scroll.y<scroll.height,state+' composer is below the first screen at '+width);
    assert.ok(shelf.y>=box.y+box.height-1,state+' recommendations must follow the composer at '+width);
    assert.ok(road.y>=shelf.y+shelf.height-1,state+' roadmap must follow recommendations at '+width);
    const recent=page.locator('.mo-recent-projects');
    if(await recent.count())assert.ok((await recent.boundingBox()).y>=road.y+road.height-1,state+' recent projects must follow the roadmap at '+width);
    if(folder && [390,1440].includes(width)){
      await fs.mkdir(folder,{recursive:true});
      await page.screenshot({path:path.join(folder,state+'-'+width+'.png'),fullPage:true,animations:'disabled'});
    }
  }
  await page.setViewportSize({width:1440,height:1000});
}

async function verifyCovers(page,shelf) {
  const cards=shelf.locator('.mo-project-card[data-stage]');
  const expected=[
    {source:'저장된 화면',content:'독서 모임 첫 화면'},
    {source:'기능 초안',content:'달력 기능 초안'},
    {source:'기획 시안',content:'목록 보기'}
  ];
  for(const [i,{source,content}] of expected.entries()){
    const cover=cards.nth(i).locator('.mo-project-preview');
    await cover.scrollIntoViewIfNeeded();
    assert.ok((await cover.locator('.mo-preview-label').innerText()).includes(source));
    const frame=cover.locator('iframe.mo-preview-frame');
    assert.equal(await frame.getAttribute('sandbox'),'');
    const body=frame.contentFrame().locator('body');
    await body.getByText(content,{exact:true}).first().waitFor();
    assert.equal(await body.locator('script').count(),0);
    assert.equal(await body.getAttribute('data-interactive'),null);
    assert.equal(await body.getByText('실행 중인 배송 앱',{exact:true}).count(),0);
  }
  const first=cards.first().locator('.mo-project-preview');
  const thumb=first.locator('iframe').contentFrame();
  assert.equal(await thumb.locator('#start').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(222, 219, 255)');
  assert.equal(await thumb.locator('#account').isVisible(),false,'Other app routes stay hidden on the cover');
  assert.equal(await thumb.getByText('이전 독서 초안').count(),0);
  const expand=first.getByRole('button',{name:/미리보기 크게 보기$/});
  const dialog=page.locator('dialog.mo-preview-dialog');
  for(const width of [320,1440]){
    await page.setViewportSize({width,height:width===320?844:1000});
    const box=await first.boundingBox(), cardBox=await cards.first().boundingBox();
    assert.ok(box.width>40&&box.height>40&&box.width<=cardBox.width+1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await expand.focus();await page.keyboard.press('Enter');
    await dialog.waitFor({state:'visible'});
    const big=dialog.locator('.board-full-view iframe');
    assert.equal(await big.getAttribute('sandbox'),'');
    await big.contentFrame().getByText('독서 모임 첫 화면',{exact:true}).waitFor();
    const fullBox=await dialog.locator('.board-full-view').boundingBox();
    assert.ok(fullBox.width>box.width||fullBox.height>box.height);
    assert.ok(fullBox.x>=0&&fullBox.x+fullBox.width<=width+1,'Larger preview must fit the current viewport');
    if(width===320)await dialog.getByRole('button',{name:'닫기'}).click();
    else await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await expand.evaluate(el=>el===document.activeElement));
  }
}

async function exercise(page,{newest,older,latestId,secondGuest}) {
  const idea='개인 일정과 메모를 모으는 앱 <임시 아이디어>';
  const draft=page.locator('.mo-composer textarea'), shelf=page.locator('.mo-shelf');
  const recent=page.locator('.mo-recent-projects');
  async function recommendations(){
    const cards=shelf.locator('button[data-starter]');
    await cards.nth(3).waitFor();
    const ids=await cards.evaluateAll(items=>items.map(el=>Number(el.dataset.starter)));
    assert.equal(ids.length,4);assert.equal(new Set(ids).size,4);
    assert.ok(ids.every(id=>Number.isInteger(id)&&id>=3));
    const domains=await cards.evaluateAll(items=>items.map(el=>el.dataset.domain));
    assert.equal(new Set(domains).size,4,'Each draw must offer four different fields');
    return ids;
  }
  function changed(previous,current){
    assert.ok(current.every(id=>!previous.includes(id)),'Consecutive home visits must offer fresh recommendations');
  }
  async function checkExamples(){
    const english=await page.locator('html').getAttribute('lang')==='en';
    const previous=await draft.inputValue(),buttons=page.locator('.mo-floating-idea');
    const expected=['iOS',english?'portfolio':'포트폴리오','Android'];
    for(const [index,fragment] of expected.entries()){
      const button=buttons.nth(index);
      assert.match(await button.getAttribute('aria-label'),english?/Use the starter idea/:/예시 입력/);
      await button.focus();await page.keyboard.press('Enter');
      assert.ok((await draft.inputValue()).includes(fragment));
      assert.ok(await draft.evaluate(el=>el===document.activeElement));
    }
    await draft.fill(previous);
  }
  async function selectLanguage(lang){
    const control=page.locator('[data-mo-lang="'+lang+'"]');
    await control.focus();await page.keyboard.press('Enter');
    assert.equal(await control.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
  }
  async function checkGallery(){
    const english=await page.locator('html').getAttribute('lang')==='en';
    const before=await recommendations();
    await page.evaluate(()=>{location.hash='kits/gallery';});
    const web=page.locator('#kit-catalog [data-kit-tab=web]');
    await web.waitFor();
    assert.equal(await web.getAttribute('aria-pressed'),'true');
    assert.ok((await web.innerText()).includes(english?'Web references':'웹 참고처'));
    assert.equal(new URL(page.url()).hash,'#kits/web');
    assert.equal(await page.locator('[data-kit-tab=gallery]').count(),0);
    const live=page.locator('#kit-catalog a[href="https://hyunaeee.github.io/design-gallery/"]');
    assert.equal(await live.count(),1);
    assert.equal(await live.getAttribute('target'),'_blank');
    assert.ok((await live.innerText()).includes(english?'Open Design Gallery':'디자인 갤러리 열기'));
    if(english){
      await selectLanguage('ko');
      await page.getByRole('link',{name:/디자인 갤러리 열기/}).waitFor();
      await selectLanguage('en');
      await page.getByRole('link',{name:/Open Design Gallery/}).waitFor();
      assert.equal(new URL(page.url()).hash,'#kits/web');
    }
    await page.locator('a.company').click();
    await draft.waitFor();
    changed(before,await recommendations());
    assert.equal(await draft.inputValue(),idea);
  }
  const noLeak=async()=>{
    const text=await page.locator('body').innerText();
    assert.ok(!text.includes(newest)&&!text.includes(older),'Another account’s project name leaked');
    assert.equal(await page.locator('.mo-project-card[data-stage] iframe').count(),0,'Private project thumbnails must not exist outside their own workspace');
  };
  async function checkGuidePoster(guide,lang,width){
    const asset='/assets/workflow-crew-'+lang+(width<=700?'-mobile':'')+'.webp';
    await guide.locator('img').scrollIntoViewIfNeeded();
    // Resizing and switching languages can replace an in-flight picture source.
    await page.waitForFunction(path=>Array.from(document.querySelectorAll('[data-flow-guide][open] img')).some(img=>
      img.complete&&img.naturalWidth&&new URL(img.currentSrc).pathname===path),asset);
    await guide.locator('img').evaluate(img=>img.decode());
    assert.equal(await guide.locator('a[target="_blank"]:visible').getAttribute('href'),asset);
  }
  const roadmap=async()=>{
    const section=page.locator('.mo-roadmap');
    await section.waitFor({state:'visible'});
    assert.equal(await section.getByRole('listitem').count(),5);
    const all=await section.innerText();
    for(const title of ['기획','와이어프레임','검수','디자인','출시'])assert.ok(all.includes(title),title+' is missing');
    const guide=section.locator('[data-flow-guide]'),summary=guide.locator('summary'),zoom=guide.locator('[data-flow-zoom]');
    const state=await page.locator('#brief-form').count()?'studio':'public';
    assert.ok(!await guide.evaluate(el=>el.open));
    for(const width of [360,1280]){
      await page.setViewportSize({width,height:820});await summary.focus();await page.keyboard.press('Enter');
      await checkGuidePoster(guide,'ko',width);
      if(process.env.FLOWCHART_CAPTURE_DIR&&state==='studio')
        await guide.screenshot({path:path.join(process.env.FLOWCHART_CAPTURE_DIR,'production-roadmap-'+width+'.png')});
      await zoom.check();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.evaluate(()=>OfficeLocale.setLang('en'));await checkGuidePoster(guide,'en',width);
      assert.ok(await zoom.isChecked());await zoom.uncheck();await summary.click();await page.evaluate(()=>OfficeLocale.setLang('ko'));
    }
    // A second home visit draws four cards from the same browser deck. Isolate this link check from the deck test below.
    const deck=await page.evaluate(()=>localStorage.getItem('mo.recommendations.deck.v1'));
    const linked=await page.context().newPage();
    try{
      await linked.goto(origin+'/?guide=workflow');
      const summary=linked.locator('.mo-roadmap [data-flow-guide][open] > summary');
      await summary.waitFor();await linked.waitForFunction(()=>document.activeElement?.matches('[data-flow-guide] > summary'));
      assert.ok((await summary.boundingBox()).y<100);
      await summary.click();await linked.evaluate(()=>OfficeLocale.setLang('en'));
      assert.ok(!await linked.locator('.mo-roadmap [data-flow-guide]').evaluate(el=>el.open));
      await linked.evaluate(()=>OfficeLocale.setLang('ko'));
    }finally{
      await linked.close();
      await page.evaluate(value=>{if(value!==null)localStorage.setItem('mo.recommendations.deck.v1',value);},deck);
    }
  };
  await page.goto(origin);
  await draft.waitFor();await noLeak();await roadmap();await captures(page,'home-public');
  assert.equal(await page.locator('.studio-account').count(),0);
  assert.equal(await page.locator('a[href*="home-options"]').count(),0);
  assert.equal(await recent.count(),0);
  const firstVisit=await recommendations();
  const shuffle=shelf.getByRole('button',{name:'다른 추천 보기'});
  const round=new Set(firstVisit);
  await draft.fill(idea);
  for(let draw=1;draw<12;draw++){
    await shuffle.focus();await page.keyboard.press('Enter');
    assert.ok(await shuffle.evaluate(el=>el===document.activeElement));
    for(const id of await recommendations()){
      assert.ok(!round.has(id),'A project repeated before all 48 were seen');
      round.add(id);
    }
  }
  assert.equal(round.size,48);
  assert.equal(await draft.inputValue(),idea,'Shuffling must preserve the draft');
  const lastInRound=await recommendations();
  await page.reload();await draft.waitFor();
  const publicPicks=await recommendations();changed(lastInRound,publicPicks);
  await checkExamples();
  const starter=shelf.locator('.mo-starter-card').first();
  await starter.focus();await page.keyboard.press('Enter');
  assert.ok((await draft.inputValue()).length>4,'A starter must prefill an editable idea');
  assert.ok(await draft.evaluate(el=>document.activeElement===el));
  await draft.fill(idea);
  await page.locator('#login').focus();await page.keyboard.press('Enter');
  await page.getByText('테스트 실행기 연결 확인').waitFor();
  assert.equal(await draft.inputValue(),idea,'A failed login must preserve the editable text');
  await selectLanguage('en');
  assert.deepEqual(await recommendations(),publicPicks);
  await checkExamples();
  await page.getByRole('button',{name:'Open with my PC account'}).waitFor();
  assert.equal(await draft.inputValue(),idea,'Switching languages must keep the public draft');
  await page.getByRole('heading',{name:'Production roadmap'}).waitFor();
  await page.locator('#login').click();
  await page.locator('#brief-form').waitFor();
  const profile=page.locator('.studio-account'),profileButton=profile.locator('summary');
  await profileButton.filter({hasText:'reader.one@example.invalid'}).waitFor();
  await profileButton.click();
  await profile.locator('[data-account-email]').filter({hasText:'reader.one@example.invalid'}).waitFor();
  await profile.locator('#studio-display-name').fill('하늘 <독자>');
  await profile.locator('[data-account-name-form] button[type=submit]').click();
  await profileButton.filter({hasText:'하늘 <독자>'}).waitFor();
  assert.equal(await page.locator('#brief').inputValue(),idea);
  if(await profile.evaluate(el=>el.open))await profileButton.click();
  assert.equal(await page.locator('#brief').inputValue(),idea);
  assert.equal(await page.locator('html').getAttribute('lang'),'en','The studio must keep the selected login language');
  assert.equal(await page.locator('a[href*="home-options"]').count(),0);
  await page.getByRole('heading',{name:'Production roadmap'}).waitFor();
  await recent.locator('.mo-project-card').first().waitFor();
  assert.ok((await recent.innerText()).includes(newest),'Project names must be preserved in English');
  const priorPrivate=await recommendations();
  await shelf.getByRole('button',{name:'More ideas'}).click();
  const privatePicks=await recommendations();changed(priorPrivate,privatePicks);await checkExamples();
  await selectLanguage('ko');assert.deepEqual(await recommendations(),privatePicks);await checkExamples();
  await selectLanguage('en');
  await checkGallery();
  await selectLanguage('ko');
  await checkGallery();
  const cipher=await page.evaluate(()=>window.handoffAtNavigation);
  assert.ok(cipher&&!cipher.includes(idea),'Only encrypted input should cross the login navigation');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('mo.home.handoff.v1')),null);
  await roadmap();await recent.locator('.mo-project-card').first().waitFor();
  assert.equal(await recent.locator('.mo-project-card:visible').count(),3);
  assert.match(await recent.innerText(),/보관된 <독서> 프로젝트/);
  assert.ok((await recent.innerText()).includes(older));
  assert.deepEqual(await recent.locator('.mo-project-card h3').allTextContents(),[newest,older,'빠른 배송']);
  assert.match(await recent.locator('.mo-card-status').first().innerText(),/일시정지/);
  assert.match(await recent.locator('.mo-card-status:visible').last().innerText(),/출시/);
  assert.equal(await page.locator('[data-shelf]').count(),0);
  await verifyCovers(page,recent);
  assert.equal(await page.locator('#brief').inputValue(),idea);
  await recent.getByRole('button',{name:'내 프로젝트 전체 보기'}).click();
  await page.locator('.project-row').first().waitFor();
  assert.equal(await page.locator('.project-row').count(),4);
  await page.locator('a.company').click();
  await draft.waitFor();
  assert.equal(await page.locator('.mo-compose .ui-mock-picker,.mo-compose .mo-figma-link,.mo-compose [data-visual-panel],.mo-compose .design-image-options,.mo-compose .visual-workflow').count(),0);
  await captures(page,'home-studio');
  const visitPicks=await recommendations();
  await page.locator('[data-mode=guided]').click();
  assert.deepEqual(await recommendations(),visitPicks,'Mode selection must preserve this visit’s recommendations');
  assert.equal(await page.locator('#brief').inputValue(),idea);
  await page.locator('#target').selectOption('android');
  const board=recent.locator('.mo-card-actions a[href="#board/'+latestId+'"]');
  await board.focus();await page.keyboard.press('Enter');
  await page.locator('.board-workspace').waitFor();
  assert.equal(new URL(page.url()).hash,'#board/'+latestId);
  await page.locator('a.company').click();
  await recent.getByRole('button',{name:'최근 작업 이어가기'}).click();
  await page.locator('.stage-panel').waitFor();
  assert.equal(new URL(page.url()).hash,'#project/'+latestId);
  const guide=page.locator('[data-workflow-history] [data-flow-guide]');
  for(const width of [360,1280]){
    await page.setViewportSize({width,height:820});await guide.locator('summary').click();
    await checkGuidePoster(guide,'ko',width);await guide.locator('[data-flow-zoom]').check();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>OfficeLocale.setLang('en'));
    await checkGuidePoster(guide,'en',width);
    assert.ok(await guide.locator('[data-flow-zoom]').isChecked());
    await page.evaluate(()=>OfficeLocale.setLang('ko'));await guide.locator('[data-flow-zoom]').uncheck();
    if(process.env.FLOWCHART_CAPTURE_DIR)
      await guide.screenshot({path:path.join(process.env.FLOWCHART_CAPTURE_DIR,'production-workspace-flow-'+width+'.png')});
    await guide.locator('summary').click();
  }
  await page.locator('[data-act=logout]').click();
  await page.locator('#login').waitFor();await noLeak();
  assert.doesNotMatch(await page.locator('body').innerText(),/reader\.one@example\.invalid|하늘 <독자>/);
  assert.equal(await draft.inputValue(),'','A new login page must not expose the last project idea');
  secondGuest();
  await page.locator('#login').click();await page.locator('#brief-form').waitFor();
  await profileButton.filter({hasText:'reader.two@example.invalid'}).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(),/reader\.one@example\.invalid|하늘 <독자>/);
  await noLeak();
  assert.equal(await draft.inputValue(),'');
  const emptyAccountPicks=await recommendations();
  await page.evaluate(value=>sessionStorage.setItem('mo.home.handoff.v1',value),cipher);
  await page.reload();await page.locator('#brief-form').waitFor();
  changed(emptyAccountPicks,await recommendations());
  assert.equal(await draft.inputValue(),'','A handoff from another account must be discarded');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('mo.home.handoff.v1')),null);
  assert.equal(await recent.count(),0);
  await shelf.locator('.mo-starter-card').first().focus();await page.keyboard.press('Enter');
  assert.ok((await draft.inputValue()).length>4);
  assert.ok(await draft.evaluate(el=>document.activeElement===el));
}

(async()=>{
  const first=account(),second=account(), newest='보관된 <독서> 프로젝트',older='계정 전용 달력';
  first.profile={email:'reader.one@example.invalid',nickname:''};
  second.profile={email:'reader.two@example.invalid',nickname:''};
  const finalHtml='<!doctype html><html lang="ko"><head><style>.screen{display:none}#start{background-color:#dedbff;background-image:url(/fixture-only-pattern.png)}</style><link rel="stylesheet" href="/fixture-only-theme.css"></head><body>'+
    '<main><section id="start" class="screen"><h1>독서 모임 첫 화면</h1><p>오늘의 책 한 권</p><img alt="" src="/fixture-only-cover.png"></section>'+
    '<section id="account" class="screen" hidden><h2>멤버 정보</h2></section></main><script>document.body.dataset.interactive="yes";document.querySelector("#start").style.display="block";</script></body></html>';
  const prototypeHtml='<!doctype html><html lang="ko"><body><main><h1>달력 기능 초안</h1><p>일정 세 건</p></main></body></html>';
  const latestId=record(first,newest,4,1770010500000,{generatedHtml:finalHtml,prototypeHtml:'<main><h1>이전 독서 초안</h1></main>'});
  record(first,'빠른 배송',5,1770010400000,{generatedHtml:'<div id="root"></div><script>document.querySelector("#root").textContent="실행 중인 배송 앱";</script>'});
  record(first,'이전 출시본',5,1770010300000);
  record(first,older,2,1770010200000,{prototypeHtml});
  let identity=first,signedIn=false,retryConnection=true;
  const unexpected=[],jobs=[],writes=[],logins=[],errors=[];
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    await context.addInitScript(()=>{if(window===window.top)window.handoffAtNavigation=sessionStorage.getItem('mo.home.handoff.v1');});
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body),
        headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'Content-Type,Authorization','access-control-allow-methods':'GET,POST,OPTIONS'}});
      if(url.origin===origin&&url.pathname==='/api/session'){
        if(req.method()==='GET')return json({nonce:'n'.repeat(43)});
        if(req.method()==='DELETE'){signedIn=false;return json({});}
        logins.push(req.postDataJSON());signedIn=true;return json({subject:identity.subject,role:'guest',isOwner:false});
      }
      if(url.origin===bridge){
        if(req.method()==='OPTIONS')return json({});
        if(url.pathname==='/connect'){
          if(retryConnection){retryConnection=false;return json({reason:'테스트 실행기 연결 확인'});}
          return json({assertion:'fixture',publicKey:'fixture',token:'fixture',installationId:identity.subject,vaultKey:identity.key.toString('base64url'),profile:identity.profile});
        }
        if(url.pathname==='/api/profile/name'){
          assert.equal(req.headers().authorization,'Bearer fixture');
          identity.profile={...identity.profile,nickname:req.postDataJSON().nickname};
          return json({profile:identity.profile});
        }
        if(url.pathname==='/api/vault/list')return json({records:identity.records.map(({id,revision,tag})=>({id,revision,tag}))});
        if(url.pathname==='/api/vault/usage'){
          assert.equal(req.method(),'POST');
          assert.equal(req.headers().authorization,'Bearer fixture');
          assert.deepEqual(req.postDataJSON(),{});
          const records=identity.records.map(row=>({id:row.id,versions:1,bytes:Buffer.byteLength(JSON.stringify(row))}));
          return json({directory:'/fixture/'+identity.subject+'/.private/project-vault',records,bytes:records.reduce((sum,row)=>sum+row.bytes,0)});
        }
        if(url.pathname==='/api/vault/get')return json({record:identity.records.find(r=>r.id===req.postDataJSON().id)});
        if(url.pathname==='/api/vault/put'){writes.push(req.postDataJSON());return json({available:false,reason:'예상하지 않은 저장'});}
        if(['/api/plan','/api/build','/api/review'].includes(url.pathname)){jobs.push(req.postDataJSON());return json({available:false,reason:'예상하지 않은 제작 요청'});}
      }
      if(url.origin===origin&&url.pathname==='/'){
        const view=signedIn?'studio':'gate';
        return route.fulfill({contentType:'text/html; charset=utf-8',body:await fs.readFile(path.join(root,'views',view+'.html'))});
      }
      if(url.origin===origin&&/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname)){
        try{return await route.fulfill({contentType:mime[path.extname(url.pathname)]||'application/octet-stream',body:await fs.readFile(path.join(root,'dist',url.pathname.slice(1)))});}
        catch(error){if(error.code!=='ENOENT')throw error;}
      }
      unexpected.push(url.pathname);await route.fulfill({status:404,body:''});
    });
    const page=await context.newPage();page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
    await exercise(page,{newest,older,latestId,secondGuest:()=>{identity=second;}});
    assert.ok(logins.length>=2);
    assert.ok(logins.every(payload=>Object.keys(payload).every(k=>['assertion','publicKey'].includes(k))));
    assert.deepEqual(jobs,[],'Browsing, login or picking a starter must never launch a generation job');
    assert.deepEqual(writes,[],'Browsing must not create or modify a project backup');
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('Passed bilingual homes, keyboard-accessible pixel examples, rotating recommendations, private project previews, encrypted draft handoff, web references, account isolation and four widths.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
