// Run with Playwright / Edge. The model response is a fixture, the build and exported HTML runtime are real.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const acceptance = [{label:'화면 이동',steps:[
  {action:'click',selector:'#next',value:''},
  {action:'assertPresent',selector:'#second',value:''}
]}];

async function build(job, screens, body, target) {
  const spec={name:screens[0],audience:'이용자',description:screens.join(' · '),features:screens,screens};
  const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+body+'</body></html>';
  const result=await job('build',{brief:screens.join('과 ')+' 화면이 있는 앱',spec,phase:'final',target,designKit:'auto'},{
    async runModel({input}){
      assert.equal(input.figmaReference,undefined);
      return {value:{html,acceptanceTests:acceptance}};
    }
  });
  return {source:result.html,spec,target};
}

async function openArtifact(browser, artifact) {
  const context=await browser.newContext({viewport:{width:320,height:700},hasTouch:true});
  // The studio re-applies the project kit when storing the build, then renders the saved app.
  const studio=await context.newPage();
  await studio.route('https://studio.test/',route=>route.fulfill({contentType:'text/html',body:'<title>Fixture studio</title>'}));
  await studio.goto('https://studio.test/');
  for(const file of ['ui-kit-data','ui-kits','gallery-references','map-runtime','screen-components','engine']){
    await studio.addScriptTag({path:path.join(__dirname,'../dist/'+file+'.js')});
  }
  const html=await studio.evaluate(({source,spec,target})=>{
    const project=OfficeEngine.createProject(spec.name,'auto',target);
    project.generatedSpec=spec;
    project.generatedHtml=OfficeEngine.applyProjectKit(project,source);
    return OfficeEngine.renderArtifact(project);
  },artifact);
  await studio.close();
  const origin='https://generated-app.test/';
  const external=[],errors=[];
  await context.route('**/*',route=>{
    if(route.request().url()===origin)return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    external.push(route.request().url());
    return route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin);
  return {page,async finish(){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Generated component exceeds the narrow viewport');
    assert.deepEqual(external,[]);
    assert.deepEqual(errors,[]);
    await context.close();
  }};
}

async function verifyWorkOrder(job,browser){
  const html=await build(job,['정비 할 일 목록','정비 완료 통계'],`
    <main><section data-office-screen="0"><h1>정비 할 일 목록</h1>
      <ul id="repairs"></ul><button id="add">다른 정비 요청</button><button id="next">완료 통계</button></section>
      <section id="second" data-office-screen="1" hidden><h2>정비 완료 통계</h2>
        <article id="report" data-mo-component="auto"><h3 data-mo-part="title">완료 건수</h3><output id="total" data-mo-part="value">0건</output></article></section></main>
    <script>
    const tasks=document.querySelector('#repairs');
    let done=Number(localStorage.getItem('done')||0);
    function addTask(title){
      const item=document.createElement('li');item.dataset.moComponent='auto';
      const label=document.createElement('strong');label.dataset.moPart='title';label.textContent=title;
      const toggle=document.createElement('button');toggle.textContent=title+' 완료';
      toggle.addEventListener('click',()=>{done++;localStorage.setItem('done',done);toggle.disabled=true;toggle.textContent='완료됨';});
      item.append(label,toggle);tasks.append(item);
    }
    addTask('체인 윤활');document.querySelector('#add').onclick=()=>addTask('브레이크 패드');
    document.querySelector('#next').onclick=()=>{tasks.closest('section').hidden=true;
      document.querySelector('#total').textContent=done+'건';document.querySelector('#second').hidden=false;};
    </script>`,'ios');
  const {page,finish}=await openArtifact(browser,html);
  await page.locator('#repairs [data-mo-rendered="task-row"]').first().waitFor();
  assert.equal(await page.locator('#repairs [data-mo-component-art="task"] svg').count(),1);
  // Inserting runtime furniture must preserve the original event listeners, including on later records.
  await page.getByRole('button',{name:'다른 정비 요청'}).click();
  assert.match(await page.locator('#repairs [data-mo-rendered="task-row"]').nth(1).innerText(),/브레이크 패드/);
  const control=page.getByRole('button',{name:'브레이크 패드 완료'});
  await control.focus();await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('button',{name:'완료됨'}).isDisabled(),true);
  await page.getByRole('button',{name:'완료 통계'}).click();
  await page.locator('#second [data-mo-rendered="metric-card"]').waitFor();
  assert.equal(await page.locator('#total').innerText(),'1건');
  await page.reload();await page.getByRole('button',{name:'완료 통계'}).click();
  assert.equal(await page.locator('#total').innerText(),'1건');
  await finish();
}

async function verifyWorkshop(job,browser){
  const html=await build(job,['공방 수업 일정','수강 신청 입력'],`
    <main><section data-office-screen="0"><h1>공방 수업 일정</h1>
      <article id="class"><h2>흙 그릇 만들기</h2><time datetime="2026-12-05">12월 5일</time>
        <button id="next">이 수업 신청</button></article>
      <article id="poster"><div><svg aria-hidden="true" viewBox="0 0 350 134"><rect width="350" height="134"/></svg>
        <time datetime="2026-12-08">12월 <strong>08</strong> 화요일</time></div><h2>판화 수업</h2></article></section>
      <section id="second" data-office-screen="1" hidden><h2>수강 신청 입력</h2>
        <form><fieldset><legend>신청자</legend><label for="name">이름</label><input id="name" required>
          <button>신청 저장</button></fieldset></form><output id="status"></output></section></main>
    <script>
    document.querySelector('#next').onclick=()=>{document.querySelector('#class').closest('section').hidden=true;document.querySelector('#second').hidden=false;};
    document.querySelector('form').onsubmit=e=>{e.preventDefault();document.querySelector('#status').textContent=document.querySelector('#name').value+' 신청 완료';};
    </script>`,'android');
  const {page,finish}=await openArtifact(browser,html);
  await page.locator('#class[data-mo-rendered="event-card"]').waitFor();
  const date=page.locator('#class [data-mo-component-art="date"]');
  assert.equal(await date.getAttribute('aria-hidden'),'true');
  assert.match(await date.textContent(),/12월\s*05/);
  // Preserve a model-authored class poster with its date badge. Rendering a second badge obscures the schedule.
  await page.locator('#poster[data-mo-rendered="event-card"]').waitFor();
  assert.equal(await page.locator('#poster [data-mo-component-art]').count(),0);
  assert.ok(await page.getByText('흙 그릇 만들기',{exact:true}).first().isVisible());
  await page.getByRole('button',{name:'이 수업 신청'}).click();
  await page.locator('#second [data-mo-rendered="form-section"]').first().waitFor();
  const name=page.getByRole('textbox',{name:'이름'});
  await name.fill('도예 동아리');await name.press('Enter');
  assert.equal(await page.locator('#status').innerText(),'도예 동아리 신청 완료');
  await finish();
}

async function verifyTypographicCovers(job,browser){
  const body=`<main><section data-office-screen="0"><h1>서점의 신간</h1>
    <article id="book" data-mo-component="auto"><div class="cover" aria-hidden="true"><span>출판사</span><strong>선 위의 새</strong></div><h2 data-mo-part="title">선 위의 새</h2></article>
    <article id="wrapper" data-mo-component="auto"><div class="cover"><h2 data-mo-part="title">작은 숲</h2><button type="button">책 담기</button></div></article>
    </section></main>`;
  const {page,finish}=await openArtifact(browser,await build(job,['서점의 신간'],body,'ios'));
  const card=page.locator('#book'),art=card.locator('[data-mo-component-art="cover"]');
  await card.locator('.cover strong').waitFor();
  assert.equal(await card.getAttribute('data-mo-rendered'),'media-card');
  assert.equal(await art.count(),0);
  await page.locator('#wrapper [data-mo-component-art="cover"]').waitFor();
  await card.locator('.cover').evaluate(el=>el.remove());
  await art.waitFor();
  await card.evaluate(el=>el.insertAdjacentHTML('beforeend','<div class="album-cover" role="img" aria-label="작품 표지">작품 표지</div>'));
  await art.waitFor({state:'detached'});
  await card.locator('.album-cover').waitFor();
  // Board thumbnails are inert: the same detection must work without app execution.
  await page.addScriptTag({path:path.join(__dirname,'../dist/screen-components.js')});
  const counts=await page.evaluate(markup=>{
    const t=document.createElement('template');t.innerHTML=markup;
    OfficeScreenComponents.preview(t.content,OfficeScreenComponents.plan({brief:'도서 신간'}));
    return ['#book','#wrapper'].map(id=>t.content.querySelector(id).querySelectorAll('[data-mo-component-art="cover"]').length);
  },body);
  assert.deepEqual(counts,[0,1]);
  await finish();
}

async function verifyChipColors(browser){
  const page=await browser.newPage();
  try{
    for(const file of ['ui-kit-data','ui-kits'])await page.addScriptTag({path:path.join(__dirname,'../dist/'+file+'.js')});
    const html=await page.evaluate(()=>{
      const raw=`<!doctype html><html><head><style>
        body{color:#202020;background:#fff}.genre{background:#f3efe5}.dark{background:#242424;color:#f1f1f1}
        .custom{background:#143846;color:#fff0cb}
        </style></head><body><span class="genre mo-chip">에세이</span><div class="dark"><span class="mo-chip">야간</span></div>
        <span class="custom mo-chip"></span><button class="mo-chip" aria-pressed="true">선택</button></body></html>`;
      return OfficeDesignLibrary.apply(raw,'ionic',{platform:'ios',colorMode:'custom',colors:['#202020','#ffffff','#064230']});
    });
    await page.setContent(html);
    const css=selector=>page.locator(selector).evaluate(el=>[getComputedStyle(el).color,getComputedStyle(el).backgroundColor]);
    assert.deepEqual(await css('.genre'),['rgb(32, 32, 32)','rgb(243, 239, 229)']);
    assert.equal((await css('.dark .mo-chip'))[0],'rgb(241, 241, 241)');
    assert.deepEqual(await css('.custom'),['rgb(255, 240, 203)','rgb(20, 56, 70)']);
    assert.deepEqual(await css('button'),['rgb(255, 255, 255)','rgb(6, 66, 48)']);
  }finally{await page.close();}
}

(async()=>{
  const {job}=await import('../bridge/jobs.mjs');
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    await verifyWorkOrder(job,browser);
    await verifyWorkshop(job,browser);
    await verifyTypographicCovers(job,browser);
    await verifyChipColors(browser);
    console.log('Passed generated screens, authored and dynamic covers, inert previews, keyboard events, forms, persistence, narrow viewport and offline operation.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
