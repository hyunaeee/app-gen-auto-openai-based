// Run with the same Playwright installation as tests/browser-flow.cjs.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try {
    const page = await browser.newPage();
    await page.route('https://board.test/',route=>route.fulfill({contentType:'text/html',body:'<main id="board"></main>'}));
    await page.goto('https://board.test/');
    await page.addScriptTag({path:path.join(__dirname,'../dist/design-board.js')});
    const rows = await page.evaluate(() => {
      const html = `<!doctype html><html><head><style>.grid{display:grid}</style></head>
        <body><main>
          <section id="start"><h2>관람 안내</h2></section>
          <section id="profile" class="grid" hidden><label>표시명<input></label></section>
          <section id="admin" hidden><h2>검토함</h2></section>
          <section id="gallery" hidden><article>전시 A</article><article>전시 B</article></section>
          <section id="item" hidden><article>전시 한 점</article></section>
          <section id="share" hidden><h2>주소 복사</h2></section>
          <section id="dashboard" hidden></section>
        </main><script>function cards(state){page(state?'item':'gallery')}<\/script></body></html>`;
      const screens = ['관람 시작','관람객 프로필 작성','전시 승인 관리','전시 작품 카드','전시 소식 공유','대시보드 통계'];
      OfficeBoard.mount(document.querySelector('#board'),{id:'board-fixture',target:'web',generatedHtml:html},
        {screens,name:'전시',features:[]},{name:'시안',colors:['#30504a','#ffffff','#95cbb9']});
      return [...document.querySelectorAll('.board-frame')].map(frame => {
        const preview = frame.querySelector('iframe'), parsed = document.createElement('template');
        parsed.innerHTML = preview.srcdoc;
        const section = parsed.content.querySelector('section[id]');
        return {id:section?.id,kind:frame.querySelector('.board-source').textContent,hidden:section?.hidden,
          display:section?.style.display,scripts:parsed.content.querySelectorAll('script').length,sandbox:preview.getAttribute('sandbox')};
      });
    });
    assert.deepEqual(rows.map(row=>row.id),['start','profile','admin','gallery','share',undefined]);
    assert.deepEqual(rows.map(row=>row.kind),[...Array(5).fill('저장된 화면'),'기획 시안']);
    assert.ok(rows.slice(0,5).every(row=>row.hidden===false));
    assert.ok(rows.every(row=>row.scripts===0 && row.sandbox===''));
    assert.equal(rows[1].display,'');
    await page.addScriptTag({path:path.join(__dirname,'../dist/screen-components.js')});
    await page.evaluate(()=>{
      const spec={name:'독립 서점',screens:['서점 찾기','신간 도서'],features:['서점에서 신간 찾기']};
      const source='<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main>'+
        '<section data-office-screen="0"><h1>서점 찾기</h1><article data-mo-component="auto"><h2>골목책방</h2></article></section>'+
        '<section data-office-screen="1" hidden><h1>신간 도서</h1><article data-mo-component="auto"><h2>겨울 정원</h2></article></section>'+
        '</main><script>document.body.dataset.appRan="yes";</script></body></html>';
      const project={id:'static-snapshot',target:'ios',generatedSpec:spec,brief:spec.name};
      project.generatedHtml=OfficeScreenComponents.apply(source,OfficeScreenComponents.plan(project));
      OfficeBoard.mount(document.querySelector('#board'),project,spec,{name:'시안',colors:['#202020','#ffffff','#303030']});
    });
    const snapshots=page.locator('.board-frame iframe');
    const store=snapshots.nth(0).contentFrame(),books=snapshots.nth(1).contentFrame();
    await store.locator('[data-mo-rendered="place-card"] [data-mo-component-art="store"] svg').waitFor();
    assert.equal(await books.locator('[data-mo-rendered="media-card"] [data-mo-component-art="cover"]').textContent(),'겨울 정원');
    for(const frame of [store,books]){
      assert.equal(await frame.locator('script').count(),0);
      assert.equal(await frame.locator('body').getAttribute('data-app-ran'),null);
    }
    await page.addScriptTag({path:path.join(__dirname,'../dist/ui-kit-data.js')});
    await page.addScriptTag({path:path.join(__dirname,'../dist/ui-kits.js')});
    await page.addScriptTag({path:path.join(__dirname,'../dist/gallery-references.js')});
    await page.addStyleTag({path:path.join(__dirname,'../dist/design-board.css')});
    const canvases=await page.evaluate(()=>{
      const host=document.querySelector('#board');
      host.style.width='550px';
      const project={id:'wire',target:'web',wireLayout:1,generatedHtml:'<main><section data-office-screen="1">저장된 파란 화면</section></main>'};
      const spec={name:'동네 독서 모임',audience:'독자',features:['함께 읽을 책 고르기','독서 감상 작성'],screens:['책 목록','감상 작성','작성 완료'],
        userFlow:[{screen:'책 목록',action:'함께 읽을 책을 고른다'},{screen:'감상 작성',action:'책의 감상을 작성한다'},{screen:'작성 완료',action:'저장한 감상을 확인한다'}]};
      const design={colors:['#0030aa','#ffffff','#f70030']};
      const mount=wireframe=>OfficeBoard.mount(host,project,spec,design,{embedded:true,wireframe});
      const selected=()=>host.querySelector('.board-frame:not([hidden])');
      const source=()=>new DOMParser().parseFromString(selected().querySelector('iframe').srcdoc,'text/html');
      let dispose=mount(true);
      const initial={title:selected().querySelector('.board-caption').textContent,note:host.querySelector('.board-inspector p').textContent,
        side:source().body.className,type:source().querySelector('main').dataset.view,ink:source().querySelector('style').textContent,
        headings:host.querySelectorAll('.board-heading a').length,width:selected().getBoundingClientRect().width};
      host.querySelector('[data-guides]').click();
      if(!source().querySelector('.wire-guides[aria-hidden="true"]'))throw Error('Missing optional column guides');
      host.querySelector('[data-guides]').click();
      if(source().querySelector('.wire-guides'))throw Error('Grid guide failed to hide');
      const gridDocument=selected().querySelector('iframe').srcdoc;
      host.querySelector('[data-layer="1"]').click();
      const form=source().querySelector('.field-label')?.textContent;
      host.querySelector('[data-zoom="in"]').click();
      const zoom=host.querySelector('[data-scale]').textContent;
      host.querySelector('[data-full]').click();
      const expanded=host.querySelector('dialog').open;
      dispose();
      const dialogs=host.querySelectorAll('dialog').length;
      project.wireLayout=2;dispose=mount(true);
      const restored=selected().querySelector('.board-caption').textContent;
      const card=source().body.className,restoredZoom=host.querySelector('[data-scale]').textContent;
      dispose();dispose=mount(false);
      const actual=selected().querySelector('iframe').srcdoc.includes('저장된 파란 화면');
      const kind=selected().querySelector('.board-source').textContent;
      dispose();
      return {initial,form,expanded,zoom,dialogs,restored,card,restoredZoom,actual,kind,gridDocument};
    });
    assert.equal(canvases.initial.title,'책 목록');
    assert.equal(canvases.initial.note,'함께 읽을 책을 고른다');
    assert.equal(canvases.initial.side,'side');
    assert.equal(canvases.initial.type,'list');
    assert.doesNotMatch(canvases.initial.ink,/#0030aa|#f70030/i);
    assert.equal(canvases.initial.headings,0);
    assert.ok(canvases.initial.width>470);
    assert.match(canvases.form,/책의 감상/);
    assert.ok(canvases.expanded);assert.equal(canvases.dialogs,0);
    assert.equal(canvases.restored,'감상 작성');assert.equal(canvases.card,'cards');
    assert.equal(canvases.zoom,canvases.restoredZoom);
    assert.ok(canvases.actual);assert.equal(canvases.kind,'저장된 화면');
    const appCandidate=await page.evaluate(()=>{
      const spec={name:'소비 기록',audience:'생활비를 기록하는 사람',screens:['홈','거래 내역','통계','기록 추가'],features:['생활비 확인','거래 필터링','지출 분석','지출 입력'],
        userFlow:[{screen:'홈',action:'최근 지출을 본다'},{screen:'기록 추가',action:'지출을 입력한다'}]};
      const design={id:0,name:'흐름',layout:'grid',colors:['#171717','#ffffff','#ababab'],kitId:'material',galleryId:'app-payment',platform:'android'};
      const host=document.querySelector('#board');
      host.innerHTML='<div data-candidate-thumb="0"></div>';
      const dispose=OfficeBoard.mountCandidates(host,{target:'android'},spec,[design]);
      const html=host.querySelector('iframe').srcdoc;
      dispose();return html;
    });
    await page.setViewportSize({width:390,height:844});
    await page.setContent(appCandidate);
    const mobile=await page.evaluate(()=>{
      const nav=document.querySelector('nav.mo-app-nav');
      return {labels:[...nav.children].map(el=>el.textContent),active:nav.querySelector('[aria-current]').textContent,
        bottom:nav.getBoundingClientRect().bottom,height:nav.firstElementChild.getBoundingClientRect().height,
        gap:getComputedStyle(document.querySelector('.candidate-item')).gap};
    });
    assert.deepEqual(mobile.labels,['홈','거래 내역','통계']);
    assert.equal(mobile.active,'홈');assert.equal(mobile.bottom,844);assert.ok(mobile.height>=48);
    assert.equal(mobile.gap,'9px'); // Gap measured from the saved payment reference.
    for(const width of [320,390,640,1280]){
      await page.setViewportSize({width,height:800});
      await page.setContent(canvases.gridDocument);
      const metrics=await page.evaluate(()=>{
        const grid=document.querySelector('.mo-screen-grid'),style=getComputedStyle(grid),main=grid.querySelector('main').getBoundingClientRect();
        return {tracks:style.gridTemplateColumns.split(' ').map(parseFloat),gutter:parseFloat(style.columnGap),margin:parseFloat(style.paddingLeft),left:main.left,right:main.right,
          headerLeft:document.querySelector('header i').getBoundingClientRect().left,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      const mobile=width<640,columns=mobile?4:12,margin=mobile?16:32,gutter=mobile?16:24;
      assert.deepEqual([metrics.tracks.length,metrics.margin,metrics.gutter,metrics.headerLeft,metrics.overflow],[columns,margin,gutter,margin,false]);
      const track=(width-2*margin-(columns-1)*gutter)/columns;
      assert.ok(metrics.tracks.every(value=>Math.abs(value-track)<.1));
      assert.ok(Math.abs(metrics.left-(mobile?margin:margin+3*(track+gutter)))<.1);
      assert.ok(Math.abs(metrics.right-(width-margin))<.1);
    }
    await page.goto('https://board.test/');
    for(const script of ['ui-kit-data','ui-kits','gallery-references','engine'])await page.addScriptTag({path:path.join(__dirname,'../dist/'+script+'.js')});
    const buttons=await page.evaluate(async()=>{
      const project=OfficeEngine.createProject('지출 내역을 기록하는 앱','guided','android');
      const measured=async()=> (await OfficeEngine.verifyArtifact(project)).checks.find(c=>c.label==='앱 터치 영역');
      const good=await measured();
      const tiny='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>기록</title><style>.tiny{width:12px;height:12px;min-width:12px;min-height:12px;padding:0;border:0}</style></head><body><main><h1>기록</h1><button class="tiny" aria-label="새 기록">+</button></main></body></html>';
      project.generatedHtml=OfficeEngine.applyProjectKit(project,tiny);
      return {good,bad:await measured()};
    });
    assert.ok(buttons.good?.ok,buttons.good?.detail);
    assert.equal(buttons.bad?.ok,false);assert.match(buttons.bad.detail,/새 기록 12×12/);
    console.log('Passed saved routes, sandbox, responsive frames, mobile destinations, gallery metrics and touch-target review.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
