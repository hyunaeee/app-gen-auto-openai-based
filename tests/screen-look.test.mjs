import assert from 'node:assert/strict';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';
import {look, heldCaptures} from '../bridge/look.mjs';
import {captureScreens, findBrowser, viewport} from '../bridge/capture.mjs';
import {createBridge} from '../bridge/run.mjs';
import {enroll} from '../bridge/owner.mjs';
import {validateAccount} from '../bridge/codex.mjs';
import {randomBytes} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {createServer} from 'node:net';

const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>도장</title><style>body{margin:0;font:16px sans-serif}section[hidden]{display:none}main{min-height:2400px}</style></head><body><main><section id="home"><h1>단골도장</h1><button id="add">스탬프 찍기</button><p id="result"></p></section><section id="gift" hidden><h1>받은 선물</h1></section></main><nav class="mo-app-nav"><button aria-current="page">도장</button><button id="to-gift">선물</button></nav><script>document.querySelector("#add").onclick=()=>{document.querySelector("#result").textContent="1개"};document.querySelector("#to-gift").onclick=()=>{document.querySelector("#home").hidden=true;document.querySelector("#gift").hidden=false}</script></body></html>';
const scenario={label:'도장 찍기',steps:[{action:'click',selector:'#add',value:''},{action:'assertText',selector:'#result',value:'1개'}]};
const shots=[{label:'첫 화면',dataUrl:'data:image/jpeg;base64,Zmlyc3Q='},{label:'「선물」을 누른 뒤의 화면',dataUrl:'data:image/jpeg;base64,c2Vjb25k'}];
const request={target:'ios',brief:'동네 카페 도장 적립 앱',html,spec:{name:'단골도장',description:'도장을 모읍니다.',screens:['도장','선물'],features:['도장 찍기']},design:{name:'밝은 카드',style:'가볍고 밝게',colors:['#111111','#ffffff','#ff6600']}};

test('the reviewer is shown only the pictures and the brief, and its findings come back with a handle to the pictures',async()=>{
  const finding={screen:'첫 화면',problem:'아래쪽 버튼의 글자가 오른쪽에서 잘립니다.',fix:'버튼의 좌우 안쪽 여백을 16px로 줄이고 글자를 한 줄에 맞추세요.'};
  const result=await look({...request,previousFindings:['제목이 두 줄로 끊깁니다.']},{capture:async(source,target)=>{assert.equal(source,html);assert.equal(target,'ios');return shots;},
    async runModel(args){
      assert.deepEqual(args.screenImages,shots.map(shot=>shot.dataUrl));
      assert.equal(args.input.html,undefined);
      assert.deepEqual(args.input.captures,[{order:1,label:'첫 화면'},{order:2,label:'「선물」을 누른 뒤의 화면'}]);
      assert.deepEqual(args.input.previousFindings,['제목이 두 줄로 끊깁니다.']);
      assert.match(args.instructions,/그림에서 보이는 것만/);
      return {value:{summary:'밝고 정돈된 인상입니다.',findings:[finding]},usage:{id:'look-turn'}};
    }});
  assert.equal(result.worker,'visual-review');assert.equal(result.usage.id,'look-turn');
  assert.deepEqual(result.findings,[finding]);assert.deepEqual(result.captures,shots.map(shot=>shot.label));
  assert.deepEqual(heldCaptures(result.captureId),shots);
});

test('a picture alone needs no model, and a computer without a browser or an unusable reply stops the review',async()=>{
  const only=await look({...request,captureOnly:true},{capture:async()=>shots,runModel(){assert.fail('no review was asked for');}});
  assert.deepEqual(heldCaptures(only.captureId),shots);assert.equal(only.findings,undefined);
  await assert.rejects(look(request,{capture:async()=>null,runModel(){assert.fail();}}),{code:'capture_unavailable'});
  await assert.rejects(look(request,{capture:async()=>{throw Error('crashed');},runModel(){assert.fail();}}),{code:'capture_failed'});
  await assert.rejects(look({...request,html:'<p>조각</p>'},{capture:async()=>shots}),{code:'invalid_input'});
  await assert.rejects(look({...request,target:'watch'},{capture:async()=>shots}),{code:'invalid_input'});
  await assert.rejects(look(request,{capture:async()=>shots,runModel:async()=>({value:{summary:'',findings:[]}})}),{code:'invalid_output'});
  await assert.rejects(look(request,{capture:async()=>shots,runModel:async()=>({value:{summary:'좋습니다.',findings:[{screen:'첫 화면',problem:'',fix:''}]}})}),{code:'invalid_output'});
});

test('the repairing builder and the design supervisor are shown the held pictures; other jobs and unknown handles are not',async()=>{
  const {captureId}=await look({...request,captureOnly:true},{capture:async()=>shots});
  const design={id:0,layout:'grid',tokens:{gap:20}};
  const repaired=await job('build',{brief:request.brief,design,phase:'final',html,screenCaptureId:captureId,checks:[{label:'화면 캡처 검토',ok:false,detail:'버튼 글자가 잘립니다.'}]},{async runModel(args){
    assert.deepEqual(args.screenImages,shots.map(shot=>shot.dataUrl));
    assert.deepEqual(args.input.screenCaptures,[{order:1,label:'첫 화면'},{order:2,label:'「선물」을 누른 뒤의 화면'}]);
    assert.match(args.instructions,/창 없는 브라우저에 띄워 찍은 실제 화면/);
    return {value:{html,acceptanceTests:[scenario]}};
  }});
  assert.equal(repaired.worker,'repair');
  const spec={name:'단골도장',audience:'손님',description:'도장을 모읍니다.',screens:['도장'],features:['도장 찍기']};
  const verdict=await job('supervise',{brief:request.brief,html,spec,checks:[{ok:true,label:'작동'}],handoffStage:3,screenCaptureId:captureId},{async runModel(args){
    assert.equal(args.screenImages.length,2);assert.match(args.instructions,/디자인 인계를 판정할 때 코드와 함께 이 그림을/);
    return {value:{passed:true,summary:'화면과 동작을 확인했습니다.',findings:[]}};
  }});
  assert.ok(verdict.passed);
  // Pictures the launcher no longer holds are left out and the job still runs.
  await job('supervise',{brief:request.brief,html,spec,checks:[{ok:true,label:'작동'}],handoffStage:3,screenCaptureId:'00000000-0000-4000-8000-000000000000'},{async runModel(args){
    assert.equal(args.screenImages,undefined);assert.equal(args.input.screenCaptures,undefined);
    return {value:{passed:true,summary:'동작을 확인했습니다.',findings:[]}};
  }});
  const refused=()=>assert.fail('the request was not valid');
  await assert.rejects(job('supervise',{brief:request.brief,html,spec,checks:[],handoffStage:2,screenCaptureId:captureId},{runModel:refused}),{code:'invalid_input'});
  await assert.rejects(job('build',{brief:request.brief,design,phase:'prototype',html,screenCaptureId:captureId},{runModel:refused}),{code:'invalid_input'});
  await assert.rejects(job('build',{brief:request.brief,design,phase:'final',html,screenCaptureId:'../etc'},{runModel:refused}),{code:'invalid_input'});
});

test('the launcher accepts screens with embedded pictures for capture and authenticated Android review',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mo-look-test-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const account={type:'chatgpt',email:'owner@example.invalid',planType:'plus',workspaceName:'Local'};
  await enroll(folder,account);
  const origin='http://127.0.0.1:4318',seen=[];
  let browser='C:/browser.exe';
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(done=>probe.close(done));
  const server=createBridge({folder,port,read:async()=>validateAccount(account),hasBrowser:async()=>browser,hasImageKey:()=>false,hasPersonalHiggsfield:async()=>false,
    runJob:async()=>assert.fail('screen checks run locally'),
    runAndroid:async(payload,{signal})=>{
      assert.equal(signal.aborted,false);
      assert.deepEqual(payload.journey,scenario);
      return {device:'test-avd',ok:true,label:payload.journey.label,detail:String(payload.html.length)};
    },
    runLook:async(payload,{ownerCheck})=>{ownerCheck(validateAccount(account));seen.push(payload.html.length);return {available:true,captureId:'id',captures:['첫 화면']};}});
  server.listen(port,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
  const post=(path,body,token)=>fetch('http://127.0.0.1:'+port+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const connect=async()=>(await post('/connect',{nonce:randomBytes(32).toString('base64url')})).json();
  const session=await connect();
  assert.equal(session.screenLookVersion,1);
  assert.equal(session.androidEmulator,1);
  browser=null;assert.equal((await connect()).screenLookVersion,0);
  assert.equal((await post('/api/look',{html})).status,401);
  // Larger than any model request, as a screen with its pictures inside is.
  const large=html.replace('</body>','<!--'+'x'.repeat(3_000_000)+'--></body>');
  assert.equal((await post('/api/android-emulator',{html,journey:scenario})).status,401);
  const device=await post('/api/android-emulator',{html:large,journey:scenario},session.token);
  assert.equal(device.status,200);
  assert.deepEqual(await device.json(),{device:'test-avd',ok:true,label:scenario.label,detail:String(large.length)});
  const answer=await post('/api/look',{html:large,target:'ios'},session.token);
  assert.equal(answer.status,200);assert.equal((await answer.json()).captureId,'id');
  assert.deepEqual(seen,[large.length]);
  assert.equal((await post('/api/look',{html:'x'.repeat(9_000_000)},session.token)).status,413);
  assert.equal((await post('/api/build',{html:large},session.token)).status,413);
});

test('an installed browser photographs the first view, a long page, and a second destination',{skip:!(await findBrowser())&&'no browser on this computer'},async()=>{
  assert.deepEqual(viewport('web'),{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const taken=await captureScreens(html,'android');
  assert.deepEqual(taken.map(shot=>shot.label),['첫 화면','첫 화면을 아래까지 이어서 본 모습','「선물」을 누른 뒤의 화면']);
  for(const shot of taken){
    const bytes=Buffer.from(shot.dataUrl.replace(/^data:image\/jpeg;base64,/,''),'base64');
    assert.deepEqual([...bytes.subarray(0,3)],[0xff,0xd8,0xff]);assert.ok(bytes.length>2000);
  }
  // 390 CSS px at twice the density.
  const first=Buffer.from(taken[0].dataUrl.split(',')[1],'base64');
  const frame=first.indexOf(Buffer.from([0xff,0xc0]));
  assert.equal(first.readUInt16BE(frame+7),780);assert.equal(first.readUInt16BE(frame+5),1688);
});
