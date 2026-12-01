// By default the account and device responses are fixtures. --device-project FOLDER checks the supplied build on an Android emulator.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const origin='http://127.0.0.1:4318';
const bridge='http://127.0.0.1:4317';
const subject='A'.repeat(43);
const journey={label:'습득한 물건을 기록',steps:[
  {action:'click',selector:'#save',value:''},
  {action:'assertText',selector:'#found',value:'기록 완료'}
]};

function seedVault(){
  window.OfficeProjectVault=class extends window.OfficeProjectVault{
    constructor(...args){super(...args);this.pc=null;}
    async sync(){}
    async open(...args){
      await super.open(...args);
      const project=OfficeEngine.createProject('도서관 분실물 앱','guided','ios');
      const screen=version=>`<!doctype html><html lang="ko"><head><title>분실물 수첩</title>
        <meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body><main><h1>${version}</h1><button id="save">기록하기</button><p id="found"></p></main>
        <script>document.querySelector('#save').onclick=()=>document.querySelector('#found').textContent='기록 완료';</script></body></html>`;
      Object.assign(project,{id:'p-android-device',name:'분실물 수첩',stage:4,planned:true,mobileReviewVersion:1,designIndex:0,
        generatedSpec:{name:'분실물 수첩',description:'도서관에서 습득한 물건을 기록합니다.',audience:'도서관 직원',
          features:['습득물 기록'],screens:['습득물'],mobileJourney:window.fixtureJourney},
        prototypeHtml:screen('기능 초안 원본'),generatedHtml:screen('최종 시안 원본')});
      const supplied=window.deviceProject;
      if(supplied)Object.assign(project,{brief:supplied.spec.description,name:supplied.spec.name,target:'android',
        generatedSpec:supplied.spec,prototypeHtml:supplied.prototypeHtml,generatedHtml:supplied.finalHtml});
      if(!await this.read(project.id))await this.save(project);
    }
  };
}

async function exercise(browser,view,available,supplied){
  const context=await browser.newContext({serviceWorkers:'block'});
  const payloads=[];
  let deliver;
  try{
    await context.addInitScript(data=>{
      if(window===window.top){window.fixtureJourney=data.journey;window.deviceProject=data.supplied;}
    },{journey,supplied});
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data),headers:{
        'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}});
      if(url.origin===bridge){
        if(request.method()==='OPTIONS')return json({});
        if(url.pathname==='/connect')return json({assertion:'fixture',publicKey:'fixture',token:'local-fixture',
          installationId:subject,vaultKey:Buffer.alloc(32,1).toString('base64url'),mobileReviewVersion:1,...(available?{androidEmulator:1}:{})});
        if(url.pathname==='/api/android-emulator'){
          assert.equal(request.method(),'POST');
          assert.equal(request.headers().authorization,'Bearer local-fixture');
          payloads.push(request.postDataJSON());
          if(supplied){
            const {verifyAndroidEmulator}=await import('../bridge/android-emulator.mjs');
            try{return await json(await verifyAndroidEmulator(payloads.at(-1)));}
            catch(error){return json({code:error.code,reason:error.message},error.status||503);}
          }
          const reply=await new Promise(resolve=>{deliver=resolve;});
          return json(reply.body,reply.status);
        }
        return json({reason:'Unexpected fixture endpoint'},404);
      }
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/api/session')return json(request.method()==='GET'?{nonce:'n'.repeat(43)}:{subject,role:'owner',isOwner:true});
      if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:view});
      if(url.pathname==='/device-fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+seedVault.toString()+')()'});
      if(!/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
      try{await route.fulfill({path:path.join(root,'dist',url.pathname)});}catch{await route.fulfill({status:404});}
    });
    const page=await context.newPage();
    await page.goto(origin);
    await page.getByRole('button',{name:'최근 작업 이어가기'}).click();
    const button=()=>page.getByRole('button',{name:'Android 가상 기기에서 확인',exact:true});
    await page.locator('.stage-panel').waitFor();
    if(!available){
      assert.equal(await page.evaluate(()=>OfficeConnection.workspace.androidEmulator),0);
      assert.equal(await button().count(),0);
      assert.equal(payloads.length,0);
      return;
    }
    const panel=page.locator('[data-android-review]');
    if(supplied){
      assert.equal(await panel.getAttribute('data-android-review'),'final');
      await button().click();
      const status=panel.locator('[data-state="passed"],[data-state="failed"]');
      await status.waitFor({timeout:660000});
      assert.equal(await status.getAttribute('data-state'),'passed',await status.innerText());
      assert.equal(payloads.length,1);
      assert.deepEqual(payloads[0].journey,supplied.spec.mobileJourney);
      console.log(supplied.spec.name,await status.innerText());
      return;
    }
    async function start(){
      const outbound=page.waitForRequest(req=>req.url()===bridge+'/api/android-emulator'&&req.method()==='POST');
      await button().click();
      await outbound;
      await panel.locator('[data-state=running]').waitFor();
      assert.equal(await button().isDisabled(),true);
    }
    await start();
    assert.deepEqual(Object.keys(payloads[0]).sort(),['html','journey']);
    assert.deepEqual(payloads[0].journey,journey);
    assert.match(payloads[0].html,/Content-Security-Policy/);
    assert.match(payloads[0].html,/최종 시안 원본/);
    deliver({body:{device:'테스트용 AVD',ok:true,label:journey.label,detail:'기록 완료'}});
    await panel.locator('[data-state=passed]').waitFor();
    assert.match(await panel.innerText(),/동선 통과 · 테스트용 AVD · 기록 완료/);
    await page.locator('[data-act=step][data-step="2"]').first().click();
    assert.equal(await panel.getAttribute('data-android-review'),'prototype');
    assert.equal(await panel.locator('[data-state=passed]').count(),0);
    await start();
    assert.match(payloads[1].html,/기능 초안 원본/);
    deliver({body:{device:'테스트용 AVD',ok:false,label:journey.label,detail:'물건 이름을 찾지 못했습니다.'}});
    await panel.locator('[data-state=failed]').waitFor();
    assert.match(await panel.innerText(),/동선 확인 실패.*물건 이름/);
    await start();
    deliver({status:503,body:{code:'android_sdk_missing',reason:'Android SDK의 adb를 찾을 수 없습니다.'}});
    await panel.locator('[data-state=failed]').waitFor();
    assert.match(await panel.innerText(),/Android SDK의 adb를 찾을 수 없습니다/);
  }finally{if(deliver)deliver({body:{ok:false}});await context.close();}
}

async function run(){
  const option=process.argv.indexOf('--device-project');
  let supplied;
  if(option!==-1){
    const folder=process.argv[option+1];
    if(!folder)throw Error('Usage: node tests/android-emulator-ui.cjs --device-project FOLDER');
    const [spec,prototypeHtml,finalHtml]=await Promise.all(['plan.json','prototype.html','final.html']
      .map(filename=>fs.readFile(path.join(folder,filename),'utf8')));
    supplied={spec:JSON.parse(spec),prototypeHtml,finalHtml};
    assert.ok(supplied.spec.mobileJourney?.steps?.length,'The supplied project needs an approved mobile journey');
  }
  const view=(await fs.readFile(path.join(root,'views/studio.html'),'utf8')).replace(
    '<script defer src="/studio.js">','<script defer src="/device-fixture.js"></script><script defer src="/studio.js">');
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
  try{
    if(supplied){await exercise(browser,view,true,supplied);return;}
    await exercise(browser,view,true);
    await exercise(browser,view,false);
    console.log('Android device button sends the selected version and handles progress, pass, journey failure, missing SDK, and an older launcher.');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
