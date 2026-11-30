// Opens a finished screen in a browser already installed on this computer, without a window, and returns pictures of it.
// The browser gets a throwaway profile and no network. The screen is a single self-contained HTML document.
import {spawn} from 'node:child_process';
import {access, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const env=process.env;
const candidates=process.platform==='win32'?[
  [env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'],[env.ProgramFiles,'Microsoft/Edge/Application/msedge.exe'],
  [env.ProgramFiles,'Google/Chrome/Application/chrome.exe'],[env['ProgramFiles(x86)'],'Google/Chrome/Application/chrome.exe'],[env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe'],
]:process.platform==='darwin'?[
  ['/Applications','Google Chrome.app/Contents/MacOS/Google Chrome'],['/Applications','Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
]:[['/usr/bin','google-chrome'],['/usr/bin','chromium'],['/usr/bin','chromium-browser'],['/usr/bin','microsoft-edge']];

export async function findBrowser(){
  for(const [base,rest] of candidates){
    if(!base)continue;
    const path=join(base,rest);
    try{await access(path);return path;}catch{}
  }
  return null;
}

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const viewport=target=>target==='web'?{width:1280,height:800,deviceScaleFactor:1,mobile:false}:{width:390,height:844,deviceScaleFactor:2,mobile:true};

function connect(url){
  const socket=new WebSocket(url),waits=new Map(),listeners=new Set();
  let next=0;
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(!message.id){for(const listener of listeners)listener(message);return;}
    const wait=waits.get(message.id);waits.delete(message.id);
    if(wait)message.error?wait.reject(Error(message.error.message)):wait.resolve(message.result);
  });
  const fail=()=>{for(const wait of waits.values())wait.reject(Error('browser closed'));waits.clear();};
  socket.addEventListener('close',fail);socket.addEventListener('error',fail);
  return {
    opened:new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',()=>reject(Error('browser unreachable')),{once:true});}),
    send:(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++next;waits.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));}),
    once:(method,ms)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{listeners.delete(listener);reject(Error('browser timeout'));},ms);
      const listener=message=>{if(message.method!==method)return;clearTimeout(timer);listeners.delete(listener);resolve(message.params);};
      listeners.add(listener);
    }),
    close:()=>socket.close(),
  };
}

// Finds up to two other destinations in the screen's own navigation and marks them, so each can be opened and photographed.
const markOthers=`(()=>{
  const seen=new Set(),found=[];
  for(const el of document.querySelectorAll('nav.mo-app-nav a,nav.mo-app-nav button,[role=tab],nav a,nav button')){
    const box=el.getBoundingClientRect(),name=(el.innerText||el.getAttribute('aria-label')||'').replace(/\\s+/g,' ').trim().slice(0,40);
    if(!box.width||!box.height||!name||seen.has(name)||el.disabled)continue;
    if(el.getAttribute('aria-current')||el.getAttribute('aria-selected')==='true'||el.target==='_blank')continue;
    seen.add(name);el.setAttribute('data-mo-capture',String(found.length));found.push(name);
    if(found.length===2)break;
  }
  return JSON.stringify(found);
})()`;

// Returns null when this computer has no browser to use. Throws when the browser could not show the screen.
export async function captureScreens(html,target,{signal,browser}={}){
  const executable=browser??await findBrowser();
  if(!executable)return null;
  const folder=await mkdtemp(join(tmpdir(),'mo-capture-'));
  const size=viewport(target);
  let child,link;
  const stop=()=>{try{child?.kill();}catch{}};
  signal?.addEventListener('abort',stop,{once:true});
  const deadline=setTimeout(stop,45000);
  try{
    const page=join(folder,'screen.html');
    await writeFile(page,html,'utf8');
    child=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-sync',
      '--hide-scrollbars','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND','--remote-debugging-port=0','--user-data-dir='+join(folder,'profile'),
      '--window-size='+size.width+','+size.height,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
    const address=await new Promise((resolve,reject)=>{
      let text='';
      const timer=setTimeout(()=>reject(Error('browser did not start')),15000);
      child.stderr.on('data',chunk=>{text+=chunk;const found=/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/.exec(text);if(found){clearTimeout(timer);resolve(found[1]);}});
      child.once('error',error=>{clearTimeout(timer);reject(error);});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('browser exited'));});
    });
    link=connect(address);await link.opened;
    const {targetInfos}=await link.send('Target.getTargets');
    const targetId=targetInfos.find(info=>info.type==='page')?.targetId??(await link.send('Target.createTarget',{url:'about:blank'})).targetId;
    const {sessionId}=await link.send('Target.attachToTarget',{targetId,flatten:true});
    const send=(method,params)=>link.send(method,params,sessionId);
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride',size);
    // Sections that appear on scroll would be blank in a tall still picture, so the page is asked for its settled state.
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const loaded=link.once('Page.loadEventFired',15000);
    await send('Page.navigate',{url:pathToFileURL(page).href});
    await loaded;
    // Entrance movement finishes before the picture is taken.
    await sleep(1500);
    const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result?.value;
    const shot=async(label,clip)=>({label,dataUrl:'data:image/jpeg;base64,'+(await send('Page.captureScreenshot',{format:'jpeg',quality:80,...(clip?{clip,captureBeyondViewport:true}:{})})).data});
    const shots=[await shot('첫 화면')];
    const height=Number(await evaluate('Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0)'))||0;
    if(height>size.height*1.25)shots.push(await shot('첫 화면을 아래까지 이어서 본 모습',{x:0,y:0,width:size.width,height:Math.min(height,size.height*3),scale:size.mobile?.75:1}));
    let others=[];
    try{others=JSON.parse(await evaluate(markOthers));}catch{}
    for(const [index,name] of others.entries()){
      await evaluate('document.querySelector(\'[data-mo-capture="'+index+'"]\')?.click()');
      await sleep(900);
      shots.push(await shot('「'+name+'」을 누른 뒤의 화면'));
    }
    await link.send('Browser.close').catch(()=>{});
    return shots;
  }finally{
    clearTimeout(deadline);signal?.removeEventListener('abort',stop);
    link?.close();stop();
    // The browser releases its profile a moment after it exits.
    for(let attempt=0;attempt<5;attempt++){try{await rm(folder,{recursive:true,force:true});break;}catch{await sleep(300);}}
  }
}
