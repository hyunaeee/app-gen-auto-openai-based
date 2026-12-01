// Open the project row through the normal studio. Only the account and vault are fixtures.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:4318';
function accountFixture(){
  const session={isOwner:true,subject:'A'.repeat(43),vaultKey:btoa('1'.repeat(32))};
  window.calls=[];
  window.OfficeConnection={workspace:session,async ensure(){return session;},async api(name){
    if(name==='vault/usage')return {records:[],bytes:0};
    window.calls.push(name);throw Error('Unexpected generator call');
  }};
  const spec={name:'음악 산책',description:'공연과 후기를 확인합니다.',audience:'공연 관객',
    screens:['공연 목록','공연 상세'],features:['공연 찾기','공연 보기'],
    userFlow:[{screen:'공연 목록',action:'공연을 고릅니다.',trigger:{kind:'item',label:'공연 선택'}},
      {screen:'공연 상세',action:'고른 공연을 확인합니다.',trigger:{kind:'none',label:''}}],
    sampleData:{collections:[{screen:'공연 목록',records:[{name:'여름 산책',detail:'작은 강당',children:[]},
      {name:'가을 저녁',detail:'대학로',children:[]},{name:'겨울 오후',detail:'도서관',children:[]}]}]}};
  const artifact=version=>'<html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>button{padding:12px}main{min-height:1350px}</style></head>'+
    '<body><main id="start"><h1>'+version+' 공연</h1><button id="pick">가을 저녁 열기</button></main>'+
    '<section id="detail" hidden><h2>공연 후기</h2><button id="back">공연 목록으로</button></section><button id="end">마지막 안내</button>'+
    '<script>pick.onclick=()=>{start.hidden=true;detail.hidden=false;back.focus()};back.onclick=()=>{start.hidden=false;detail.hidden=true};end.onclick=()=>end.textContent="확인했습니다";</script></body></html>';
  const projects=['ios','android','web'].flatMap(target=>[1,2,3,4,5].map(stage=>{
    const p=OfficeEngine.createProject('공연을 찾아보는 앱','guided',target);
    Object.assign(p,{id:'p-player-'+target+stage,name:target+' '+stage,planned:true,stage,generatedSpec:spec,wireLayout:0});
    if(stage===4 && target!=='web'){
      p.mobileReviewVersion=1;
      p.generatedSpec={...spec,mobileJourney:{label:'공연 후기 열기',steps:[
        {action:'click',selector:'#pick',value:''},{action:'assertText',selector:'#detail',value:'공연 후기'}
      ]}};
    }
    if(stage>=2)p.prototypeHtml=artifact('초안');
    if(stage>=4)p.generatedHtml=artifact('완성');
    return p;
  }));
  window.OfficeProjectVault=class extends window.OfficeProjectVault{
    constructor(...args){super(...args);this.pc=null;}
    async sync(){}
    async load(){return projects;}
  };
}

async function assertDevice(host,target){
  const selector=target==='web'?'.board-runtime-web':'.board-runtime-device';
  const shell=host.locator(selector+':visible').first();await shell.waitFor();
  const frame=shell.locator('iframe').first();await frame.waitFor();
  await frame.scrollIntoViewIfNeeded();
  const box=await frame.boundingBox();assert.ok(box.width>=215&&box.height>=210,'Readable content area '+JSON.stringify(box));
  if(target==='web')assert.equal(await host.locator('.board-runtime-device:visible').count(),0);
  return frame;
}
async function clickRuntime(host,target,version,canSwitch=false){
  const el=await assertDevice(host,target),frame=el.contentFrame();
  const sandbox=(await el.getAttribute('sandbox')).split(/\s+/);
  assert.ok(sandbox.includes('allow-scripts')&&!sandbox.includes('allow-same-origin'));
  await frame.getByRole('heading',{name:version+' 공연',exact:true}).waitFor();
  const pick=frame.getByRole('button',{name:'가을 저녁 열기'});
  await pick.scrollIntoViewIfNeeded();
  await pick.click();
  await frame.getByRole('heading',{name:'공연 후기'}).waitFor();
  await frame.getByRole('button',{name:'공연 목록으로'}).click();
  const bottom=frame.getByRole('button',{name:'마지막 안내'});
  await bottom.scrollIntoViewIfNeeded();await bottom.click();
  const confirmation=frame.getByRole('button',{name:'확인했습니다'});await confirmation.waitFor();
  assert.ok(await confirmation.evaluate(node=>node.ownerDocument.scrollingElement.scrollTop>0));
  const picker=host.getByRole('combobox',{name:'미리보기 기기'});
  assert.equal(await picker.count(),canSwitch?1:0);
  if(canSwitch){
    const other=target==='ios'?'android':'ios';
    const sizes={ios:[390,782],android:[376,780]};
    assert.equal(await picker.inputValue(),target);
    const measure=()=>confirmation.evaluate(node=>[node.ownerDocument.defaultView.innerWidth,node.ownerDocument.defaultView.innerHeight]);
    assert.deepEqual(await measure(),sizes[target]);
    for(const device of [other,target]){
      await picker.selectOption(device);
      const bezel=device==='ios'?'device-iphone-14-pro':'device-google-pixel-6-pro';
      assert.ok(await host.locator('.board-run-canvas .'+bezel).isVisible());
      assert.deepEqual(await measure(),sizes[device]);
      assert.ok(await confirmation.evaluate(node=>node.ownerDocument.scrollingElement.scrollTop>0),'Changing preview must retain the active app and scroll');
    }
  }
  const expand=host.locator('[data-expand-app]:visible');
  if(await expand.count()){
    await expand.click();assert.equal(await expand.getAttribute('aria-expanded'),'true');
    await confirmation.waitFor();
    await expand.click();assert.equal(await expand.getAttribute('aria-expanded'),'false');
    await confirmation.waitFor();
  }
}
async function clickWire(host,target){
  const frame=()=>host.locator('.board-frame.wire-live:visible iframe').contentFrame();
  if(target==='web')assert.equal(await host.locator('.board-runtime-device:visible').count(),0);
  else await assertDevice(host,target);
  await frame().getByRole('button',{name:'가을 저녁',exact:true}).click();
  await frame().getByRole('heading',{name:'공연 상세',level:1,exact:true}).waitFor();
  await frame().getByText('가을 저녁',{exact:true}).first().waitFor();
}
async function selectCandidate(page,host){
  const selector='[data-board-panel="screens"] .board-frame.wire-live:visible iframe';
  const composition=()=>host.locator(selector).contentFrame().locator('[data-mo-composition]').getAttribute('data-mo-composition');
  const current=await composition(),options=page.getByRole('radiogroup',{name:'디자인 후보'}).getByRole('radio');assert.equal(await options.count(),5);
  const other=options.and(page.locator('[aria-checked=false]')).first(),id=await other.getAttribute('data-index');
  await other.click();
  await page.waitForFunction(id=>document.querySelector('.design[data-index="'+id+'"]')?.getAttribute('aria-checked')==='true',id);
  assert.notEqual(await composition(),current);
  const cue=host.locator(selector).contentFrame().getByRole('button',{name:'공연 상세',exact:true}).first();
  await cue.scrollIntoViewIfNeeded();await cue.click();
  await host.locator('[data-board-panel="screens"] .board-frame.wire-live:visible .board-caption').filter({hasText:'공연 상세'}).waitFor();
}
async function run(){
  // The scaled phone frame holds a sandboxed app. Keep that frame in-process so Playwright's click coordinates stay exact.
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true,args:['--disable-features=IsolateSandboxedIframes']});
  try{
    const page=await browser.newPage(),errors=[];page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
    const html=(await fs.readFile(path.join(root,'views/studio.html'),'utf8')).replace('<script defer src="/studio.js">','<script defer src="/qa-account.js"></script><script defer src="/studio.js">');
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
      if(url.pathname==='/qa-account.js')return route.fulfill({contentType:'text/javascript',body:'('+accountFixture.toString()+')()'});
      if(url.pathname==='/connection.js')return route.fulfill({contentType:'text/javascript',body:''});
      if(!/^\/(assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
      try{await route.fulfill({path:path.join(root,'dist',url.pathname)});}catch{await route.fulfill({status:404});}
    });
    for(const [width,target,stage] of [[1440,'ios',1],[390,'web',1],[390,'android',2],
      [1440,'ios',3],[1440,'web',4],[390,'ios',4],[320,'android',4],[320,'android',5],[1440,'web',5]]){
      const title=target+' '+stage,label=width+'px '+title;
      try{
        await page.setViewportSize({width,height:900});await page.goto(origin+'/#library');
        await page.locator('.project-row').filter({has:page.getByText(title,{exact:true})}).click();
        const toggle=page.locator('[data-act="toggle-board"]');await toggle.waitFor();
        if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
        const board=page.locator('#project-board');await board.waitFor();
        if(stage===1)await clickWire(board,target);
        else{
          const play=board.locator('[data-board-mode="app"]');await play.waitFor();
          if(stage===3){await selectCandidate(page,board);await play.click();}else assert.equal(await play.getAttribute('aria-pressed'),'true');
          await clickRuntime(board,target,stage<4?'초안':'완성',stage===4&&target!=='web');
          await board.locator('[data-board-mode="wire"]').click();await clickWire(board,target);
          if(stage===4){
            const id='p-player-'+target+stage;await page.goto(origin+'/#board/'+id);
            const standalone=page.locator('.board-workspace');await standalone.locator('[data-board-mode="app"]').click();
            await clickRuntime(standalone,target,'완성',target!=='web');
          }
        }
        if(stage===5)await clickRuntime(page.locator('[data-finished-project]'),target,'완성');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page overflow');
      }catch(e){
        const state=await page.locator('#project-board').evaluate(node=>({counter:node.querySelector('.wire-counter')?.textContent,
          frames:[...node.querySelectorAll('.board-frame')].map(f=>[f.className,f.hidden,f.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent])})).catch(()=>null);
        throw Error(label+': '+e.message+' '+JSON.stringify([state,errors]));
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.calls),[]);
    console.log('Passed studio and standalone boards, app and wire actions, scrolling, phone and web previews at 320/390/1440px.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
