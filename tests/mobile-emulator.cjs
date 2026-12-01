const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel:'msedge'});
  try {
    const page = await browser.newPage();
    await page.route('https://studio.test/', route => route.fulfill({contentType:'text/html',body:'<main>제작 검수</main>'}));
    await page.goto('https://studio.test/');
    for (const name of ['engine','design-board']) {
      await page.addScriptTag({path:path.join(__dirname,'../dist/'+name+'.js')});
    }
    const result = await page.evaluate(async () => {
      const project = OfficeEngine.createProject('열람실 좌석을 선택하고 예약 확인서를 보는 앱','guided','ios');
      project.mobileReviewVersion = 1;
      project.stage = 2;
      project.designKit = null;
      const steps = [
        {action:'click',selector:'#reserve',value:''},
        {action:'assertText',selector:'#receipt',value:'창가 3번 예약'}
      ];
      project.generatedSpec = {
        name:'열람실',screens:['좌석','예약 확인'],features:['좌석 예약'],featureDetails:[{name:'좌석 예약'}],
        mobileJourney:{label:'좌석을 골라 예약 확인',steps}
      };
      project.acceptanceTests = [{feature:'좌석 예약',label:'창가 좌석 예약',steps}];
      // Clicking twice changes the result. The pre-build journey must start fresh after the build case.
      const artifact = (extra,initial='예약 전') => '<!doctype html><html lang="ko"><head><title>열람실</title>'+
        '<meta name="viewport" content="width=device-width,initial-scale=1"><style>button{padding:15px}'+extra+'</style></head>'+
        '<body><main><h1>열람실</h1><button id="reserve">창가 3번 예약하기</button><p id="receipt">'+initial+'</p></main>'+
        '<script>let clicks=0;document.querySelector("#reserve").onclick=()=>{document.querySelector("#receipt").textContent=++clicks===1?"창가 3번 예약":"예약 취소됨"}</'+'script></body></html>';
      const run = async (source) => {
        project.generatedHtml = source;
        const review = await OfficeEngine.verifyArtifact(project);
        project.browserReview = review;
        return {devices:review.deviceRuns,rows:OfficeEngine.checks(project).filter(row=>row.label.startsWith('에뮬레이터'))};
      };
      const valid = await run(artifact(''));
      const exported = JSON.parse(OfficeEngine.packageFiles(project)['검수.json']);
      project.generatedSpec.mobileJourney = {...project.generatedSpec.mobileJourney,label:'좌석 확인 방식 변경'};
      const stalePlan = OfficeEngine.checks(project).some(row=>!row.ok && row.severity==='block');
      // On narrow phones the overlay intercepts a tap. HTMLElement.click() by itself would miss this.
      const blocked = await run(artifact('@media(max-width:380px){main:after{content:"";position:fixed;inset:0;z-index:2;background:white}}'));
      const hollow = await run(artifact('','창가 3번 예약'));
      delete project.generatedSpec.mobileJourney;
      const missing = OfficeEngine.checks(project).filter(row => !row.ok && row.severity === 'block');
      project.mobileReviewVersion = undefined;
      const legacy = await run(artifact(''));
      return {valid,exported,stalePlan,blocked,hollow,missing,legacy};
    });
    const {valid,exported,stalePlan,blocked,hollow,missing,legacy} = result;
    assert.deepEqual(valid.devices.map(({target,width,height,ok})=>[target,width,height,ok]),
      [['ios',390,782,true],['android',376,780,true]],JSON.stringify(valid.rows));
    assert.ok(valid.devices.every(device=>device.scenarios.map(s=>s.kind).join(',')==='journey,feature'));
    assert.deepEqual(exported.deviceRuns,valid.devices);
    assert.ok(stalePlan);
    assert.deepEqual(blocked.devices.map(run=>run.ok),[true,false],JSON.stringify(blocked.rows));
    assert.match(blocked.rows[1].detail,/#reserve/);
    assert.ok(hollow.devices.every(run=>!run.ok));
    assert.ok(missing.some(row=>row.label==='기능 시나리오 형식'));
    assert.equal(legacy.devices,undefined);
    console.log('Verified both phone viewports, independent planning/feature runs, mobile-only obstruction, unchanged outcomes, stale plans, export and legacy receipts.');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
