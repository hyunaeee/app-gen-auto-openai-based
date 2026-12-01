import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {verifyAndroidEmulator} from '../bridge/android-emulator.mjs';

const journey={label:'예약하기',steps:[{action:'click',selector:'#book',value:''},{action:'assertText',selector:'#done',value:'예약 완료'}]};
const html='<!doctype html><html><body><button id="book">예약하기</button><p id="done"></p></body></html>';
const sdk={adb:'/sdk/adb',emulator:'/sdk/emulator'};
const find=async()=>sdk;
function req(url,path,method='GET',headers={},body) {
  return new Promise((resolve,reject)=>{
    const r=request({hostname:'127.0.0.1',port:url.port,path,method,headers:{host:url.host,...headers}},res=>{
      let text='';res.on('data',chunk=>{text+=chunk;});res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,text}));
    });
    r.on('error',reject);r.end(body);
  });
}

test('rejects unplanned selectors, secrets and missing AVD without targeting a physical device',async()=>{
  const calls=[];
  const command=async(file,args)=>{
    calls.push([file,...args]);return file===sdk.adb?'List of devices attached\nusb-only\tdevice':'';
  };
  await assert.rejects(verifyAndroidEmulator({html,journey:{...journey,steps:[{action:'click',selector:'body',value:''},journey.steps[1]]}},{find,command}),{code:'invalid_android_preview'});
  await assert.rejects(verifyAndroidEmulator({html:html+'sk-'+'x'.repeat(35),journey},{find,command}),{code:'invalid_android_preview'});
  assert.equal(calls.length,0);
  await assert.rejects(verifyAndroidEmulator({html,journey},{find,command}),{code:'android_avd_missing'});
  assert.deepEqual(calls,[[sdk.adb,'devices'],[sdk.emulator,'-list-avds']]);
});

test('starts first configured AVD when needed and returns a scoped, validated receipt',async()=>{
  let booted=false,visited;
  const launch=async(file,name)=>{assert.equal(file,sdk.emulator);assert.equal(name,'Example_API_36');booted=true;};
  const command=async(file,args)=>{
    if(file===sdk.emulator)return 'Example_API_36\r\r\nOther_AVD';
    if(args[0]==='devices')return 'List of devices attached\nusbx\tdevice\n'+(booted?'emulator-5554\tdevice':'');
    assert.deepEqual(args.slice(0,2),['-s','emulator-5554']);
    if(args[2]==='emu')return 'Example_API_36\r\r\nOK\r\r\n';
    if(args[3]==='getprop')return '1';
    if(args[3]==='pm')return 'package:/data/example/base.apk';
    assert.deepEqual(args.slice(-3),['--ez','create_new_tab','true']);
    visited=new URL(args[args.indexOf('-d')+1]);
    assert.equal(visited.hostname,'10.0.2.2');
    const wrapper=await req(visited,visited.pathname);
    assert.equal(wrapper.code,200);
    assert.match(wrapper.text,/sandbox="allow-scripts allow-forms"/);
    assert.doesNotMatch(wrapper.text,/allow-same-origin/);
    assert.equal((await req(visited,'/')).code,404);
    assert.equal((await req(visited,visited.pathname,'GET',{host:'other.test'})).code,404);
    const receipt=wrapper.text.match(/fetch\("(\/[a-f0-9]+)"/)[1],app=wrapper.text.match(/frame.src="(\/[a-f0-9]+)"/)[1];
    const child=await req(visited,app);
    assert.match(child.headers['content-security-policy'],/default-src 'none'/);
    assert.match(child.headers['content-security-policy'],/sandbox allow-scripts allow-forms/);
    assert.ok(!child.text.includes(receipt));
    const headers={origin:visited.origin,'content-type':'application/json'};
    const success={ok:true,width:392,height:790,detail:'검수 응답',steps:[{ok:true,detail:'누름'},{ok:true,detail:'결과 확인'}]};
    assert.equal((await req(visited,receipt,'POST',{...headers,origin:'null'},JSON.stringify(success))).code,404);
    assert.equal((await req(visited,receipt,'POST',headers,JSON.stringify({...success,steps:[]}))).code,400);
    assert.equal((await req(visited,receipt,'POST',headers,JSON.stringify(success))).code,204);
    return 'Starting: Intent';
  };
  const result=await verifyAndroidEmulator({html,journey},{find,command,launch});
  assert.deepEqual([result.device,result.serial,result.label,result.ok],['Example_API_36','emulator-5554','예약하기',true]);
  assert.deepEqual(result.steps.map(row=>row.selector),['#book','#done']);
  await assert.rejects(req(visited,visited.pathname));
});

test('an overlapping verification cannot launch another preview',async()=>{
  let release;
  const waiting=new Promise(resolve=>{release=resolve;});
  const command=async(file,args)=>{
    if(args[0]==='devices'){await waiting;return 'emulator-5556\tdevice';}
    if(args.includes('emu'))return 'Plain_AVD\nOK';
    if(args.includes('getprop'))return '1';
    return '';
  };
  const active=verifyAndroidEmulator({html,journey},{find,command});
  await assert.rejects(verifyAndroidEmulator({html,journey},{find,command}),{code:'android_preview_busy'});
  release();
  await assert.rejects(active,{code:'android_chrome_missing'});
});
