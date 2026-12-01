// The browser and development engine use disposable stores. --docker also checks
// the real delivery archive in the isolated runner. --capture saves the public PDF example.
const assert = require('node:assert/strict');
const {createHash, randomBytes} = require('node:crypto');
const fs = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:4318';
const brief = 'PDF를 업로드하면 문서 내용을 분석하고 질문에 답변하며 답변의 근거 페이지를 표시하는 웹앱을 만들어줘.';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function installFixture(session) {
  window.OfficeConnection = {
    workspace:session, async ensure(){return session;},
    api(name, data) {
      if (name !== 'development') throw Error('Unexpected API in this example: '+name);
      return window.requestSampleDevelopment(data);
    }
  };
  window.OfficeProjectVault = class extends window.OfficeProjectVault {
    constructor(...args) {super(...args); this.pc=null;}
    async sync() {}
    async open(...args) {
      await super.open(...args);
      window.readSampleProject = async () => {
        const id=location.hash.match(/^#project\/([^/]+)/)?.[1];
        if (!id) return null;
        const record = await this.read(id);
        return record ? this.decode(record) : null;
      };
    }
  };
}

async function run() {
  const {developmentRequest} = await import('../bridge/development.mjs');
  const folder = await fs.mkdtemp(path.join(tmpdir(), 'mo-development-ui-'));
  const owner = {installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
  const session = {isOwner:true,subject:owner.installationId,vaultKey:owner.vaultKey,developmentVersion:1};
  const view = (await fs.readFile(path.join(root,'views/studio.html'),'utf8')).replace(
    '<script defer src="/studio.js">','<script defer src="/development-fixture.js"></script><script defer src="/studio.js">');
  const realDocker = process.argv.includes('--docker');
  const errors = [], actions = [], planned = [];
  let lastArchive, browser;
  try {
    browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
    const context = await browser.newContext({viewport:{width:1280,height:900},locale:'ko-KR',reducedMotion:'reduce'});
    await context.exposeFunction('requestSampleDevelopment',async data=>{
      actions.push(data.action);
      // No model call is authorized by a local regression.
      const options = {
        coder:async()=>{throw Error('Unexpected coding model call');},
        planner:async input=>{
          planned.push(input);
          return {
            spec:{features:['문서 질의'],featureDetails:[{name:'문서 질의',acceptance:['질문에 답한다.']}]},
            technical:{assumptions:['제공한 문서를 사용한다.'],openQuestions:[]},usage:null
          };
        }
      };
      if (!realDocker) options.runner = async bytes=>({
        status:'unavailable',archiveSha256:sha(bytes),results:[],reason:'이 테스트에서는 Docker를 연결하지 않았습니다.'
      });
      const result = await developmentRequest(folder,owner,data,options);
      if (data.action==='archive') lastArchive=result;
      return result;
    });
    await context.route('**/*',async route=>{
      const url = new URL(route.request().url());
      if (url.origin!==origin || url.pathname==='/sw.js') return route.abort();
      if (url.pathname==='/') return route.fulfill({contentType:'text/html; charset=utf-8',body:view});
      if (url.pathname==='/connection.js') return route.fulfill({contentType:'text/javascript',body:''});
      if (url.pathname==='/development-fixture.js') return route.fulfill({
        contentType:'text/javascript',body:'('+installFixture.toString()+')('+JSON.stringify(session)+')'
      });
      if (!/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname)) return route.fulfill({status:404});
      try {await route.fulfill({path:path.join(root,'dist',url.pathname)});}
      catch {await route.fulfill({status:404});}
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror',error=>errors.push(error.message));
    const read = () => page.evaluate(()=>window.readSampleProject?.());
    async function savedWhen(predicate) {
      const end=Date.now()+150000;
      let project;
      while(Date.now()<end) {
        project=await read();
        if (project && predicate(project)) return project;
        if (project?.error || errors.length) throw Error(project?.error||errors.join('\n'));
        await new Promise(done=>setTimeout(done,100));
      }
      throw Error('Timed out waiting for project state after '+actions.join(', ')+'.');
    }
    await page.goto(origin);
    await page.getByRole('button',{name:'알아서 진행',exact:true}).click();
    await page.locator('#brief').fill(brief);
    const selector=page.locator('#project-type');
    assert.deepEqual(new Set(await selector.locator('option').evaluateAll(rows=>rows.map(row=>row.value))),
      new Set(['auto','app','fullstack','agent']));
    assert.match(await selector.locator('option[value="auto"]').innerText(),/Full-stack Studio/i);
    await selector.selectOption('agent');
    await selector.selectOption('auto');
    await page.getByRole('button',{name:'제작 시작',exact:true}).click();
    const panel = page.locator('[data-development-project]');
    await panel.waitFor();
    const saved = await savedWhen(p=>realDocker ? p.development?.next===5 : p.development?.check?.status==='unavailable');
    assert.equal(saved.development.projectType,'fullstack');
    assert.ok(Object.keys(saved.development.files).includes('backend/server.py'));
    assert.equal(saved.development.next,realDocker?5:2);
    assert.equal(Boolean(saved.development.verdict?.complete),realDocker);
    for (const action of ['plan','approve','scaffold','verify']) assert.ok(actions.includes(action),action);
    if (realDocker) assert.ok(actions.includes('deliver'));
    else assert.ok(!actions.includes('deliver'));
    assert.equal(planned.length,0,'The PDF reference requires no model turn');
    await page.reload();
    await panel.waitFor();
    assert.equal((await read()).development.version,saved.development.version);
    const sources=panel.locator('details').filter({has:page.locator('[data-source-search]')}).first();
    await sources.locator('summary').first().click();
    await sources.locator('[data-source-search]').fill('backend/server.py');
    assert.equal(await sources.locator('[data-source-file]:visible').count(),1);
    await sources.locator('[data-source-file="backend/server.py"] summary').click();
    assert.equal(await sources.locator('[data-source-file="backend/server.py"] pre').textContent(),
      saved.development.files['backend/server.py']);
    await sources.locator('summary').first().click();
    const button = page.locator('[data-act="development-download"]');
    assert.match(await button.innerText(),realDocker?/검증한 ZIP/:/작업 중인 소스 ZIP/);
    const download = page.waitForEvent('download');
    await button.click();
    const file = await download;
    assert.match(file.suggestedFilename(),/\.zip$/);
    const bytes = await fs.readFile(await file.path());
    assert.equal(bytes.readUInt32LE(0),0x04034b50);
    assert.equal(sha(bytes),lastArchive.sha256);
    assert.equal(lastArchive.verified,realDocker);
    assert.deepEqual(errors,[]);
    if (process.argv.includes('--capture')) {
      await panel.scrollIntoViewIfNeeded();
      await page.evaluate(()=>window.scrollBy(0,-72));
      await page.screenshot({path:path.join(root,'docs/images/development-studio.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:390,height:844});
    assert.ok(await panel.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1),'The development panel fits the phone viewport');
    await page.setViewportSize({width:1280,height:900});
    // An explicit type overrides the recommendation. Guided planning must stop
    // before generating files or calling a model for a generic agent.
    const count=actions.filter(action=>action==='approve').length;
    await page.goto(origin);
    await page.getByRole('button',{name:'질문하며 진행',exact:true}).click();
    await page.locator('#brief').fill(brief);
    await page.locator('#project-type').selectOption('agent');
    await page.getByRole('button',{name:'제작 시작',exact:true}).click();
    const guided=await savedWhen(p=>p.development?.projectType==='agent');
    assert.equal(guided.mode,'guided');
    assert.equal(guided.development.next,0);
    assert.equal(guided.development.adapterId,'python-agent');
    assert.deepEqual(planned.map(input=>input.projectType),['agent']);
    assert.equal(actions.filter(action=>action==='approve').length,count);
    assert.deepEqual(errors,[]);
    console.log('Verified PDF type suggestion, guided override, project state after reload and ZIP bytes. Runtime: '+
      (realDocker?'local Docker, verified delivery':'unavailable fixture, delivery blocked')+'.');
  } finally {
    await browser?.close();
    await fs.rm(folder,{recursive:true,force:true});
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
