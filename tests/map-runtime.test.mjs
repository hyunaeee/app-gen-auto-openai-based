import assert from 'node:assert/strict';
import test from 'node:test';
import '../dist/map-runtime.js';

const maps=globalThis.OfficeMaps;
const policy="default-src 'none'; frame-src 'none'; connect-src 'none'";
const original='<!doctype html><html><head><title>지도</title><meta http-equiv="Content-Security-Policy" content="'+policy+'"></head><body><main><section data-mo-map></section></main></body></html>';

test('map selection honors geographic intent and the latest applied edit',()=>{
  assert.equal(maps.requested({brief:'맛집 지도를 만들어줘'}),true);
  assert.equal(maps.requested({brief:'프로젝트 로드맵과 마인드맵'}),false);
  // The verb ending 「-는지도」 is not a request for a map.
  assert.equal(maps.requested({brief:'하루 목표를 채우고 이번 주에 며칠 달성했는지도 봅니다.'}),false);
  assert.equal(maps.requested({brief:'늦을지도 모르는 약속을 알려 주는 앱'}),false);
  assert.equal(maps.requested({brief:'동네 지도 앱'}),true);
  assert.equal(maps.requested({brief:'맛집 지도',stageRequests:[{text:'지도 기능은 빼 주세요'}]}),false);
  assert.equal(maps.requested({brief:'맛집 지도',stageRequests:[{text:'지도 기능은 빼 주세요',state:'failed'}]}),true);
  assert.equal(maps.requested({brief:'여행 기록',spec:{features:['장소를 지도에 표시']}}),true);
});

test('stored and generated map pages get one widget and a narrowly scoped frame policy',()=>{
  const html=maps.prepare(original,{brief:'지도 서비스'});
  assert.ok(maps.installed(html));
  assert.equal(maps.prepare(html,{brief:'지도 서비스'}),html);
  assert.ok(html.includes("frame-src "+maps.frameSource+"; connect-src 'none'"));
  assert.equal(maps.policy(policy,original),policy);
  assert.equal(maps.policy(policy,html),policy.replace("frame-src 'none'",'frame-src '+maps.frameSource));
  assert.equal(maps.prepare(original,{brief:'독서 기록'}),original);
  assert.equal(maps.installed('<!--'+html+'-->'),false);
  const cleaned=maps.placeholder(html);
  assert.ok(cleaned.includes('<section data-mo-map>'));
  assert.equal(maps.installed(cleaned),false);
  const older=html.replace('function mapApp(source){','function mapApp(source){/* earlier bundled version */');
  assert.equal(maps.installed(older),false);
  const upgraded=maps.prepare(older,{brief:'지도 서비스'});
  assert.equal((upgraded.match(/<script data-mo-map-runtime="1">/g)||[]).length,1);
  assert.ok(maps.installed(upgraded));
});
