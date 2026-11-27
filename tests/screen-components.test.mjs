import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import '../dist/screen-components.js';

const components=globalThis.OfficeScreenComponents;
const raw='<!doctype html><html lang="ko"><head><title>테스트</title></head><body><main></main></body></html>';

test('each screen uses its own task and can select a different offline component',()=>{
  const screens=['우리 동네 서점','서점의 신간','내 책장','수업 일정','예약 입력','할 일 목록','매출 분석','메시지','회원 프로필'];
  const selected=components.plan({brief:'복합 문화 공간의 책방과 행사를 보여줘',spec:{screens}});
  assert.deepEqual(selected.map(p=>p.kind),['place-card','media-card','media-card','event-card','form-section','task-row','metric-card','message-row','detail-card']);
  assert.deepEqual(selected.map(p=>p.index),screens.map((_,i)=>i));
  assert.deepEqual(components.plan({generatedSpec:{screens:['검색'],userFlow:[{screen:'검색',action:'근처 약국을 고른다'}]}}).map(p=>p.kind),['place-card']);
  assert.equal(components.plan({brief:'분류되지 않은 서비스'})[0].kind,'record-row');
  assert.ok(components.catalog().every(({kind,label})=>kind&&label));
});

test('install is repeatable, bundled in head and excludes user strings from code',()=>{
  const selection=[{index:0,kind:'media-card',screen:'</script>private user title'}];
  const html=components.apply(raw,selection);
  assert.ok(components.installed(html));
  assert.ok(!html.includes('private user title'));
  assert.equal(components.apply(html,selection),html);
  assert.equal(components.strip(html),raw);
  assert.equal(components.apply(raw,[{index:0,kind:'</script>'}]),raw);
  assert.equal(components.installed(html.replace('data-mo-screen-components="1"','data-other')),false);
  const runtime=html.match(/<script data-mo-screen-components="1">([\s\S]+?)<\/script>/)[1];
  assert.doesNotThrow(()=>new vm.Script(runtime));
});

test('rebuild replaces older owned resources, keeping authored examples and code untouched',()=>{
  const sample=components.plan({brief:'일정 달력'});
  const original=raw.replace('<main></main>',`<!-- <head><style data-mo-screen-components="0">[data-mo-rendered]{}</style></head> --><script>const example='<style data-mo-screen-components="1">[data-mo-rendered]{}</style>';</script><textarea><head></head></textarea>`);
  const previous=original.replace('</head>','<style data-mo-screen-components="0">[data-mo-rendered]{color:red}</style><script data-mo-screen-components="0">(function mountScreenComponents(plans){}) ([]);</script></head>');
  assert.equal(components.installed(previous),false);
  assert.equal(components.strip(previous),original);
  assert.equal(components.apply(previous,sample),components.apply(original,sample));
  const authored='<style data-mo-screen-components="7">body{background:blue}</style>';
  assert.equal(components.strip(original.replace('</head>',authored+'</head>')),original.replace('</head>',authored+'</head>'));
});
