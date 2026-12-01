// Opt-in smoke test. Runs actual launcher jobs against the signed-in subscription.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {readAccount} from '../bridge/codex.mjs';
import {job} from '../bridge/jobs.mjs';

const replayIndex = process.argv.indexOf('--verify');
const replay = replayIndex < 0 ? null : process.argv[replayIndex + 1];
if (!process.argv.includes('--live') && !replay) {
  console.log('Use --live to generate a project, or --verify FOLDER to check an existing output. Add --android to open the final app in an Android virtual device.');
} else {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const folder = await mkdtemp(path.join(tmpdir(), 'naoner-mobile-journey-'));
  const account = replay ? null : await readAccount();
  const options = {ownerCheck(current) {
    assert.ok(current.email === account.email && current.workspaceName === account.workspaceName, 'Account changed');
  }};
  const request = {
    target:'android', mode:'auto', mobileReviewVersion:1, selfCheckVersion:1, sampleDataVersion:1,
    brief:'합주 연습 때 오늘 끝낸 곡 수를 세는 작은 안드로이드 앱. 연습 시작 화면에서 계수기로 가서 한 곡 완료를 누르고 오늘 마친 곡 수를 확인하고 싶어요. 숫자는 0에서 시작합니다. 저장은 이번 실행 동안만 하면 됩니다.'
  };
  console.log('Disposable output:', folder);
  // A browser failure should not require repeating successful subscription calls.
  const fromPrototype=process.argv.indexOf('--from-prototype');
  const previous=replay || (fromPrototype<0?null:process.argv[fromPrototype+1]);
  const spec=previous
    ? JSON.parse(await readFile(path.join(previous,'plan.json'),'utf8'))
    : (await job('plan', request, options)).spec;
  assert.ok(spec.mobileJourney?.steps.length, 'No executable journey in the approved plan');
  await writeFile(path.join(folder, 'plan.json'), JSON.stringify(spec, null, 2));
  console.log('Plan:', spec.name, '/', spec.mobileJourney.label);
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    const origin='http://127.0.0.1:4318';
    await page.route('**/*', route => route.request().url() === origin+'/'
      ? route.fulfill({contentType:'text/html',body:'<!doctype html><title>나오너 모바일 검수</title>'}) : route.abort());
    await page.goto(origin);
    for (const module of ['artifact-security','ui-kit-data','ui-kits','web-references','gallery-references','screen-components','map-runtime','sample-data','engine','design-board']) {
      await page.addScriptTag({path:path.join(root, 'dist', module+'.js')});
    }
    const design=await page.evaluate(({request,spec})=>OfficeEngine.chosenDesign({
      ...OfficeEngine.createProject(request.brief,request.mode,request.target),generatedSpec:spec
    }),{request,spec});
    let html;
    for(const phase of ['prototype','final']){
      let input={...request,phase,spec,design,designKit:design.kitId,galleryReference:design.galleryId,html};
      for (let attempt=0; attempt<=2; attempt++) {
        const scenarioFile = phase === 'prototype' ? 'scenarios.json' : 'final-scenarios.json';
        const build = (replay || previous && phase==='prototype' && attempt===0)
          ? {
              html:await readFile(path.join(previous,phase+'.html'),'utf8'),
              acceptanceTests:JSON.parse(await readFile(path.join(previous,scenarioFile),'utf8'))
            }
          : await job('build', input, options);
        await writeFile(path.join(folder, phase+'.html'), build.html);
        await writeFile(path.join(folder, scenarioFile), JSON.stringify(build.acceptanceTests, null, 2));
        const onAndroid=phase==='final' && process.argv.includes('--android');
        const {review, blockers, rendered} = await page.evaluate(async ({request,spec,build,phase,design,replay,onAndroid})=>{
          const composition=replay && phase==='final'?OfficeDesignLibrary.compositionFor(design):build.composition;
          const p = Object.assign(OfficeEngine.createProject(request.brief, request.mode, request.target), {
            mobileReviewVersion:1, planned:true, stage:phase==='prototype'?2:4, composition,
            generatedSpec:spec, acceptanceTests:build.acceptanceTests
          });
          p.generatedHtml = OfficeEngine.applyProjectKit(p,build.html);
          p.browserReview = await OfficeEngine.verifyArtifact(p);
          const blockers = OfficeEngine.checks(p).filter(row=>!row.ok && row.severity==='block');
          return {review:p.browserReview, blockers, rendered:onAndroid?OfficeEngine.renderArtifact(p):undefined};
        }, {request,spec,build,phase,design,replay:Boolean(replay),onAndroid});
        await writeFile(path.join(folder, phase+'-review.json'), JSON.stringify(review, null, 2));
        assert.equal(review.deviceRuns?.length, 2, 'Expected both device viewports');
        if (!blockers.length && review.deviceRuns.every(run=>run.ok)) {
          console.log(phase,'passed:', review.deviceRuns.map(r=>r.device+' '+r.width+'×'+r.height).join(', '), 'repairs:', attempt);
          if(onAndroid){
            const {verifyAndroidEmulator}=await import('../bridge/android-emulator.mjs');
            const result=await verifyAndroidEmulator({html:rendered,journey:spec.mobileJourney});
            await writeFile(path.join(folder,'android-review.json'),JSON.stringify(result,null,2));
            assert.ok(result.ok,result.detail);
            console.log('Android Emulator:',result.device,result.detail);
          }
          html=build.html;
          break;
        }
        console.log('Repair feedback:', blockers.map(row=>row.label+' · '+row.detail).join('\n'));
        assert.ok(!replay && attempt<2 && blockers.length, 'Generated app did not pass its release-blocking checks');
        input = {...input,html:build.html,checks:blockers};
      }
      if(replay && phase==='prototype'){
        const finalExists=await readFile(path.join(replay,'final.html'),'utf8').then(()=>true,e=>{if(e.code!=='ENOENT')throw e;return false;});
        if(!finalExists)break;
      }
    }
  } finally {
    await browser.close();
  }
}
