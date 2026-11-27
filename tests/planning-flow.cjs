// Exercise the studio routes and encrypted local vault in a disposable browser.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.join(__dirname, '..');
const origin = 'http://127.0.0.1:4318';
const screens = ['모임의 책장', '책 상세', '독서 기록'];
const actions = ['함께 읽을 책을 고릅니다', '읽은 책의 정보를 확인합니다', '모임에 감상을 남깁니다'];
const questions = [
  {id:'audience', label:'주로 누가 사용하나요?', options:['혼자 읽는 사람', '동네 독서 모임']},
  {id:'entry', label:'기록은 어디에서 시작할까요?', options:['책장에서 시작', '검색에서 시작']},
  {id:'sharing', label:'기록을 어떻게 공유할까요?', options:['나만 보기', '모임에 공유']}
];
const plan = {
  spec:{name:'모임책방', description:'함께 읽을 책을 고르고 독서 감상을 나누는 작은 모임의 책장입니다.',
    audience:'동네 독서 모임', features:['모임 책장 둘러보기', '읽은 책 기록하기', '감상 공유하기'],
    screens, userFlow:screens.map((screen, index)=>({screen, action:actions[index]}))},
  questions, recommendations:{answers:[{id:'audience', value:'동네 독서 모임'}, {id:'sharing', value:'모임에 공유'}], wireLayout:1}
};

function installFixture() {
  const session = {isOwner:true, subject:'A'.repeat(43), vaultKey:btoa('0'.repeat(32))};
  window.fixtureCalls = [];
  window.OfficeConnection = {
    workspace:session, async ensure(){return session;},
    async api(name, data) {
      fixtureCalls.push({name, answers:{...data.answers}});
      if(name==='plan') return planningFixture.plan;
      if(name==='build' && planningFixture.scenario==='auto') return new Promise(()=>{});
      throw Error('Unexpected fixture request: '+name);
    }
  };
  class LocalVault extends window.OfficeProjectVault {
    constructor(...args){super(...args);this.pc = null;}
    async sync(){}
    async open(...args) {
      await super.open(...args);
      window.savedProject = async () => {
        const [record] = await this.read();
        return record ? this.decode(record) : null;
      };
      const {scenario, plan} = planningFixture;
      if(!scenario.startsWith('legacy') || await this.read('p-flow-old'))return;
      const project = OfficeEngine.createProject('독서 모임을 위한 기록장', 'guided', 'web');
      const spec = {...plan.spec};
      delete spec.userFlow;
      if(scenario==='legacy-empty')delete spec.screens;
      Object.assign(project, {id:'p-flow-old', planned:true, generatedSpec:spec,
        generatedQuestions:plan.questions, recommendations:plan.recommendations,
        error:'각 기획 질문에 답을 선택하거나 직접 입력해 주세요.', log:[]});
      await this.save(project);
    }
  }
  window.OfficeProjectVault = LocalVault;
}

async function run() {
  const normalView = await fs.readFile(path.join(root, 'views/studio.html'), 'utf8');
  const view = normalView.replace('<script defer src="/studio.js">', '<script defer src="/fixture.js"></script><script defer src="/studio.js">');
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge', headless:true});
  const errors = [];
  try {
    async function open(scenario, projectPlan=plan) {
      const context = await browser.newContext({viewport:{width:1280,height:900}});
      await context.addInitScript(data=>{window.planningFixture=data;}, {scenario, plan:projectPlan});
      await context.route('**/*', async route=>{
        const url = new URL(route.request().url());
        if(url.origin!==origin || url.pathname==='/sw.js')return route.abort();
        if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8', body:view});
        if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript', body:'('+installFixture.toString()+')()'});
        if(url.pathname==='/connection.js')return route.fulfill({contentType:'text/javascript', body:''});
        if(!/^\/(assets\/)?[\w.-]+$/.test(url.pathname))return route.fulfill({status:404});
        const file = path.join(root, 'dist', url.pathname);
        try {await route.fulfill({path:file});}catch {await route.fulfill({status:404});}
      });
      const page = await context.newPage();
      page.setDefaultTimeout(6500);
      page.on('pageerror', error=>{errors.push(error.message);console.error('Browser:',error.message);});
      await page.goto(origin+(scenario.startsWith('legacy')?'/#project/p-flow-old':'/'));
      if(!scenario.startsWith('legacy')) {
        await page.getByRole('button',{name:scenario==='auto'?'알아서 진행':'질문하며 진행'}).click();
        await page.locator('#brief').fill('동네 독서 모임이 함께 읽을 책을 고르고 감상을 공유하는 웹 서비스를 만들고 싶어요.');
        await page.getByRole('button',{name:'제작 시작'}).click();
      }
      return {context, page};
    }
    async function assertFlow(page, expectedActions, expectedScreens=screens) {
      await page.locator('.plan-flow-node').first().waitFor();
      const region=page.getByRole('region',{name:'유저 플로우',exact:true});
      const list=region.getByRole('list');
      assert.equal(await list.getByRole('listitem').count(),expectedScreens.length);
      assert.deepEqual(await list.locator('.plan-flow-screen').allTextContents(),expectedScreens);
      assert.deepEqual(await list.locator('.plan-flow-action').allTextContents(),expectedActions);
      const edges=region.locator('.plan-flow-edge');
      assert.equal(await edges.count(),Math.max(0,expectedScreens.length-1));
      assert.ok(await edges.evaluateAll(items=>items.every(el=>el.closest('[aria-hidden="true"]'))));
    }
    async function savedWhen(page, predicate) {
      const deadline = Date.now()+6500;
      while(Date.now()<deadline) {
        const project = await page.evaluate(()=>savedProject());
        if(project && predicate(project))return project;
        await new Promise(resolve=>setTimeout(resolve,35));
      }
      throw Error('Timed out waiting for the encrypted project to save.');
    }
    async function checkLayout(page, width, name) {
      await page.setViewportSize({width, height:width>500?900:844});
      const flow = page.locator('.plan-flow');
      const fits = await flow.evaluate(el=>{
        const edges = el.getBoundingClientRect();
        const canvas=el.querySelector('.plan-flow-canvas');
        const nodes=[...el.querySelectorAll('.plan-flow-node')];
        return document.documentElement.scrollWidth<=innerWidth+1 && canvas.scrollWidth<=canvas.clientWidth+1 &&
          nodes.every(node=>{
            const box=node.getBoundingClientRect(),copy=node.querySelector('.plan-flow-copy');
            return box.width>0 && box.left>=edges.left-1 && box.right<=edges.right+1 && box.right<=innerWidth+1 &&
              copy.scrollWidth<=copy.clientWidth+1 && copy.scrollHeight<=copy.clientHeight+1;
          });
      });
      assert.ok(fits, 'Flow or page extends past the viewport at '+width+'px');
      const connected=await flow.locator('.plan-flow-node').evaluateAll(nodes=>nodes.slice(0,-1).every((node,index)=>{
        const card=node.getBoundingClientRect(),next=nodes[index+1].getBoundingClientRect();
        const edge=node.querySelector('.plan-flow-edge').getBoundingClientRect();
        if(Math.abs(card.top-next.top)<1){
          const left=Math.min(card.right,next.right),right=Math.max(card.left,next.left);
          return edge.width>edge.height && edge.left>=left-1 && edge.right<=right+1 &&
            edge.top>=next.top && edge.bottom<=next.bottom;
        }
        return edge.height>edge.width && edge.top>=card.bottom-1 && edge.bottom<=next.top+1 &&
          edge.left>=next.left && edge.right<=next.right;
      }));
      assert.ok(connected,'Each connector should point toward its next card at '+width+'px');
      const contrast = await page.locator('.planning-view').evaluate(panel=>{
        const luminance=color=>{
          const [r,g,b]=color.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>c/255)
            .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
          return .2126*r+.7152*g+.0722*b;
        };
        const paper=luminance(getComputedStyle(panel).backgroundColor);
        const workspace=luminance(getComputedStyle(panel.closest('.stage-panel')).backgroundColor);
        const pairs=['.plan-section-title h3','.plan-progress','.plan-question-help',
          '.plan-summary p','.plan-questions legend','.plan-questions input','.plan-questions .option'].map(selector=>{
          const style=getComputedStyle(panel.querySelector(selector));
          const foreground=luminance(style.color);
          const background=style.backgroundColor==='rgba(0, 0, 0, 0)'?paper:luminance(style.backgroundColor);
          return (Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
        });
        // Flow cards can use their own light or dark surface inside the planning paper.
        for(const el of panel.querySelectorAll('.plan-flow-screen,.plan-flow-action')){
          const text=luminance(getComputedStyle(el).color);
          let ground=el;
          while(ground && getComputedStyle(ground).backgroundColor==='rgba(0, 0, 0, 0)')ground=ground.parentElement;
          const background=ground?luminance(getComputedStyle(ground).backgroundColor):paper;
          pairs.push((Math.max(text,background)+.05)/(Math.min(text,background)+.05));
        }
        return {paper,workspace,pairs};
      });
      assert.ok(contrast.paper>.7 && contrast.workspace<.15,'Planning paper stays light inside the dark workspace');
      assert.ok(contrast.pairs.every(ratio=>ratio>=4.5),'Low planning text contrast at '+width+'px');
      if(process.env.PLANNING_SCREENSHOT_DIR && name) {
        if(width<=500)await page.locator('.stage-panel').evaluate(el=>{
          window.scrollTo(0,Math.max(0,scrollY+el.getBoundingClientRect().top-12));
        });
        await page.screenshot({path:path.join(process.env.PLANNING_SCREENSHOT_DIR, name+'.png'), animations:'disabled'});
      }
      if(process.env.FLOW_SCREENSHOT_DIR && name){
        const filename=width>500?'mo-mint-user-flow.png':'mo-mint-user-flow-mobile.png';
        await flow.screenshot({path:path.join(process.env.FLOW_SCREENSHOT_DIR,filename),animations:'disabled'});
      }
    }

    const richSpec={...plan.spec,featureDetails:plan.spec.features.map((name,i)=>({name,screen:screens[i],actor:'독자',action:actions[i],precondition:'목록을 열었다',outcome:'결과를 확인한다',acceptance:['결과가 표시된다'],sourceIds:i?[]:['books']})),
      dataSources:[{id:'books',name:'공공 도서 목록',method:'feed',status:'sample',url:'',fields:['도서 번호'],policy:'피드 제공 조건 확인',refresh:'매일',dedup:'도서 번호',validation:'식별 번호 대조',fallback:'예시 정보 표시'}]};
    const guided = await open('guided',{...plan,spec:richSpec});
    await assertFlow(guided.page, actions);
    await checkLayout(guided.page,1280,'mo-planning-desktop');
    await checkLayout(guided.page,390,'mo-planning-mobile');
    const featureGraph=guided.page.locator('[data-feature-graph]');
    assert.match(await featureGraph.innerText(),/공공 도서 목록/);
    assert.match(await featureGraph.innerText(),/예시 데이터/);
    assert.equal(await featureGraph.locator('li').count(),4);
    const graphFits=await featureGraph.evaluate(el=>[...el.querySelectorAll('li')].every(n=>n.getBoundingClientRect().right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1));
    assert.ok(graphFits,'The data route fits a mobile viewport');
    await guided.page.locator('[data-feature-choice]').selectOption('1');
    assert.equal(await featureGraph.locator('li').count(),3);
    assert.match(await featureGraph.innerText(),new RegExp(actions[1]));
    await guided.page.getByText('Dosik에서 흐름도 열기',{exact:true}).click();
    const releaseLinks=guided.page.locator('.fp-downloads a');
    assert.equal(await releaseLinks.count(),3);
    assert.match(await releaseLinks.first().getAttribute('href'),/^https:\/\/github\.com\/79841\/dosik\/releases\/download\/v1\.0\.0\/.*\.exe$/);
    const downloaded=guided.page.waitForEvent('download');
    await guided.page.locator('[data-act=feature-diagram]').click();
    const file=await downloaded;
    assert.equal(file.suggestedFilename(),'feature-data-flow.mmd');
    assert.match(await fs.readFile(await file.path(),'utf8'),/S0 --> M0 --> V0/);
    await checkLayout(guided.page,320);
    await guided.page.setViewportSize({width:1680,height:900});
    const flowNodes=guided.page.locator('.plan-flow-node');
    const tops=()=>flowNodes.evaluateAll(nodes=>nodes.map(el=>Math.round(el.getBoundingClientRect().top)));
    assert.equal(new Set(await tops()).size,1,'Three steps share a row on a wide planning panel');
    const paper=guided.page.locator('.planning-view');
    await paper.evaluate(el=>{el.style.width='300px';});
    const narrow=await tops();
    assert.ok(narrow.every((top,index)=>!index||top>narrow[index-1]),'A narrow panel stacks steps even on desktop');
    await paper.evaluate(el=>el.style.removeProperty('width'));
    await guided.page.setViewportSize({width:1280,height:900});
    await guided.page.getByRole('button',{name:'혼자 읽는 사람', exact:true}).click();
    const manual = guided.page.locator('input[data-custom="2"]');
    await manual.fill('초대받은 회원하고만 공유');
    await manual.press('Tab');
    await savedWhen(guided.page,p=>p.answers.sharing==='초대받은 회원하고만 공유');
    await guided.page.reload();
    const acceptDraft = guided.page.getByRole('button',{name:'그대로 기획하기',exact:true});
    await acceptDraft.click();
    const custom = await savedWhen(guided.page,p=>p.stage===1);
    assert.equal(custom.answers.audience,'혼자 읽는 사람');
    assert.equal(custom.answers.sharing,'초대받은 회원하고만 공유');
    assert.ok(!custom.answers.entry,'Missing recommendation must retain the planned draft');
    assert.ok(!custom.error);
    await guided.context.close();

    const defaults = await open('legacy');
    await assertFlow(defaults.page, []);
    assert.ok(await defaults.page.locator('.plan-flow-note').isVisible());
    assert.equal(await defaults.page.locator('.issue').count(),0);
    await defaults.page.getByRole('button',{name:'그대로 기획하기',exact:true}).click();
    const recommended = await savedWhen(defaults.page,p=>p.stage===1);
    assert.equal(recommended.answers.audience,'동네 독서 모임');
    assert.equal(recommended.answers.sharing,'모임에 공유');
    assert.ok(!recommended.answers.entry);
    await defaults.context.close();

    // Older and newer plans may revisit the same screen. Keep every action and show
    // literal project text even when its title contains markup-like characters.
    for(const length of [2,4,5,6]){
      const longTitle='읽은 책의 인상 깊은 문장과 독서 모임 후기를 함께 비교하는 화면';
      const titles=['검색','책 상세','검색',longTitle,'<독서 기록>','내 책장'].slice(0,length);
      const steps=titles.map((screen,index)=>({screen,action:'후보 도서의 작가와 주제를 비교해 다음 모임에 추천할 책을 고릅니다. '+(index+1)}));
      const variant={...plan,spec:{...plan.spec,screens:[...new Set(titles)],userFlow:steps}};
      const extended=await open('guided',variant);
      await assertFlow(extended.page,steps.map(step=>step.action),titles);
      await checkLayout(extended.page,1440);
      await checkLayout(extended.page,320);
      await extended.context.close();
    }

    const empty = await open('legacy-empty');
    await empty.page.locator('.plan-flow-note').waitFor();
    assert.equal(await empty.page.locator('.plan-flow-node').count(),0);
    await empty.context.close();

    const auto = await open('auto');
    await auto.page.waitForFunction(()=>fixtureCalls.some(call=>call.name==='build'));
    await auto.page.locator('[data-act="step"][data-step="0"]').click();
    await assertFlow(auto.page, actions);
    assert.equal(await auto.page.locator('.plan-questions input, .plan-questions button').count(),0);
    assert.equal(await auto.page.getByRole('button',{name:'그대로 기획하기',exact:true}).count(),0);
    assert.deepEqual(errors, []);
    console.log('Passed guided choices, free text, optional answers, recommendations, legacy and automatic planning, and responsive flow.');
  } finally {await browser.close();}
}

run().catch(error=>{console.error(error);process.exitCode=1;});
