// Start in the real studio with an empty encrypted vault. Only the account and model responses are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:4318';
const feature = '분실물 등록';
const journey = {
  label: '등록한 물건을 분실물 목록에서 확인',
  steps: [
    {action:'fill', selector:'#item-name', value:'파란 우산'},
    {action:'click', selector:'#add-item', value:''},
    {action:'assertText', selector:'#lost-items', value:'파란 우산'}
  ]
};
const brief = '도서관에서 발견한 물건을 등록하고 분실물 목록에서 이름을 확인하는 앱';
const plan = {
  spec: {
    name:'도서관 분실물 수첩', description:brief, audience:'도서관 안내 직원',
    features:[feature], screens:['물건 등록', '분실물 목록'],
    featureDetails:[{name:feature, screen:'물건 등록', actor:'안내 직원', action:'물건 이름을 입력해 등록합니다.',
      precondition:'물건 등록 화면을 엽니다.', outcome:'분실물 목록에 물건이 나타납니다.',
      acceptance:['등록한 물건 이름이 목록에 표시됩니다.'], sourceIds:[]}],
    dataSources:[], mobileJourney:journey,
    userFlow:[
      {screen:'물건 등록', action:'발견한 물건의 이름을 적습니다.', trigger:{kind:'field',label:'물건 이름'}},
      {screen:'물건 등록', action:'분실물로 등록합니다.', trigger:{kind:'button',label:'물건 등록'}},
      {screen:'분실물 목록', action:'방금 등록한 이름을 확인합니다.', trigger:{kind:'none',label:''}}
    ]
  },
  questions:[], recommendations:{wireLayout:0}
};

function buildOutput(broken) {
  // The building model's test only checks the receipt. The separate plan checks the actual item.
  const featureTest = {
    feature, label:'접수 완료 문구 확인',
    steps:[...journey.steps.slice(0,2), {action:'assertText',selector:'#receipt',value:'접수했습니다.'}]
  };
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>도서관 분실물 수첩</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>:root{--ink:#18364b}body{font-family:sans-serif;margin:16px;color:var(--ink)}
    form{display:grid;gap:12px}input,button{min-height:48px;font:inherit}main{max-width:32rem;margin:auto}</style>
    </head><body><main><section data-office-screen="0"><h1>물건 등록</h1><form id="new-item">
    <label for="item-name">물건 이름</label><input id="item-name" required><button id="add-item">물건 등록</button>
    </form><p role="status" id="receipt"></p></section><section data-office-screen="1"><h2>분실물 목록</h2>
    <ul id="lost-items"></ul></section></main><script>
    document.querySelector('#new-item').addEventListener('submit', event => {
      event.preventDefault();
      const item=document.createElement('li'), input=document.querySelector('#item-name');
      item.textContent=${broken ? "window.innerWidth===376?'이름 누락':input.value" : 'input.value'};
      document.querySelector('#lost-items').append(item);
      document.querySelector('#receipt').textContent='접수했습니다.';
      input.value='';
    });
    </script></body></html>`;
  return {html,acceptanceTests:[featureTest]};
}

function installLocalAccount() {
  const workspace = {subject:'A'.repeat(43), isOwner:true, vaultKey:btoa('0'.repeat(32)), mobileReviewVersion:1};
  window.mobileCalls = [];
  window.OfficeConnection = {
    workspace,
    async ensure(){return workspace;},
    async api(name,input){
      mobileCalls.push({name,phase:input.phase,target:input.target,version:input.mobileReviewVersion,
        journey:input.spec?.mobileJourney,feedback:input.checks});
      if(name==='plan'){
        if(input.target!=='web')return mobileFixture.plan;
        const {mobileJourney,...spec}=mobileFixture.plan.spec;
        return {...mobileFixture.plan,spec};
      }
      if(name==='build')return mobileFixture.build;
      throw Error('Unexpected fixture request: '+name);
    }
  };
  window.OfficeProjectVault = class extends window.OfficeProjectVault {
    constructor(...args){
      super(...args);
      this.pc=null;
      window.readMobileProject=async()=>{
        const id=location.hash.split('/')[1],record=id&&await this.read(id);
        return record?this.decode(record):null;
      };
    }
    async sync(){}
  };
}

async function exercise(browser,view,broken) {
  const context=await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:'block'});
  try{
    await context.addInitScript(data=>{window.mobileFixture=data;}, {plan,build:buildOutput(broken)});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:view});
      if(url.pathname==='/connection.js')return route.fulfill({contentType:'text/javascript',body:''});
      if(url.pathname==='/mobile-fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+installLocalAccount.toString()+')()'});
      if(!/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
      try{await route.fulfill({path:path.join(root,'dist',url.pathname)});}catch{await route.fulfill({status:404});}
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin);
    await page.locator('[data-mode=guided]').click();
    assert.equal(await page.locator('#target').inputValue(),'infer');
    await page.locator('#brief').fill(brief);
    await page.getByRole('button',{name:'제작 시작'}).click();
    await page.locator('[data-mobile-journey]').waitFor();
    assert.match(await page.locator('[data-mobile-journey]').innerText(),new RegExp(journey.label));
    await page.getByRole('button',{name:'기획 확정',exact:true}).click();
    await page.getByRole('button',{name:'와이어프레임 승인',exact:true}).click();
    async function savedWhen(predicate){
      let project;
      const deadline=Date.now()+45000;
      do{
        project=await page.evaluate(()=>window.readMobileProject());
        if(project&&predicate(project))return project;
        await new Promise(resolve=>setTimeout(resolve,80));
      }while(Date.now()<deadline);
      throw Error('Saved state did not reach the expected stage: '+JSON.stringify({
        stage:project?.stage,error:project?.error,checks:project?.browserReview?.checks,errors
      }));
    }
    let project=await savedWhen(p=>p.stage===2&&p.browserReview?.deviceRuns?.length===2);
    assert.equal(project.target,'ios','An ordinary app brief infers the mobile workflow');
    assert.equal(project.mobileReviewVersion,1);
    assert.deepEqual(project.generatedSpec.mobileJourney,journey);
    const reviews=project.browserReview.deviceRuns;
    assert.deepEqual(reviews.map(row=>[row.target,row.device,row.width,row.height,row.ok]),[
      ['ios','iPhone 14 Pro',390,782,true],['android','Pixel 6 Pro',376,780,!broken]
    ]);
    for(const review of reviews){
      const action=review.scenarios.find(item=>item.kind==='journey');
      assert.equal(action.label,journey.label);
      assert.equal(action.ok,review.ok);
      const featureCheck=review.scenarios.find(item=>item.kind==='feature');
      assert.equal(featureCheck.label,'접수 완료 문구 확인');
      assert.equal(featureCheck.ok,true,'A receipt alone cannot pass the planned journey');
    }
    const panel=page.locator('[data-mobile-review]');
    await panel.waitFor();
    const evidence=await panel.innerText();
    for(const review of reviews)assert.ok(evidence.includes(review.device));
    assert.ok(evidence.includes('물건 이름 → 물건 등록 → 파란 우산'));
    assert.ok((await page.evaluate(()=>mobileCalls)).every(call=>call.version===1&&call.target==='ios'));
    const build=(await page.evaluate(()=>mobileCalls)).find(call=>call.name==='build');
    assert.deepEqual(build.journey,journey);
    if(!broken&&process.env.MOBILE_REVIEW_SCREENSHOT){
      await panel.screenshot({path:process.env.MOBILE_REVIEW_SCREENSHOT,animations:'disabled'});
    }
    await page.getByRole('button',{name:'검수 확인',exact:true}).click();
    project=await savedWhen(p=>broken?Boolean(p.error):p.stage===3);
    if(broken){
      assert.equal(project.stage,2);
      assert.match(project.error,/Pixel 6 Pro/);
      const retries=(await page.evaluate(()=>mobileCalls)).filter(call=>call.name==='build'&&call.feedback?.length);
      assert.ok(retries.length>0,'Repair receives the failed device check');
      assert.ok(retries.some(call=>call.feedback.some(row=>!row.ok&&row.label.includes('Pixel 6 Pro'))));
      assert.ok(retries.every(call=>JSON.stringify(call.journey)===JSON.stringify(journey)));
    }else{
      await page.locator('a.company').click();
      const webBrief='분실물 웹 앱';
      await page.locator('[data-mode=guided]').click();
      await page.locator('#brief').fill(webBrief);
      await page.getByRole('button',{name:'제작 시작'}).click();
      const web=await savedWhen(p=>p.brief===webBrief&&p.planned);
      assert.equal(web.target,'web');
      assert.equal(web.mobileReviewVersion,undefined);
      assert.equal(await page.locator('[data-mobile-journey]').count(),0);
      const lastPlan=(await page.evaluate(()=>mobileCalls)).filter(call=>call.name==='plan').at(-1);
      assert.equal(lastPlan.target,'web');
      assert.equal(lastPlan.version,undefined);
    }
    assert.deepEqual(errors,[]);
    console.log(broken?'Pixel lost the item despite a valid receipt. The studio kept the project in review.':
      'A fresh iOS project carried its approved plan into the prototype. Both phone sizes displayed the entered item.');
  } finally {await context.close();}
}

async function run(){
  const view=(await fs.readFile(path.join(root,'views/studio.html'),'utf8')).replace(
    '<script defer src="/studio.js">','<script defer src="/mobile-fixture.js"></script><script defer src="/studio.js">');
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
  try{
    await exercise(browser,view,false);
    await exercise(browser,view,true);
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
