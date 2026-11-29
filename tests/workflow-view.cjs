// Exercise the studio's history panel with a saved project and actual inert board previews.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const root=path.resolve(__dirname,'..','dist');
const origin='https://workflow.test';

async function run(){
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage({viewport:{width:1130,height:790},locale:'ko-KR'});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route(origin+'/**',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/'){
        return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/studio.css"><link rel="stylesheet" href="/home-selected.css"><link rel="stylesheet" href="/design-board.css"><link rel="stylesheet" href="/workflow-view.css"></head><body style="padding:16px;background:#111"><main id="fixture"></main></body></html>'});
      }
      if(!/^\/(?:assets\/)?[\w.-]+$/.test(url.pathname))return route.abort();
      return route.fulfill({path:path.join(root,url.pathname)});
    });
    await page.goto(origin);
    await page.addStyleTag({url:origin+'/workflow-guide.css'});
    for (const file of ['stage-skills','workflow-history','design-board','workflow-guide','workflow-view']) await page.addScriptTag({url:origin+'/'+file+'.js'});
    await page.evaluate(()=>{
      window.OfficeEngine={spec:p=>p.generatedSpec};
      const spec={name:'동네책방',description:'동네 독립서점을 찾고 관심 있는 신간을 담습니다.',screens:['우리 동네 서점','서점의 신간','내 책장']};
      const source=(name,color)=>'<!doctype html><html><head><style>body{font:20px sans-serif;margin:0;padding:24px;background:'+color+'}article{padding:18px;border:1px solid #987}h1{font-size:26px}</style></head><body>'+
        '<header>동네책방</header><main><h1>'+name+'</h1><article>모퉁이책방 · 성북동</article></main><script>parent.postMessage("untrusted","*")</script></body></html>';
      const project={id:'saved-bookshop',name:'동네책방',target:'ios',stage:3,mode:'auto',generatedSpec:spec,prototypeHtml:source('우리 동네 서점','#eee'),generatedHtml:source('성북동의 독립서점','#fff5e3'),workflowHistory:[]};
      const titles=['요구사항 정리','기획 명세 저장','와이어프레임 제작','기능 초안 저장','브라우저 검수','검수 결과 저장','디자인 적용'];
      const descriptions=['서점 탐색부터 내 책장까지 이용 흐름을 정리했습니다.','독자용 화면 3개를 기획했습니다.','서점과 신간 목록의 화면을 구성했습니다.','이동할 수 있는 화면 초안을 저장했습니다.','신간과 내 책장의 동작을 점검했습니다.','책을 담고 새로고침한 뒤에도 보관되는지 확인했습니다.','장소 카드와 책 카드를 화면별로 적용했습니다.'];
      const start=Date.parse('2026-11-27T01:32:00Z');
      for(let i=0;i<titles.length;i++){
        const stage=Math.floor(i/2);
        const row={id:'event-'+i,title:titles[i],detail:descriptions[i],stage,state:'done',at:start+i*64000};
        if(i%2===1 || i===6)row.artifact={type:['plan','wireframe','checks','design'][stage],name:spec.name,summary:i===6?'표지 중심의 서가':descriptions[i],screens:i===6?spec.screens:undefined};
        if(i===6){row.artifact.colors=['#19353B','#FFF9EE','#A2472D'];row.artifact.components=['장소 카드','콘텐츠 카드'];row.appliedSkills=['frontend-design','web-design-guidelines'];}
        project.workflowHistory.push(row);
      }
      const el=document.querySelector('#fixture'), vault={browser:'saved',pc:'saved',cloud:'off'};
      window.drawWorkflow=(busy,lang='ko')=>{
        const state=OfficeWorkflowView.capture(el,project.id);
        window.releaseFlow?.();
        el.innerHTML=OfficeWorkflowView.render(project,{lang,busy,storage:vault});
        window.releaseFlow=OfficeWorkflowView.mountComparison(el,project);
        OfficeWorkflowView.restore(el,state);
      };
      window.fixtureProject=project;
      window.drawWorkflow('감독 에이전트가 최종 화면을 검토하고 있습니다.');
    });
    const panel=page.locator('[data-workflow-history]'),store=panel.locator('.wf-storage');
    const guide=panel.locator('[data-flow-guide]'),openGuide=guide.locator('summary'),zoom=guide.getByRole('checkbox'),canvas=guide.locator('[data-flow-scroll]');
    for(const width of [360,1280]){
      await page.setViewportSize({width,height:820});
      await openGuide.focus();await page.keyboard.press('Enter');
      await guide.locator('img').scrollIntoViewIfNeeded();
      await guide.locator('img').evaluate(img=>img.decode());
      const poster=lang=>'/assets/workflow-crew-'+lang+(width<=700?'-mobile':'')+'.webp';
      assert.equal(await guide.locator('img').evaluate(img=>new URL(img.currentSrc).pathname),poster('ko'));
      assert.equal(await guide.locator('a[target="_blank"]:visible').getAttribute('href'),poster('ko'));
      const normal=await guide.locator('img').boundingBox();
      await zoom.focus();await page.keyboard.press('Space');
      const large=await guide.locator('img').boundingBox();
      assert.ok(large.width>normal.width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await canvas.focus();await canvas.evaluate(el=>{el.scrollTop=130;el.scrollLeft=50;});
      await page.evaluate(()=>window.drawWorkflow('','en'));
      await guide.locator('img').scrollIntoViewIfNeeded();
      await guide.locator('img').evaluate(img=>img.decode());
      assert.equal(await guide.locator('img').evaluate(img=>new URL(img.currentSrc).pathname),poster('en'));
      assert.equal(await guide.locator('a[target="_blank"]:visible').getAttribute('href'),poster('en'));
      assert.equal(await canvas.evaluate(el=>el.scrollTop),130);
      assert.ok(await zoom.isChecked());
      assert.ok(await canvas.evaluate(el=>el===document.activeElement));
      assert.equal(await guide.locator('[download]').getAttribute('href'),'/assets/workflow-en.mmd');
      await zoom.uncheck();await openGuide.click();await page.evaluate(()=>window.drawWorkflow('','ko'));
    }
    assert.match(await store.innerText(),/사이트 백업 꺼짐/);
    await store.locator('summary').click();
    await page.evaluate(()=>OfficeWorkflowView.updateReceipt(document,'saved-bookshop',{browser:'saved',pc:'saved',cloud:'saved'},'ko'));
    assert.match(await store.innerText(),/사이트 백업 완료/);
    assert.equal(await store.evaluate(el=>el.open && el.querySelector('summary')===document.activeElement),true);
    await store.locator('summary').click();
    // The activity log starts folded and shows its newest entry in the summary.
    const log=panel.locator('.wf-log');
    assert.equal(await log.evaluate(el=>el.open),false);
    await log.locator('> summary').click();
    assert.equal(await panel.locator('.wf-entries > li').count(),7);
    const skills=panel.locator('[data-workflow-disclosure="event-6"]');
    await skills.locator('summary').click();
    assert.match(await skills.locator('a').first().getAttribute('href'),/^https:\/\/github\.com\/anthropics\//);
    await page.evaluate(()=>window.drawWorkflow(''));
    assert.equal(await skills.evaluate(el=>el.open),true);
    assert.equal(await panel.locator('[data-running]').count(),0);
    assert.equal(await panel.locator('.wf-entries > li').first().getAttribute('data-workflow-event'),'event-6');
    await skills.locator('summary').click();
    const compare=panel.locator('.wf-compare'),summary=compare.locator('summary');
    await summary.click();
    const previews=compare.locator('figure iframe');
    await previews.last().waitFor();
    assert.equal(await previews.count(),2);
    for(const [index,name] of ['우리 동네 서점','성북동의 독립서점'].entries()){
      assert.equal(await previews.nth(index).getAttribute('sandbox'),'');
      const doc=await previews.nth(index).getAttribute('srcdoc');
      assert.ok(doc.includes(name));
      assert.ok(!/<script\b|parent\.postMessage/i.test(doc));
    }
    await compare.getByRole('button',{name:'최종 디자인 크게 보기'}).click();
    await compare.locator('dialog[open]').waitFor();
    await compare.locator('[data-close]').click();
    await summary.click();
    await page.evaluate(()=>{
      window.fixtureProject.workflowHistory.push({id:'current',stage:3,state:'working',at:Date.now(),title:'디자인 인계 검토',detail:'감독 에이전트가 최종 화면과 기획 명세를 대조합니다.'});
      window.drawWorkflow('최종 디자인 인계 검토 중');
      OfficeWorkflowView.updateReceipt(document,'saved-bookshop',{browser:'saved',pc:'saved',cloud:'saved'},'ko');
    });
    if(process.env.WORKFLOW_CAPTURE){
      await panel.screenshot({path:process.env.WORKFLOW_CAPTURE});
    }
    for(const width of [360,768,1130]){
      await page.setViewportSize({width,height:790});
      await summary.click();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await summary.click();
    }
    await page.evaluate(()=>{
      fixtureProject.workflowHistory=[];
      fixtureProject.generatedHtml=fixtureProject.prototypeHtml;
      window.drawWorkflow('','en');
    });
    assert.equal(await compare.count(),0);
    assert.equal(await panel.locator('.wf-output').count(),0);
    assert.equal(await panel.locator('.wf-resources').count(),1);
    assert.match(await panel.innerText(),/Skills for this stage/);
    assert.deepEqual(errors,[]);
    console.log('Verified activity history, saved receipts, skill sources, sandboxed comparison, expanded artifacts and 360–1130px layouts.');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
