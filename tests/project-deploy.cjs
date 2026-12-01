// Only this disposable browser fixture receives the requests. No provider credentials or services are used.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4318';
const root=path.resolve(__dirname,'..');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');

function setup(){
  window.OfficeConnection={workspace:{subject:'fixture-account',deployVersion:1},async api(name,body){
    const res=await fetch('/api/'+name,{method:'POST',body:JSON.stringify(body)});
    const result=await res.json();
    if(!res.ok)throw Error(result.reason);
    return result;
  }};
  window.OfficeEngine={
    androidPackageId:()=> 'com.example.library',
    packageFiles:p=>({'www/index.html':p.generatedHtml,'검수.json':'private review notes'})
  };
  window.project={id:'p-deploy',name:'도서관 수첩',target:'ios',stage:5,planned:true,revision:1,
    generatedHtml:'<!doctype html><title>도서관 앱 첫 버전</title>',releaseReview:{verified:true,blockers:[]}};
  window.mount=()=>OfficeProjectDeploy.mount(document.querySelector('main'),project);
  mount();
}

function seedStudio(){
  window.OfficeProjectVault=class extends window.OfficeProjectVault{
    constructor(...args){super(...args);this.pc=null;}
    async sync(){}
    async open(...args){
      await super.open(...args);
      const p=OfficeEngine.createProject('도서관 좌석 메모 웹 앱','guided','web');
      const html='<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>도서관 좌석 메모</title></head><body><main><h1>도서관 좌석 메모</h1><button id="record">좌석 기록</button><p id="result"></p></main><script>document.querySelector("#record").onclick=()=>document.querySelector("#result").textContent="기록 완료";</script></body></html>';
      Object.assign(p,{id:'p-delivery-test',stage:5,planned:true,name:'도서관 좌석 메모',
        generatedSpec:{name:'도서관 좌석 메모',description:p.brief,audience:'도서관 이용자',features:['좌석 기록'],screens:['내 좌석']},
        designIndex:0,generatedHtml:html,prototypeHtml:html,acceptanceTests:[{label:'좌석 기록 확인',steps:[
          {action:'click',selector:'#record'},{action:'assertText',selector:'#result',value:'기록 완료'}]}],
        releaseReview:{verified:true,sources:[],blockers:[]}});
      if(!await this.read(p.id)){
        p.browserReview=await OfficeEngine.verifyArtifact(p);
        await this.save(p);
      }
    }
  };
}

async function integratedStudio(browser){
  const context=await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:'block'});
  const subject='B'.repeat(43),calls=[];
  const remote={provider:'vercel',connected:false};
  const view=(await fs.readFile(path.join(root,'views/studio.html'),'utf8')).replace(
    '<script defer src="/studio.js">','<script defer src="/deployment-fixture.js"></script><script defer src="/studio.js">');
  try{
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body),headers:{
        'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'POST,GET,OPTIONS'}});
      if(url.origin==='http://127.0.0.1:4317'){
        if(req.method()==='OPTIONS')return json({});
        if(url.pathname==='/connect')return json({assertion:'fixture',token:'fixture',publicKey:'fixture',installationId:subject,
          vaultKey:Buffer.alloc(32,2).toString('base64url'),deployVersion:1});
        if(url.pathname==='/api/play-deploy')return json({connected:false,provider:'google-play'});
        if(url.pathname==='/api/deploy'){
          assert.equal(req.headers().authorization,'Bearer fixture');
          const body=req.postDataJSON();calls.push(body);
          if(body.action==='connect')Object.assign(remote,{connected:true,projectName:'library-preview',vercelProjectId:body.vercelProjectId});
          if(body.action==='publish'){
            remote.deployment={status:'ready',sourceHash:body.sourceHash,url:'https://library.example.invalid/'};
            remote.lastPublished={url:remote.deployment.url,sourceHash:body.sourceHash};
          }
          return json(remote);
        }
        return route.fulfill({status:404});
      }
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/api/session')return json(req.method()==='GET'?{nonce:'n'.repeat(43)}:{subject,role:'owner',isOwner:true});
      if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:view});
      if(url.pathname==='/deployment-fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+seedStudio.toString()+')()'});
      if(!/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
      try{await route.fulfill({path:path.join(root,'dist',url.pathname)});}catch{return route.fulfill({status:404});}
    });
    const page=await context.newPage();
    await page.goto(origin);await page.getByRole('button',{name:'최근 작업 이어가기'}).click();
    const panel=page.locator('.project-deploy'),vercel=panel.locator('[data-deploy-provider=vercel]');
    await vercel.getByRole('button',{name:'Vercel 연결'}).click();
    await vercel.locator('[name=vercelProjectId]').fill('prj_example');
    await vercel.locator('[name=token]').fill('demo-token');
    await vercel.getByRole('button',{name:'연결하고 첫 버전 배포'}).click();
    await vercel.getByRole('link',{name:'배포한 사이트 열기'}).waitFor();
    const delivered=calls.find(item=>item.action==='publish');
    assert.ok(delivered.revision>0);assert.equal(delivered.sourceHash,digest(delivered.html));
    assert.match(delivered.html,/Content-Security-Policy/);
    assert.match(delivered.html,/도서관 좌석 메모/);
    if(process.env.PROJECT_DEPLOY_SCREENSHOT){
      await panel.screenshot({path:process.env.PROJECT_DEPLOY_SCREENSHOT,animations:'disabled'});
    }
  }finally{await context.close();}
}
async function run(){
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1100,height:960}});
    const states=Object.fromEntries(['deploy','play-deploy'].map(api=>[api,{provider:api==='deploy'?'vercel':'google-play',connected:false}]));
    const calls=[],external=[];
    let failure='',hold,keepPending=false,failStop=false;
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin){external.push(url.origin);return route.abort();}
      if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',
        body:'<!doctype html><html lang="ko"><title>배포 시험</title><link rel="stylesheet" href="/project-deploy.css"><main></main><script src="/project-deploy.js"></script><script src="/fixture.js"></script></html>'});
      if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+setup.toString()+')()'});
      if(['/project-deploy.js','/project-deploy.css'].includes(url.pathname))return route.fulfill({path:path.join(root,'dist',url.pathname)});
      const api=url.pathname.replace(/^\/api\//,'');
      if(!Object.hasOwn(states,api))return route.fulfill({status:404});
      const body=request.postDataJSON(),{action}=body,provider=states[api].provider;
      assert.equal(request.method(),'POST');assert.equal(body.projectId,'p-deploy');
      calls.push({api,...body});
      if(action==='disconnect'&&failStop){
        failStop=false;
        return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({reason:'시연용 연결 해제 실패'})});
      }
      if(action==='disconnect')states[api]={provider,connected:false};
      const state=states[api];
      if(action==='connect'){
        state.connected=true;state.autoEnabled=false;
        for(const name of ['vercelProjectId','repository','branch','packageName','track'])if(body[name])state[name]=body[name];
      }
      if(action==='publish'||action==='auto'){
        assert.ok(state.connected);
        const expected=['action','html','projectId','revision','sourceHash'];
        if(api==='play-deploy'){expected.push('appName');assert.equal(body.appName,'도서관 수첩');}
        assert.deepEqual(Object.keys(body).sort(),expected.sort());
        assert.equal(body.sourceHash,digest(body.html));assert.ok(body.revision>0);
        assert.ok(!body.html.includes('private review notes'));
        if(hold){const pause=hold;hold=null;await pause;}
        state.autoEnabled=true;
        state.deployment={status:failure===api?'failed':'pending',sourceHash:body.sourceHash,revision:body.revision};
        if(api==='play-deploy')state.deployment.runUrl='https://github.com/example/library/actions/runs/101';
        if(failure===api){state.deployment.error='시연용 제출 실패';failure='';}
      }else if(action==='status'&&state.deployment?.status==='pending'&&!keepPending){
        const url=api==='deploy'?'https://library.example.invalid/':'https://play.google.com/console';
        state.deployment={...state.deployment,status:'ready',url};
        state.lastPublished={url,sourceHash:state.deployment.sourceHash,revision:state.deployment.revision};
      }
      return route.fulfill({contentType:'application/json',body:JSON.stringify(state)});
    });
    await page.goto(origin);
    const vercel=page.locator('[data-deploy-provider=vercel]');
    const play=page.locator('[data-deploy-provider=google-play]');
    const control=(panel,name)=>panel.locator('[data-deploy-action="'+name+'"]');
    await control(vercel,'configure').waitFor();await control(play,'configure').waitFor();
    assert.ok(calls.every(c=>c.action==='status'&&!Object.hasOwn(c,'html')));
    await control(vercel,'configure').click();
    await vercel.locator('[name=vercelProjectId]').fill('prj_library');
    await vercel.locator('[name=token]').fill('vercel-fixture');
    let releaseHold;
    hold=new Promise(resolve=>{releaseHold=resolve;});
    const firstRequest=page.waitForRequest(r=>r.url().endsWith('/api/deploy')&&r.postDataJSON()?.action==='publish');
    await control(vercel,'connect').click();await firstRequest;
    assert.equal(await vercel.locator('button').count(),0);
    const simultaneous=page.evaluate(()=>OfficeProjectDeploy.onRelease(project));
    releaseHold();await simultaneous;
    await vercel.getByRole('link',{name:'배포한 사이트 열기'}).waitFor();
    assert.equal(calls.filter(c=>c.api==='deploy'&&['auto','publish'].includes(c.action)).length,1);
    await control(play,'configure').click();
    assert.equal(await play.locator('a[download]').getAttribute('href'),'/assets/naoner-google-play.zip');
    assert.equal(await play.locator('[name=track]').inputValue(),'internal');
    assert.equal(await play.locator('[name=packageName]').inputValue(),'com.example.library');
    await play.locator('[name=repository]').fill('example/library');
    await play.locator('[name=token]').fill('git-fixture');
    await play.locator('[name=track]').selectOption('production');
    await control(play,'connect').click();await control(play,'refresh').click();
    await play.getByRole('link',{name:'제출 결과 열기'}).waitFor();
    assert.match(await play.innerText(),/Google Play 제출 완료/);
    assert.match(await play.getByRole('link',{name:'GitHub 빌드 기록 열기'}).getAttribute('href'),/actions\/runs\/101$/);
    assert.equal(calls.find(c=>c.api==='play-deploy'&&c.action==='connect').track,'production');
    failure='play-deploy';
    await page.evaluate(async()=>{
      project={...project,revision:2,generatedHtml:'<!doctype html><title>두 번째 버전</title>'};
      await OfficeProjectDeploy.onRelease(project);
    });
    await play.getByText('시연용 제출 실패').waitFor();
    assert.deepEqual(calls.filter(c=>c.action==='auto').map(c=>[c.api,c.revision]).sort(),[['deploy',2],['play-deploy',2]]);
    assert.equal(await play.getByRole('link',{name:'제출 결과 열기'}).count(),1,'Keep the previous successful URL after failure');
    await control(play,'publish').click();await control(play,'refresh').click();
    // The previous success is revision one on Vercel. Forward a deliberate rollback as a new revision
    // while its second revision is pending, so closing the workspace cannot drop it.
    keepPending=true;
    await page.evaluate(async()=>{
      project={...project,revision:3,generatedHtml:'<!doctype html><title>도서관 앱 첫 버전</title>'};
      await OfficeProjectDeploy.onRelease(project);
      await OfficeProjectDeploy.onRelease(project);
    });
    const queued=calls.filter(c=>c.action==='auto'&&c.revision===3);
    assert.deepEqual(queued.map(c=>c.api).sort(),['deploy','play-deploy']);
    assert.equal(states.deploy.deployment.status,'pending');
    assert.equal(states.deploy.deployment.sourceHash,states.deploy.lastPublished.sourceHash);
    keepPending=false;failStop=true;
    await control(vercel,'disconnect').click();await vercel.getByText('시연용 연결 해제 실패').waitFor();
    assert.equal(await control(vercel,'publish').count(),0,'A failed stop must only allow stopping or checking status');
    await control(vercel,'disconnect').click();await control(vercel,'configure').waitFor();
    const before=calls.length;
    await page.evaluate(async()=>{
      project={...project,revision:4,generatedHtml:'<!doctype html><title>네 번째 버전</title>'};
      await OfficeProjectDeploy.onRelease(project);
    });
    assert.ok(!calls.slice(before).some(c=>c.api==='deploy'&&['publish','auto'].includes(c.action)));
    assert.ok(calls.slice(before).some(c=>c.api==='play-deploy'&&c.action==='auto'));
    assert.ok(calls.filter(c=>c.action!=='connect').every(c=>!Object.hasOwn(c,'token')));
    const finalCount=calls.length;
    await page.evaluate(async()=>{
      project.stage=4;mount();await OfficeProjectDeploy.onRelease(project);
      project.stage=5;OfficeConnection.workspace.deployVersion=0;mount();await OfficeProjectDeploy.onRelease(project);
    });
    assert.equal(await page.locator('[data-deploy-provider]').count(),0);
    assert.equal(calls.length,finalCount);assert.deepEqual(external,[]);
    await integratedStudio(browser);
    console.log('Two independent channels: explicit first publish, deduplication, auto revisions, Play track, retry, stop, and unchanged prior URL verified with local fixtures.');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
