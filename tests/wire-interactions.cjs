// Exercise the same preview component served by the public gallery. All fixture
// projects live only in this page's DOM. Pass --live to check the production site.
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const dist = path.join(__dirname, '../dist');
const live = process.argv.includes('--live');
const origin = live ? 'https://me-owner.vercel.app' : 'https://wire-board.test';
const entry = origin + '/samples/design-methods/wireframe.html';
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2'};

const screens = ['예약 완료', '신청서 작성', '공연 목록', '무대 상세', '동행 안내'];
const performance = {
  name:'골목 공연', audience:'공연 관객', description:'공연과 좌석을 고르고 예약합니다.',
  screens, features:['공연 고르기','관람 예약'],
  userFlow:[
    {screen:screens[2],action:'보고 싶은 공연을 고릅니다.',trigger:{kind:'item',label:'공연 고르기'}},
    {screen:screens[3],action:'좌석 예약을 시작합니다.',trigger:{kind:'button',label:'좌석 예약'}},
    {screen:screens[1],action:'관람 인원을 확인합니다.',trigger:{kind:'button',label:'인원 확인'}},
    {screen:screens[1],action:'신청서를 제출합니다.',trigger:{kind:'button',label:'신청 제출'}},
    {screen:screens[0],action:'예약 번호를 확인합니다.',trigger:{kind:'none',label:''}}
  ],
  sampleData:{collections:[{screen:screens[2],records:[
    {name:'밤의 현악회',detail:'소극장 · 저녁 공연'},
    {name:'주말 재즈',detail:'광장 · 오후 공연'}
  ]}]}
};

async function loadLocal(page){
  await page.route(origin+'/**', async route=>{
    const relative=decodeURIComponent(new URL(route.request().url()).pathname);
    const filename=path.resolve(dist,'.'+relative);
    if(!filename.startsWith(dist+path.sep))return route.abort();
    try{
      const body=await readFile(filename);
      await route.fulfill({body,contentType:mime[path.extname(filename)]||'application/octet-stream'});
    }catch{await route.fulfill({status:404,body:'Fixture asset unavailable'});}
  });
}

async function mountFixture(page,{spec,wireframe=true,embedded=true,id='two-step-form',generatedHtml}){
  await page.evaluate(({spec,wireframe,embedded,id,generatedHtml})=>{
    // The publicly mounted bookshop stays intact. Use an isolated host for the other project.
    document.body.querySelector('main').hidden=true;
    window.disposeTestBoard?.();
    document.querySelector('#interaction-fixture')?.remove();
    const host=document.createElement('main');host.id='interaction-fixture';
    document.body.append(host);
    window.disposeTestBoard=OfficeBoard.mount(host,{id,target:'web',generatedHtml},spec,
      {name:'시안',colors:['#222222','#ffffff','#aaaaaa']},{embedded,wireframe});
  },{spec,wireframe,embedded,id,generatedHtml});
  return page.locator('#interaction-fixture');
}

const selected=board=>board.locator('.board-frame:not([hidden]) iframe').contentFrame();
const counter=board=>board.locator('.wire-counter');
async function step(board,title,number){
  await selected(board).getByRole('heading',{name:title,exact:true,level:1}).waitFor();
  await counter(board).filter({hasText:number}).waitFor();
}
async function checkBookshop(page){
  await page.goto(entry);
  const board=page.locator('#sample-board');
  const directory=process.env.WIRE_CAPTURE_DIR;
  const capture=async name=>{
    if(!directory||page.viewportSize().width!==1280)return;
    await selected(board).locator('main[data-view]').screenshot({path:path.join(directory,name+'.png'),animations:'disabled'});
  };
  await step(board,'우리 동네 서점','1 / 3');
  const shop=selected(board).getByRole('button',{name:'초록문서점',exact:true});
  await shop.focus();await capture('click-shop-01');
  await shop.click();await step(board,'서점의 신간','2 / 3');
  const preview=selected(board);
  await preview.getByText('고사리의 안부',{exact:true}).waitFor();
  assert.equal(await preview.getByText('골목을 걷는 문장들',{exact:true}).count(),0);
  const save=preview.getByRole('group',{name:'씨앗을 세는 저녁',exact:true}).getByRole('button',{name:'책장에 담기',exact:true});
  await save.focus();await capture('click-shop-02');await page.keyboard.press('Enter');
  await step(board,'내 책장','3 / 3');
  await selected(board).getByText('씨앗을 세는 저녁',{exact:true}).waitFor();
  if(directory)await board.locator('.board-embed-heading h3').click();
  await capture('click-shop-03');
  assert.equal(await selected(board).getByText('고사리의 안부',{exact:true}).count(),0);
  assert.equal(await board.locator('[data-wire-next]').isDisabled(),true);
  await board.locator('[data-layer="0"]').click();
  await selected(board).getByRole('button',{name:'물결서가',exact:true}).click();
  await selected(board).getByRole('group',{name:'창가의 여행자',exact:true}).getByRole('button',{name:'책장에 담기',exact:true}).click();
  await step(board,'내 책장','3 / 3');
  for(const name of ['씨앗을 세는 저녁','창가의 여행자'])await selected(board).getByText(name,{exact:true}).waitFor();
}
async function checkKeyboardAndDialog(page){
  const board=await mountFixture(page,{spec:performance});
  await step(board,'공연 목록','1 / 5');
  const venue=selected(board).getByRole('button',{name:/주말 재즈/});
  await venue.focus();await page.keyboard.press('Space');
  await step(board,'무대 상세','2 / 5');
  const selectedIframe=board.locator('.board-frame:not([hidden]) iframe');
  assert.equal(await selectedIframe.getAttribute('sandbox'),'allow-same-origin');
  assert.equal(await selected(board).locator('script').count(),0);
  await board.locator('[data-full]').click();
  const dialog=board.getByRole('dialog');
  const full=dialog.locator('iframe').contentFrame();
  await full.getByRole('button',{name:'좌석 예약',exact:true}).click();
  await full.getByRole('heading',{name:'신청서 작성',exact:true,level:1}).waitFor();
  const check=full.getByRole('button',{name:'인원 확인',exact:true});
  await check.focus();await page.keyboard.press('Enter');
  await full.getByRole('button',{name:'신청 제출',exact:true}).waitFor();
  assert.equal(await full.getByRole('button',{name:'인원 확인',exact:true}).count(),0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await step(board,'신청서 작성','4 / 5');
  await selected(board).getByRole('button',{name:'신청 제출',exact:true}).click();
  await step(board,'예약 완료','5 / 5');
  assert.equal(await selected(board).locator('[data-wire-hotspot]').count(),0);
  await board.locator('[data-wire-view="flow"]').click();
  assert.equal(await board.locator('.wire-route-card iframe').first().getAttribute('sandbox'),'');
  await board.locator('[data-wire-step="2"]').click();
  await selected(board).getByRole('button',{name:'인원 확인',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
}
async function checkOtherPreviews(page){
  const fieldSpec={name:'무대 메모',features:['메모 남기기'],screens:['메모 작성','작성 완료'],userFlow:[
    {screen:'메모 작성',action:'무대에 남길 메모를 입력합니다.',trigger:{kind:'field',label:'무대 메모'}},
    {screen:'작성 완료',action:'남긴 메모를 확인합니다.',trigger:{kind:'none',label:''}}
  ]};
  const form=await mountFixture(page,{spec:fieldSpec,id:'keyboard-field'});
  const field=selected(form).getByRole('textbox',{name:'무대 메모',exact:true});
  await field.fill('무대 오른쪽에 의자 두 개');await field.press('Enter');
  await step(form,'작성 완료','2 / 2');
  await selected(form).getByText('무대 오른쪽에 의자 두 개',{exact:false}).last().waitFor();
  await form.locator('[data-wire-prev]').click();
  assert.equal(await field.inputValue(),'무대 오른쪽에 의자 두 개');
  const oldSpec={...performance,userFlow:undefined};
  const old=await mountFixture(page,{spec:oldSpec,id:'old-no-route'});
  await old.locator('[data-layer="2"]').click();
  await selected(old).getByRole('heading',{level:1,name:'공연 목록'}).waitFor();
  assert.equal(await selected(old).locator('[data-wire-hotspot]').count(),0,'A project without a plan cannot invent a transition');
  const source='<html><body><main><section data-office-screen="0"><h1>예전 화면</h1><button>이전 화면에 저장된 버튼</button></section></main></body></html>';
  const saved=await mountFixture(page,{spec:{name:'예전 화면',screens:['예전 화면'],features:[]},wireframe:false,id:'old-stored',generatedHtml:source});
  const raw=saved.locator('.board-frame iframe');
  assert.equal(await raw.getAttribute('sandbox'),'');
  await raw.contentFrame().getByText('이전 화면에 저장된 버튼').waitFor();
  assert.equal(await raw.contentFrame().locator('[data-wire-hotspot]').count(),0);
  await saved.locator('[data-full]').click();
  assert.equal(await saved.getByRole('dialog').locator('iframe').getAttribute('sandbox'),'');
}

async function checkChildOfDetail(page){
  const shops=[
    {name:'흙 공방',detail:'도예',children:['백자 만들기','접시 빚기']},
    {name:'유리 공방',detail:'유리 세공',children:['나만의 유리잔','불꽃 유리']},
    {name:'종이 공방',detail:'수제 제본',children:['종이 염색','책 엮기']}
  ];
  for(const kind of ['item','button']){
    const screen=kind==='item'?'수업 상세':'내 보관함';
    const spec={name:'주말 공방',features:['공방별 수업 찾기'],screens:['공방 목록','공방 상세',screen],
      userFlow:[
        {screen:'공방 목록',action:'공방을 고릅니다.',trigger:{kind:'item',label:'공방 선택'}},
        {screen:'공방 상세',action:kind==='item'?'수업을 선택합니다.':'수업을 보관함에 담습니다.',trigger:{kind,label:kind==='item'?'수업 선택':'보관함에 담기'}},
        {screen,action:'선택한 수업을 확인합니다.',trigger:{kind:'none',label:''}}
      ],
      sampleData:{collections:[{id:'workshops',screen:'공방 목록',kind:'related',saved:'children',records:shops}]}
    };
    const board=await mountFixture(page,{spec,id:'single-collection-'+kind});
    const preview=selected(board);
    await preview.getByRole('button',{name:'유리 공방',exact:true}).click();
    await step(board,'공방 상세','2 / 3');
    await preview.getByRole('heading',{name:'유리 공방',exact:true,level:2}).waitFor();
    assert.equal(await preview.getByText('백자 만들기',{exact:true}).count(),0);
    if(kind==='item')await preview.getByRole('button',{name:'불꽃 유리',exact:true}).click();
    else await preview.getByRole('group',{name:'불꽃 유리',exact:true}).getByRole('button',{name:'보관함에 담기',exact:true}).click();
    await step(board,screen,'3 / 3');
    await preview.getByText('불꽃 유리',{exact:true}).first().waitFor();
    assert.equal(await preview.getByText('나만의 유리잔',{exact:true}).count(),0,'Only the chosen class should carry forward');
    assert.equal(await preview.getByText('흙 공방',{exact:true}).count(),0);
  }
}
async function main(){
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:900},locale:'ko-KR',deviceScaleFactor:process.env.WIRE_CAPTURE_DIR?2:1});
      page.setDefaultTimeout(8000);
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      if(!live)await loadLocal(page);
      await checkBookshop(page);
      await checkOtherPreviews(page);
      await checkKeyboardAndDialog(page);
      await checkChildOfDetail(page);
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('Verified real in-frame bookshop and reservation clicks, repeated steps, keyboard, enlarged view, terminal step and static legacy previews at 390px and 1280px'+(live?' on production.':' locally.'));
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
