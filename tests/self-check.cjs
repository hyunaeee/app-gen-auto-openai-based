// The strict self-check in a real browser: every planned feature needs a passing scenario, a scenario must prove a change, and every button must respond.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage();
    await page.route('https://check.test/',r=>r.fulfill({contentType:'text/html',body:'<title>Studio</title>'}));
    await page.goto('https://check.test/');
    await page.addScriptTag({path:path.join(__dirname,'../dist/engine.js')});
    const results=await page.evaluate(async()=>{
      function app(){
        let count=0;
        const $=id=>document.getElementById(id);
        $('add').onclick=()=>{$('count').textContent=++count+'개';};
        $('memo-form').onsubmit=event=>{event.preventDefault();const row=document.createElement('li');row.textContent=$('memo').value;$('list').append(row);};
        $('help').onclick=()=>{$('tip').hidden=!$('tip').hidden;};
        if($('back')){
          $('back').onclick=()=>{$('count').hidden=true;$('back').hidden=true;$('return').hidden=false;};
          $('return').onclick=()=>{$('count').hidden=false;$('back').hidden=false;$('return').hidden=true;};
        }
        if($('ask'))$('ask').onclick=()=>{confirm('모두 지울까요?');};
        if($('later'))$('later').onclick=()=>{setTimeout(()=>{$('count').textContent='새로 고침';},400);};
      }
      const screen=extra=>'<!doctype html><html lang="ko"><head><title>단골도장</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><h1>단골도장</h1>'+
        '<p id="count">0개</p><button id="add">도장 찍기</button><form id="memo-form"><label>메모 <input id="memo" required></label><button id="save">저장</button></form><ul id="list"></ul>'+
        '<button id="help">도움말</button><p id="tip" hidden>도장 열 개를 모으면 음료 한 잔을 드립니다.</p>'+extra+'</main><script>('+app.toString()+')();</'+'script></body></html>';
      const stamp={feature:'도장 찍기',label:'도장 한 개 찍기',steps:[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#count',value:'1개'}]};
      const memo={feature:'메모 추가',label:'메모 저장',steps:[{action:'fill',selector:'#memo',value:'우유 적게'},{action:'click',selector:'#save',value:''},{action:'assertText',selector:'#list',value:'우유 적게'}]};
      // Clicks a real button, then checks a heading that was there from the start.
      const hollow={feature:'메모 추가',label:'메모 화면 확인',steps:[{action:'click',selector:'#help',value:''},{action:'assertText',selector:'h1',value:'단골도장'},{action:'assertPresent',selector:'#memo',value:''}]};
      const revisit={feature:'도장 찍기',label:'돌아와서 도장 확인',steps:[
        {action:'click',selector:'#back',value:''},{action:'click',selector:'#return',value:''},
        {action:'assertText',selector:'#count',value:'1개'}]};
      const unrelated={feature:'도장 찍기',label:'도움말로 도장 확인',steps:[
        {action:'click',selector:'#add',value:''},{action:'click',selector:'#help',value:''},
        {action:'assertText',selector:'#count',value:'2개'}]};
      const run=async(tests,extra='')=>{
        const p={...OfficeEngine.createProject('동네 카페 도장 적립 앱','auto'),designKit:null,stage:2,generatedHtml:screen(extra),acceptanceTests:tests,
          generatedSpec:{name:'단골도장',screens:['도장'],features:['도장 찍기','메모 추가'],featureDetails:[{name:'도장 찍기'},{name:'메모 추가'}]}};
        p.browserReview=await OfficeEngine.verifyArtifact(p);
        const rows=OfficeEngine.checks(p);
        const pick=label=>{const row=rows.find(item=>item.label===label);return row?{ok:row.ok,detail:row.detail,severity:row.severity}:null;};
        return {stamp:pick('기능 검증 · 도장 찍기'),memo:pick('기능 검증 · 메모 추가'),hollow:pick('기능 · 메모 화면 확인'),dead:pick('눌러도 반응 없는 버튼'),
          revisit:pick('기능 · 돌아와서 도장 확인'),unrelated:pick('기능 · 도움말로 도장 확인'),
          blocked:rows.filter(row=>!row.ok&&row.severity==='block').map(row=>row.label)};
      };
      const legacy=test=>({label:test.label,steps:test.steps});
      return {
        good:await run([stamp,memo]),
        revisit:await run([stamp,memo,revisit],'<button id="back">처음으로</button><button id="return" hidden>계수기로 돌아가기</button>'),
        unrelated:await run([stamp,memo,unrelated]),
        uncovered:await run([stamp]),
        hollow:await run([stamp,hollow]),
        failing:await run([stamp,{...memo,steps:[...memo.steps.slice(0,2),{action:'assertText',selector:'#list',value:'없는 글'}]}]),
        dead:await run([stamp,memo],'<button id="share">공유하기</button>'),
        answered:await run([stamp,memo],'<button id="ask">모두 지우기</button><button id="later">새로 고침</button>'),
        // A build from before the strict self-check keeps its earlier rules.
        legacy:await run([legacy(stamp),legacy(hollow)],'<button id="share">공유하기</button>'),
      };
    });
    const {good,revisit,unrelated,uncovered,hollow,failing,dead,answered,legacy}=results;
    assert.deepEqual(revisit.blocked,[],JSON.stringify(revisit));
    assert.ok(revisit.revisit.ok);assert.match(revisit.revisit.detail,/1개/);
    assert.equal(unrelated.unrelated.ok,false);assert.match(unrelated.unrelated.detail,/이미 참/);
    assert.deepEqual(good.blocked,[],JSON.stringify(good));
    assert.ok(good.stamp.ok&&good.memo.ok&&good.dead.ok);assert.match(good.memo.detail,/메모 저장/);
    assert.equal(good.stamp.severity,'block');
    assert.equal(uncovered.memo.ok,false);assert.match(uncovered.memo.detail,/시나리오가 없습니다/);assert.ok(uncovered.stamp.ok);
    assert.equal(hollow.hollow.ok,false);assert.match(hollow.hollow.detail,/조작하기 전에도 이미 참/);
    assert.equal(hollow.memo.ok,false);assert.match(hollow.memo.detail,/통과하지 못했습니다/);
    assert.equal(failing.memo.ok,false);assert.ok(failing.stamp.ok);
    assert.equal(dead.dead.ok,false);assert.match(dead.dead.detail,/공유하기/);assert.doesNotMatch(dead.dead.detail,/도움말|도장 찍기/);
    assert.deepEqual(dead.blocked,['눌러도 반응 없는 버튼']);
    assert.ok(answered.dead.ok,JSON.stringify(answered.dead));
    assert.deepEqual([legacy.stamp,legacy.memo,legacy.dead],[null,null,null]);assert.deepEqual(legacy.blocked,[]);
    console.log('Edge ran the strict self-check: a covered app passed; a feature without a scenario, a scenario true before any action, a failing scenario and a button that does nothing were each blocked; dialogs and delayed updates counted as responses; an earlier build kept its earlier rules.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
