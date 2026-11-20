import test from 'node:test';
import assert from 'node:assert/strict';
import { job } from './jobs.mjs';
import { readAccount } from './codex.mjs';

// The opt-in smoke test consumes three small real ChatGPT turns. Test output contains no identity or project data.
test('signed-in subscription plans, builds and researches a disposable project', {skip:!['1','review'].includes(process.env.LITTLE_OFFICE_LIVE_TEST), timeout:26*60*1000}, async t=>{
  const initial=await readAccount();
  const options={ownerCheck(account){assert.equal(account.email===initial.email&&account.workspaceName===initial.workspaceName,true);}};
  const input={brief:'독서 모임용 다음 책 후보에 한 표씩 더하는 간단한 투표 웹 앱을 만들어 주세요. 외부 통신은 필요 없습니다.',target:'web'};
  let plan,html='<!doctype html><html lang="ko"><head><title>독서 투표</title></head><body><main><h1>책 투표</h1><button type="button" onclick="this.textContent=Number(this.textContent)+1">0</button></main></body></html>';
  if(process.env.LITTLE_OFFICE_LIVE_TEST==='1'){
    plan=await job('plan',input,options);
    assert.ok(plan.spec.features.length);t.diagnostic('plan: structured specification received');
    const build=await job('build',{...input,spec:plan.spec,answers:{audience:'소규모 모임'},design:{name:'차분한 서재',colors:['#243a44','#fbfaf8','#7b5036']}},options);
    assert.match(build.html,/<script\b/i);assert.match(build.html,/Content-Security-Policy/);assert.ok(build.acceptanceTests?.length);html=build.html;t.diagnostic('build: standalone interactive document and '+build.acceptanceTests.length+' acceptance scenario(s) received');
  }
  const review=await job('review',{...input,spec:plan?.spec,html,checks:[{label:'HTML 문서 생성',ok:true,detail:'완결된 HTML 확인'}]},options);
  assert.ok(review.summary.length);assert.equal(review.researchStatus,review.sources.length?'verified':'unverified');
  assert.ok(review.verified&&review.sources.length,'At least one source must be grounded in this run’s fetched document text or an opened official site');
  assert.ok(['official-documents','live-search'].includes(review.researchMethod));
  assert.ok(review.sources.every(s=>s.url.startsWith('https://')&&s.claim));
  t.diagnostic('review: '+review.researchMethod+', '+review.searchEvents+' native web actions, '+review.sources.length+' verified official source(s)');
});
