// Three automatic projects in one studio tab: two build side by side, the third waits for a place, and a build that stops is announced.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright');
const root = path.join(__dirname,'..');

function fixtures() {
  const {createProject} = window.OfficeEngine;
  const html = text => '<!doctype html><html lang="ko"><head><title>'+text+'</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><p>'+text+'</p></body></html>';
  const seeds = [['p-one','독서실'],['p-two','가계부'],['p-three','산책 지도']].map(([id,name])=>{
    const seed = createProject(name+' 기록 앱','auto','web');
    return Object.assign(seed,{id,name,planned:true,designIndex:0,stage:3,generatedQuestions:[],answers:{},log:[],wireLayout:0,
      generatedSpec:{name,audience:'누구나',description:name+' 기록',features:['기록 추가'],screens:['목록']},generatedHtml:html(name+' 최종본'),prototypeHtml:html(name+' 초안')});
  });
  // Every model call of a project waits at its gate until the test opens it or makes it fail.
  window.fixture = {calls:[],waiting:new Set(),gates:{},finished:[],stopped:[],
    pass(id){this.gates[id]?.resolve();},
    fail(id){this.gates[id]?.reject(new Error('검증용 모델 실패'));}};
  class Vault extends window.OfficeProjectVault {
    constructor(...args){super(...args);window.store=this;this.pc=null;}
    async open(...args){await super.open(...args);for(const seed of seeds)if(!await this.read(seed.id))await this.save(seed);}
    async sync(){}
  }
  window.OfficeProjectVault=Vault;
  window.record=async id=>store.decode(await store.read(id));
  window.OfficeConnection={
    workspace:{subject:'A'.repeat(43),isOwner:true},
    async ensure(){return {...this.workspace,vaultKey:btoa('0'.repeat(32))};},
    async api(name,data,given){
      const projectId=given||data.projectId;
      fixture.calls.push(projectId+':'+name);
      if(!fixture.gates[projectId]?.open){
        fixture.waiting.add(projectId);
        try{await new Promise((resolve,reject)=>{fixture.gates[projectId]={resolve,reject};});}
        finally{fixture.waiting.delete(projectId);}
        fixture.gates[projectId]={open:true};
      }
      if(name==='build')return {html:html('새로 만든 '+data.spec.name),acceptanceTests:[]};
      if(name==='review')return {verified:true,summary:'검수 완료',sources:[{url:'https://vercel.com/docs',title:'공식 문서'}],blockers:[]};
      throw Error(name);
    }
  };
  window.OfficeEngine={...OfficeEngine,verifyArtifact:async()=>({checks:[]}),checks:()=>[{ok:true,label:'검사',detail:'완료'}]};
  window.OfficeNotifications={async completed(event){fixture.finished.push(event.id);},async stopped(event){fixture.stopped.push(event);}};
}
(async()=>{
  const view=(await fs.readFile(path.join(root,'views','studio.html'),'utf8'))
    .replace('<script defer src="/connection.js"></script>','')
    .replace('<script defer src="/studio.js">','<script defer src="/fixtures.js"></script><script defer src="/studio.js">');
  const server=http.createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(view);}
      if(pathname==='/fixtures.js'){res.setHeader('Content-Type','text/javascript');return res.end('('+fixtures.toString()+')()');}
      const dir=path.join(root,'dist'), file=path.resolve(dir,'.'+pathname);
      if(!file.startsWith(dir+path.sep))throw Error();
      const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fs.readFile(file));
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge',headless:true});
    const page=await browser.newPage();page.setDefaultTimeout(8000);
    page.on('pageerror',e=>console.error('Browser:',e.message));
    const waiting=id=>page.waitForFunction(x=>fixture.waiting.has(x),id);
    const visit=id=>page.evaluate(x=>{location.hash='project/'+x;},id);
    const toast=text=>page.locator('#toast').filter({hasText:text}).waitFor();
    const stage=id=>page.evaluate(async x=>(await record(x)).stage,id);

    // The first project starts when it is opened, and opening a second one starts it too.
    await page.goto('http://127.0.0.1:'+server.address().port+'/#project/p-one');
    await waiting('p-one');
    await visit('p-two');await waiting('p-two');
    assert.deepEqual(await page.evaluate(()=>[...fixture.waiting].sort()),['p-one','p-two'],'Two projects must build at the same time');

    // A third project waits its turn and says so.
    await visit('p-three');
    await toast(/자리가 나면 자동으로 시작/);
    await page.locator('.activity').filter({hasText:'앞선 제작이 끝나기를 기다리고 있어요'}).waitFor();
    assert.equal(await page.evaluate(()=>fixture.calls.some(call=>call.startsWith('p-three'))),false,'The third project must not call the launcher yet');

    // Home shows what is building and what waits.
    await page.evaluate(()=>{location.hash='home';});
    const summary=page.locator('.mo-run-summary');
    await summary.filter({hasText:'제작 중 2개'}).filter({hasText:'시작 대기 1개'}).waitFor();

    // A build that stops is announced, its place goes to the waiting project, and home offers a way back into it.
    await page.evaluate(()=>fixture.fail('p-two'));
    await toast(/「가계부」 제작이 .*멈췄습니다/);
    await waiting('p-three');
    assert.deepEqual(await page.evaluate(()=>fixture.stopped.map(event=>event.id)),['p-two']);
    assert.equal(await stage('p-two'),3,'The stopped project stays on its stage');
    await summary.filter({hasText:'확인 필요 1개'}).waitFor();
    assert.equal(await summary.getByRole('button',{name:'「가계부」 열기'}).count(),1);

    // The other two finish on their own, each with its completion notice.
    await page.evaluate(()=>{fixture.pass('p-one');fixture.pass('p-three');});
    await page.waitForFunction(()=>fixture.finished.length===2);
    assert.deepEqual(await page.evaluate(()=>[...fixture.finished].sort()),['p-one','p-three']);
    assert.equal(await stage('p-one'),5);assert.equal(await stage('p-three'),5);
    await summary.filter({hasText:'제작 중'}).waitFor({state:'detached'});

    // The stopped project opens from home and can be resumed while nothing else runs.
    await summary.getByRole('button',{name:'「가계부」 열기'}).click();
    await page.getByRole('button',{name:'다시 시도'}).first().click();
    await waiting('p-two');

    // A failed edit of the finished app keeps the last release. Its own run must stop at
    // release preparation while the other app continues building in this tab.
    await page.evaluate(()=>delete fixture.gates['p-one']);
    await visit('p-one');
    await page.getByLabel('변경할 내용').fill('독서 기록에 완독 표시 추가');
    await page.getByRole('button',{name:'새 버전 만들기'}).click();
    await waiting('p-one');
    assert.deepEqual(await page.evaluate(()=>[...fixture.waiting].sort()),['p-one','p-two']);
    await page.evaluate(()=>{location.hash='home';});
    await summary.filter({hasText:'제작 중 2개'}).waitFor();
    await page.evaluate(()=>fixture.fail('p-one'));
    await toast(/「독서실」 제작이 출시 준비 단계에서 멈췄습니다/);
    await page.waitForFunction(()=>fixture.stopped.some(event=>event.id==='p-one'&&event.stage==='출시 준비'));
    await summary.filter({hasText:'제작 중 1개'}).filter({hasText:'확인 필요 1개'}).waitFor();
    assert.deepEqual(await page.evaluate(()=>[...fixture.waiting]),['p-two']);
    assert.deepEqual(await page.evaluate(()=>[...fixture.finished].sort()),['p-one','p-three']);
    const failedEdit=await page.evaluate(()=>record('p-one'));
    assert.equal(failedEdit.stage,5);
    assert.equal(failedEdit.stageRequests.at(-1).newVersion,true);
    assert.equal(failedEdit.stageRequests.at(-1).state,'failed');
    assert.equal(failedEdit.stageRequests.at(-1).stage,4);
    await page.evaluate(()=>fixture.pass('p-two'));
    await page.waitForFunction(()=>fixture.finished.includes('p-two'));
    assert.equal(await stage('p-two'),5);
    assert.deepEqual(await page.evaluate(()=>[...fixture.finished].sort()),['p-one','p-three','p-two']);
    console.log('Passed concurrent builds, queued work, a stopped stage, and a failed release edit reported independently of another running build.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
