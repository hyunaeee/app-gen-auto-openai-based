import {execFile, spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {access} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {StudioError} from './codex.mjs';
import {cleanMobileJourney} from './feature-spec.mjs';
import '../dist/artifact-security.js';

const execute = promisify(execFile);
const error = (code,message,status=503) => new StudioError(status,code,message);
const badInput = () => error('invalid_android_preview','완성된 앱 HTML과 기획한 모바일 동선을 확인해 주세요.',400);
const avdName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const maxHtmlSize = 8*1024*1024;
let busy = false;

function inputOf(data) {
  const html = data?.html;
  if (typeof html!=='string' || !/^\s*<!doctype\s+html\b/i.test(html) || Buffer.byteLength(html)>maxHtmlSize ||
      globalThis.OfficeArtifactSecurity.redact(html)!==html || !Array.isArray(data.journey?.steps) || data.journey.steps.length>6) throw badInput();
  // This route gets the executable plan; its named screen triggers have already been checked at planning time.
  const kinds={click:'button',fill:'field',change:'field'};
  const flow=data.journey.steps.map((step,i,steps)=>({trigger:{kind:i===steps.length-1?'none':kinds[step?.action]}}));
  return {html,journey:cleanMobileJourney(data.journey,flow,badInput)};
}

async function findSdk() {
  const win=process.platform==='win32',home=homedir();
  const fallback=win&&process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'Android','Sdk'):
    process.platform==='darwin'?join(home,'Library','Android','sdk'):join(home,'Android','Sdk');
  for(const root of new Set([process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,fallback].filter(Boolean))){
    const adb=join(root,'platform-tools',win?'adb.exe':'adb'),emulator=join(root,'emulator',win?'emulator.exe':'emulator');
    try { await Promise.all([access(adb),access(emulator)]); return {adb,emulator}; } catch {}
  }
  throw error('android_sdk_missing','Android SDK의 Platform-Tools와 Android Emulator를 설치하고 ANDROID_HOME을 확인해 주세요.');
}

async function run(file,args,signal) {
  const {stdout}=await execute(file,args,{signal,timeout:10000,maxBuffer:256*1024,windowsHide:true,encoding:'utf8'});
  return stdout.trim();
}
function startAvd(executable,name) {
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,['-avd',name,'-read-only','-no-snapshot-save'],{detached:true,stdio:'ignore',windowsHide:true});
    child.once('error',reject);
    child.once('spawn',()=>{child.unref();resolve();});
  });
}
function emulatorSerials(stdout) {
  return stdout.split(/\r?\n/).map(line=>line.match(/^(emulator-\d+)\s+(?:device|offline)\b/)?.[1]).filter(Boolean);
}
async function pickAvd(sdk,cmd,start,signal) {
  const devices=async()=>emulatorSerials(await cmd(sdk.adb,['devices'],signal));
  const initial=await devices();
  let wanted;
  if(!initial.length){
    wanted=(await cmd(sdk.emulator,['-list-avds'],signal)).split('\n').map(line=>line.trim()).find(name=>avdName.test(name));
    if(!wanted) throw error('android_avd_missing','Android Studio 기기 관리자에서 Chrome이 들어 있는 가상 기기를 하나 만들어 주세요.');
    await start(sdk.emulator,wanted);
  }
  const deadline=Date.now()+150000;
  while(Date.now()<deadline){
    signal?.throwIfAborted();
    for(const serial of initial.length?[initial[0]]:await devices()){
      const adb=(...args)=>cmd(sdk.adb,['-s',serial,...args],signal);
      try{
        const name=(await adb('emu','avd','name')).split('\n')[0].trim();
        if(!avdName.test(name) || (wanted && name!==wanted))continue;
        if((await adb('shell','getprop','sys.boot_completed')).trim()==='1') return {name,serial,adb};
      }catch{signal?.throwIfAborted();}
    }
    await delay(800,undefined,{signal});
  }
  throw error('android_boot_timeout','가상 기기가 제시간에 부팅되지 않았습니다. Android Studio 기기 관리자에서 부팅 상태를 확인해 주세요.',504);
}

// Injected before the generated app. The enclosing page keeps the host receipt URL outside the opaque child.
function phoneProbe(journey,key) {
  document.currentScript.remove();
  const post=parent.postMessage.bind(parent),timer=setTimeout.bind(window);
  let runtimeError=false;
  addEventListener('error',e=>{if(e.message)runtimeError=true;});
  addEventListener('unhandledrejection',()=>{runtimeError=true;});
  const pause=ms=>new Promise(done=>timer(done,ms));
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const visible=el=>el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&
    (typeof el.checkVisibility!=='function'||el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  const find=step=>{const hits=document.querySelectorAll(step.selector);return hits.length===1&&visible(hits[0])?hits[0]:null;};
  const valueOf=el=>['checkbox','radio'].includes(el.type)?String(el.checked):el.value;
  const matches=(el,step)=>Boolean(el)&&(step.action==='assertText'?clean(el.innerText).includes(clean(step.value)):valueOf(el)===step.value);
  function observedResult(el,step){
    if(step.action==='assertValue'&&el.type==='password')return '(가려진 값)';
    const actual=clean(step.action==='assertText'?el.innerText:valueOf(el));
    const start=Math.max(0,actual.indexOf(clean(step.value))-16);
    const snippet=Array.from(actual.slice(start)).slice(0,72).join('');
    return (start?'…':'')+snippet+(start+snippet.length<actual.length?'…':'');
  }
  function act(el,step){
    if(el.closest('[inert],:disabled,[aria-disabled=true]')) throw Error('조작할 수 없는 요소입니다.');
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    const r=el.getBoundingClientRect(),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
    if(right<=left||bottom<=top||![.5,.2,.8].some(x=>[.5,.2,.8].some(y=>el.contains(document.elementFromPoint(left+(right-left)*x,top+(bottom-top)*y)))))
      throw Error('화면 밖에 있거나 다른 요소가 가리고 있습니다.');
    if(step.action==='click'){
      const link=el.closest('a[href]');
      if((link&&!link.getAttribute('href').startsWith('#'))||el.closest('[download]')||el.matches('input[type=file]'))throw Error('앱 안에서 누를 수 있는 요소가 필요합니다.');
      el.click();return;
    }
    if(!el.matches('input,textarea,select')||el.readOnly||el.matches('input[type=file],input[type=password]'))throw Error('예시 값을 입력할 수 있는 항목이 필요합니다.');
    if(['checkbox','radio'].includes(el.type)){
      if(!['true','false'].includes(step.value))throw Error('선택 상태의 값을 확인해 주세요.');
      el.checked=step.value==='true';
    }else el.value=step.value;
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  }
  addEventListener('load',async()=>{
    const steps=[],last=journey.steps.at(-1);
    let ok=false,detail='기획한 동선을 마치지 못했습니다.';
    const onceReady=async(step,check)=>{
      const end=Date.now()+3500;
      do{const el=find(step);if(el&&check(el))return el;await pause(70);}while(Date.now()<end);
      throw Error('기획한 요소 또는 기대 결과를 화면에서 확인하지 못했습니다.');
    };
    try{
      await onceReady(journey.steps[0],()=>true);
      if(matches(find(last),last))throw Error('조작하기 전부터 마지막 결과가 화면에 있습니다.');
      for(const [i,step] of journey.steps.entries()){
        const assertion=i===journey.steps.length-1;
        try{
          const el=await onceReady(step,el=>!assertion||matches(el,step));
          if(i===journey.steps.length-2 && matches(find(last),last))throw Error('마지막 조작 직전에 이미 기대 결과가 화면에 있습니다.');
          if(!assertion)act(el,step);
          steps.push({ok:true,detail:assertion?'확인한 결과 · '+observedResult(el,step):step.action==='click'?'눌렀습니다.':'입력했습니다.'});
          await pause(35);
        }catch(e){steps.push({ok:false,detail:e.message});throw Error((i+1)+'단계 '+step.selector+' · '+e.message);}
      }
      if(runtimeError)throw Error('앱에서 자바스크립트 실행 오류가 발생했습니다.');
      ok=true;detail='기획한 '+steps.length+'단계를 실행했습니다. '+steps.at(-1).detail;
    }catch(e){detail=String(e.message).slice(0,240);}
    post({key,ok,detail,width:innerWidth,height:innerHeight,steps},'*');
  },{once:true});
}

function encode(value){return JSON.stringify(value).replace(/</g,'\\u003c');}
function receiptText(value,limit){
  return globalThis.OfficeArtifactSecurity.redact(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,limit);
}
async function previewServer({html,journey},signal) {
  const nonce=()=>randomBytes(24).toString('hex');
  const visit='/'+nonce(),app='/'+nonce(),receipt='/'+nonce(),key=nonce(),scriptNonce=nonce();
  const childPolicy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; sandbox allow-scripts allow-forms; frame-ancestors 'self'";
  const parentPolicy="default-src 'none'; frame-src 'self'; script-src 'nonce-"+scriptNonce+"'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'";
  let host,finish;
  const result=new Promise(resolve=>{finish=resolve;});
  const frameHtml='<!doctype html><script>('+phoneProbe.toString()+')('+encode(journey)+','+encode(key)+');</script>'+html.replace(/^\s*<!doctype\s+html[^>]*>/i,'');
  const wrapper='<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>나오너 · Android 앱 실행</title><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style></head>'+
    '<body><iframe title="앱" sandbox="allow-scripts allow-forms"></iframe><script nonce="'+scriptNonce+'">const frame=document.querySelector("iframe");addEventListener("message",e=>{if(e.source!==frame.contentWindow||e.origin!=="null"||e.data?.key!== '+encode(key)+')return;'+
    'const {ok,detail,width,height,steps}=e.data;fetch('+encode(receipt)+',{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ok,detail,width,height,steps})}).catch(()=>{});});frame.src='+encode(app)+';</script></body></html>';
  const server=createServer(async(req,res)=>{
    const fail=status=>{res.writeHead(status);res.end();};
    if(req.headers.host!==host)return fail(404);
    if(req.method==='GET'&&(req.url===visit||req.url===app)){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()',
        'Content-Security-Policy':req.url===visit?parentPolicy:childPolicy});
      return res.end(req.url===visit?wrapper:frameHtml);
    }
    if(req.method!=='POST'||req.url!==receipt||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return fail(404);
    try{
      let bytes=0;const parts=[];
      for await(const chunk of req){bytes+=chunk.length;if(bytes>8192)return fail(413);parts.push(chunk);}
      const raw=JSON.parse(Buffer.concat(parts).toString('utf8'));
      if(typeof raw.ok!=='boolean'||typeof raw.detail!=='string'||!Array.isArray(raw.steps)||raw.steps.length>journey.steps.length||
        ![raw.width,raw.height].every(n=>Number.isInteger(n)&&n>0&&n<=16000))return fail(400);
      const steps=raw.steps.map((row,i)=>{
        if(typeof row?.ok!=='boolean'||typeof row.detail!=='string')throw Error();
        return {action:journey.steps[i].action,selector:journey.steps[i].selector,ok:row.ok,detail:receiptText(row.detail,150)};
      });
      if(raw.ok && (steps.length!==journey.steps.length || !steps.every(s=>s.ok)))return fail(400);
      res.writeHead(204);res.end();
      finish({ok:raw.ok,detail:receiptText(raw.detail,240),width:raw.width,height:raw.height,steps});
    }catch{if(!res.headersSent)fail(400);}
  });
  server.requestTimeout=5000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  host='10.0.2.2:'+server.address().port;
  return {url:'http://'+host+visit,close:()=>{server.close();server.closeAllConnections();},
    async wait(){
      const controller=new AbortController();
      try{return await Promise.race([result,delay(45000,null,{signal:AbortSignal.any([controller.signal,...(signal?[signal]:[])])}).then(()=>{
        throw error('android_chrome_timeout','Chrome에서 검수 결과를 받지 못했습니다. 가상 기기에서 Chrome 첫 실행 안내를 마치고 다시 시도해 주세요.',504);
      })]);}finally{controller.abort();}
    }};
}

export async function verifyAndroidEmulator(data,{signal,find=findSdk,command=run,launch=startAvd}={}) {
  const input=inputOf(data);
  if(busy)throw error('android_preview_busy','다른 앱을 가상 기기에서 확인 중입니다. 끝난 뒤 다시 시도해 주세요.',409);
  busy=true;
  let preview;
  try{
    signal?.throwIfAborted();
    const avd=await pickAvd(await find(),command,launch,signal);
    if(!/^package:/m.test(await avd.adb('shell','pm','path','com.android.chrome')))throw error('android_chrome_missing','선택한 가상 기기에 Chrome이 필요합니다. Chrome이 설치된 AVD를 실행해 주세요.');
    preview=await previewServer(input,signal);
    const started=await avd.adb('shell','am','start','-a','android.intent.action.VIEW','-d',preview.url,'-p','com.android.chrome','--ez','create_new_tab','true');
    if(/(?:Error:|Exception|unable to resolve)/i.test(started))throw error('android_chrome_unavailable','가상 기기에서 Chrome을 열지 못했습니다.');
    const result=await preview.wait();
    return {device:avd.name,serial:avd.serial,label:input.journey.label,checkedAt:new Date().toISOString(),...result};
  }catch(e){
    if(e instanceof StudioError)throw e;
    if(signal?.aborted)throw error('android_preview_aborted','Android 검수를 중단했습니다.',409);
    throw error('android_preview_unavailable','Android Emulator나 ADB에 연결하지 못했습니다. SDK 경로와 가상 기기 상태를 확인해 주세요.');
  }finally{preview?.close();busy=false;}
}
