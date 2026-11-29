import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,realpath,stat,unlink,writeFile} from 'node:fs/promises';
import {createConnection,createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {basename,delimiter,dirname,isAbsolute,join} from 'node:path';
import {promisify} from 'node:util';
import {StudioError} from './codex.mjs';
import '../dist/ui-mock-reference.js';

const execute=promisify(execFile);
const privateProfile=folder=>join(folder,'.private','higgsfield-personal');
const receiptPath=folder=>join(privateProfile(folder),'private-workspace.json');
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const setup=()=>new StudioError(409,'higgsfield_login_needed','개인 실행기의 --higgsfield-login 옵션으로 Higgsfield에 연결해 주세요.');
const wrongScope=()=>new StudioError(409,'higgsfield_workspace_denied','개인 기본 워크스페이스를 확인할 수 없어 이미지 생성을 중지했습니다. 개인 실행기에서 Higgsfield를 다시 연결해 주세요.');
const incomplete=()=>new StudioError(502,'higgsfield_image_failed','시안을 확인하지 못했습니다. 재생성하기 전에 Higgsfield 개인 작업 기록을 확인해 주세요.');
const mediaLimit=8*1024*1024;
const loginPorts=[8765,8766];
const noIpv6=['EAFNOSUPPORT','EPROTONOSUPPORT','EADDRNOTAVAIL'];

function executable(){
  const windows=process.platform==='win32';
  const paths=(process.env.PATH||'').split(delimiter).map(p=>p.replace(/^"|"$/g,'')).filter(isAbsolute);
  for(const path of paths){
    const candidates=windows?[join(path,'higgsfield.exe'),join(path,'node_modules','@higgsfield','cli','vendor','hf.exe')]:[join(path,'higgsfield')];
    const file=candidates.find(existsSync);
    if(file)return file;
  }
  throw new StudioError(409,'higgsfield_cli_missing','이 컴퓨터에 공식 Higgsfield CLI를 설치한 뒤 개인 계정 연결을 다시 눌러 주세요.');
}

function bindLoopback(host,port){
  const probe=createServer(socket=>socket.destroy());
  return new Promise((resolve,reject)=>{
    probe.once('error',reject);
    probe.listen({host,port,exclusive:true,...(host==='::1'?{ipv6Only:true}:{})},()=>resolve(probe));
  });
}

export function loopbackHasListener(host,port){
  return new Promise((resolve,reject)=>{
    const socket=createConnection({host,port});
    // On Windows a wildcard listener may coexist with an address-specific
    // bind. Check who actually receives connections without sending any data.
    socket.once('connect',()=>{socket.destroy();resolve(true);});
    socket.once('error',error=>{
      socket.destroy();
      if(error.code==='ECONNREFUSED'||(host==='::1'&&noIpv6.includes(error.code)))resolve(false);
      else reject(error);
    });
    // An inconclusive connection must never be treated as a free port.
    socket.setTimeout(4500,()=>{socket.destroy();resolve(true);});
  });
}

export async function availableLoginPort({bind=bindLoopback,hasListener=loopbackHasListener}={}){
  // Clerk accepts these localhost callbacks for the official CLI client.
  for(const port of loginPorts){
    let ipv4,ipv6;
    try{
      const listeners=await Promise.all(['127.0.0.1','::1'].map(host=>hasListener(host,port)));
      if(listeners.some(Boolean))continue;
      ipv4=await bind('127.0.0.1',port);
      try{ipv6=await bind('::1',port);}
      catch(error){if(!noIpv6.includes(error.code))throw error;}
      return port;
    }catch{
      // If either loopback cannot be checked, try the next registered port.
    }finally{
      // Release both probes before starting the CLI. It owns the OAuth callback.
      await Promise.all([ipv4,ipv6].filter(Boolean).map(server=>new Promise(done=>server.close(done))));
    }
  }
  throw new StudioError(409,'higgsfield_callback_unavailable','Higgsfield 로그인에 필요한 포트(8765, 8766)를 열 수 없습니다. 해당 포트를 사용하는 프로그램을 닫고 다시 연결해 주세요.');
}

function authorizationUrl(raw,expectedPort){
  try{
    const u=new URL(raw.replaceAll('&amp;','&'));
    if(u.origin!=='https://clerk.higgsfield.ai'||u.pathname!=='/oauth/authorize'||u.username||u.password||u.hash)return;
    const p=u.searchParams;
    if(p.get('response_type')!=='code'||p.get('code_challenge_method')!=='S256'||!p.get('state')||!p.get('code_challenge')||!p.get('client_id'))return;
    if([...p.keys()].some(k=>/^(?:code|token|access_token|refresh_token|id_token|client_secret|code_verifier)$/i.test(k)))return;
    if(p.getAll('redirect_uri').length!==1)return;
    const redirect=p.get('redirect_uri');
    if(!loginPorts.some(port=>(expectedPort===undefined||port===expectedPort)&&redirect==='http://localhost:'+port+'/callback'))return;
    return u.href;
  }catch{}
}

// CLI v1.2.2 prints a link to a temporary local HTML redirect. The studio
// needs its public PKCE authorization URL. Never send the file or its path.
export async function loginUrlFromCli(output,temp=tmpdir(),expectedPort){
  for(const match of output.matchAll(/https:\/\/[^\s"'<>]+/g)){
    const direct=authorizationUrl(match[0],expectedPort);if(direct)return direct;
  }
  const wrapper=output.match(/file:\/\/[^\r\n"'<>]*?\/sign-in\.html/);
  if(!wrapper)return;
  try{
    const uri=new URL(wrapper[0]);if(uri.hostname||uri.search||uri.hash)return;
    const file=await realpath(fileURLToPath(uri)),dir=dirname(file);
    if(basename(file)!=='sign-in.html'||!/^higgsfield-auth-[\w-]+$/.test(basename(dir))||dirname(dir)!==await realpath(temp))return;
    const info=await stat(file);if(!info.isFile()||info.size>32768)return;
    const html=await readFile(file,'utf8');
    const link=/<a\b[^>]*?\bhref\s*=\s*(["'])([^"']+)\1/i.exec(html);
    return link&&authorizationUrl(link[2],expectedPort);
  }catch{}
}

// The CLI's credentials and workspace preferences live in an installation-specific
// profile. Other shells can change their own workspace while an MO job is running.
async function cli(folder,args,{signal,timeout=15000,workspaceId,configPath,onAuthorize,callbackPort}={}){
  const dir=privateProfile(folder);
  // Keep the user's normal browser profile for the OAuth UI. Only the CLI's
  // profile paths are isolated and no ambient billing workspace is inherited.
  const env={};
  for(const key of ['PATH','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','SystemRoot','WINDIR','COMSPEC','ProgramFiles','ProgramFiles(x86)','TEMP','TMP','TMPDIR','LANG','LC_ALL','DISPLAY','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS']){
    if(process.env[key])env[key]=process.env[key];
  }
  env.HIGGSFIELD_CONFIG_PATH=configPath||join(dir,'settings.json');
  env.HIGGSFIELD_CREDENTIALS_PATH=join(dir,'credentials.json');
  if(workspaceId)env.HIGGSFIELD_WORKSPACE_ID=workspaceId;
  const pending=execute(executable(),args,{shell:false,windowsHide:true,encoding:'utf8',env,signal,timeout,maxBuffer:2*1024*1024});
  if(onAuthorize){
    // Some hosts cannot open the browser automatically. Only relay the public
    // authorization URL, never the credential response, callback or CLI account output.
    let shown=false;
    for(const stream of [pending.child.stdout,pending.child.stderr]){
      let lines='';
      stream.on('data',async chunk=>{
        if(shown)return;
        lines=(lines+String(chunk)).slice(-32768);
        const url=await loginUrlFromCli(lines,tmpdir(),callbackPort);
        if(url&&!shown){shown=true;onAuthorize(url);}
      });
    }
  }
  const {stdout}=await pending;
  return stdout.trim();
}

async function requirePersonal(folder,run,explicitId){
  if(await run(folder,['workspace','status','--json'])!=='No workspace selected.')throw wrongScope();
  const payload=JSON.parse(await run(folder,['workspace','list','--json']));
  const list=[payload,payload?.items,payload?.workspaces,payload?.data,payload?.data?.items,payload?.data?.workspaces].find(Array.isArray)||[];
  let pinned=explicitId;
  try{
    const receipt=JSON.parse(await readFile(receiptPath(folder),'utf8'));
    if(receipt.version!==1||!['higgsfield-private-owner','owner-confirmed-private'].includes(receipt.source)||!uuid.test(receipt.workspaceId)||(explicitId&&explicitId!==receipt.workspaceId))throw wrongScope();
    pinned=receipt.workspaceId;
  }catch(e){if(e.code!=='ENOENT')throw wrongScope();}
  // The v1.2.2 CLI workspace list can omit type. Only the verified local
  // private-space receipt (or the owner's explicit terminal selection) can
  // identify a personal workspace in that format. Team names are arbitrary.
  const personal=list.filter(item=>{
    if(!item||!uuid.test(item.id)||String(item.user_role??item.role).toLowerCase()!=='owner')return false;
    const type=item.type??item.workspace_type;
    return pinned?item.id===pinned&&(type==='private'||type===undefined):type==='private';
  });
  if(!pinned&&!personal.length&&list.some(w=>w?.user_role==='owner'&&w.type===undefined&&w.workspace_type===undefined))
    throw new StudioError(409,'higgsfield_personal_id_needed','Higgsfield의 개인 워크스페이스 설정에서 ID를 복사해 주세요.');
  if(personal.length!==1)throw wrongScope();
  return personal[0].id;
}

async function checkConnection(folder,run,explicitId){
  const workspaceId=await requirePersonal(folder,run,explicitId);
  const configPath=join(privateProfile(folder),'scope-'+randomUUID()+'.json');
  try{
    if(await run(folder,['workspace','status','--json'],{configPath})!=='No workspace selected.')throw wrongScope();
    proJobType(await run(folder,['model','list','--image','--json'],{configPath,workspaceId}));
    return workspaceId;
  }finally{await unlink(configPath).catch(()=>{});}
}

export async function loginPersonalHiggsfield(folder,onAuthorize=url=>console.log('공식 로그인 주소: '+url),explicitId){
  if(explicitId!==undefined&&!uuid.test(explicitId))throw wrongScope();
  await mkdir(privateProfile(folder),{recursive:true,mode:0o700});
  try{
    if(await cli(folder,['workspace','status','--json'])!=='No workspace selected.')throw wrongScope();
    if(existsSync(join(privateProfile(folder),'credentials.json'))){
      try{return await confirmPersonalHiggsfield(folder,explicitId);}
      catch(e){if(e instanceof StudioError)throw e;}
    }
    const callbackPort=await availableLoginPort();
    try{await cli(folder,['auth','login','--port',String(callbackPort)],{timeout:5*60*1000,onAuthorize,callbackPort});}
    catch(e){if(e instanceof StudioError)throw e;throw new StudioError(408,'higgsfield_login_incomplete','승인을 확인하지 못했습니다. 로그인 주소를 다시 받아 이 컴퓨터에서 열어 주세요.');}
    await confirmPersonalHiggsfield(folder,explicitId);
  }catch(e){throw e instanceof StudioError?e:setup();}
}
export async function confirmPersonalHiggsfield(folder,explicitId){
  if(explicitId!==undefined&&!uuid.test(explicitId))throw wrongScope();
  const id=await checkConnection(folder,cli,explicitId);
  if(explicitId&&!existsSync(receiptPath(folder)))await writeFile(receiptPath(folder),JSON.stringify({version:1,source:'owner-confirmed-private',workspaceId:id}),{mode:0o600});
  await writeFile(join(privateProfile(folder),'connected'),'personal\n',{mode:0o600});
}
export async function higgsfieldImageAvailable(folder,run=cli){
  if(!['connected','credentials.json'].some(file=>existsSync(join(privateProfile(folder),file))))return false;
  try{await checkConnection(folder,run);return true;}catch{return false;}
}

function jobObjects(value){
  if(Array.isArray(value))return value;
  if(Array.isArray(value?.jobs))return value.jobs;
  if(Array.isArray(value?.data))return value.data;
  if(Array.isArray(value?.results))return value.results;
  if(value?.data?.jobs&&Array.isArray(value.data.jobs))return value.data.jobs;
  return [value?.job||value?.data||value];
}
// The create command has answered with a job object, a wrapped list, a bare list of
// ids and plain text across CLI builds. The job is already billed once it answers, so
// one unambiguous job id in the reply is enough to go on and collect the result.
function submittedJobs(raw){
  let jobs=[];
  try{jobs=jobObjects(JSON.parse(raw)).map(job=>typeof job==='string'?{id:job}:job);}catch{}
  const usable=job=>job&&(job.result_url||job.results||uuid.test(job.id||job.job_id||''));
  if(jobs.length===1&&usable(jobs[0]))return jobs;
  if(jobs.length>1)return jobs;
  const ids=[...new Set(raw.match(/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/gi)||[])];
  return ids.length===1?[{id:ids[0]}]:[];
}
function proJobType(raw){
  const catalog=JSON.parse(raw);
  const models=[catalog,catalog?.items,catalog?.models,catalog?.data,catalog?.data?.models,catalog?.data?.items].find(Array.isArray)||[];
  const matches=new Set();
  for(const row of models){
    const label=row?.name??row?.display_name??row?.model_name??row?.title;
    if(typeof label!=='string'||label.trim().toLowerCase().replace(/\s+/g,' ')!=='nano banana pro')continue;
    const id=row.job_type??row.id;
    if(['nano_banana_pro','nano_banana_2'].includes(id))matches.add(id);
  }
  if(matches.size!==1)throw new StudioError(409,'higgsfield_pro_unavailable','개인 계정의 모델 목록에서 Nano Banana Pro를 확인할 수 없습니다. Higgsfield 연결과 모델 목록을 확인해 주세요.');
  return [...matches][0];
}
function mediaUrl(job){
  const raw=job.result_url||job.results?.raw?.url||job.results?.rawUrl||job.results?.raw_url;
  if(typeof raw!=='string')throw incomplete();
  const url=new URL(raw);
  const host=url.hostname;
  if(url.protocol!=='https:'||url.username||url.password||url.port||!(host==='d8j0ntlcm91z4.cloudfront.net'||host.endsWith('.higgsfield.ai')))throw incomplete();
  return url;
}

async function downloadImage(url,signal,fetchImpl){
  const res=await fetchImpl(url,{signal,redirect:'error',credentials:'omit'});
  if(!res.ok||!res.body||Number(res.headers.get('content-length'))>mediaLimit)throw incomplete();
  const chunks=[];let size=0;
  for await(const part of res.body){
    size+=part.length;if(size>mediaLimit)throw incomplete();
    chunks.push(part);
  }
  const bytes=Buffer.concat(chunks);
  const type=bytes[0]===0xff?'image/jpeg':'image/png';
  const dimensions=globalThis.OfficeUIMock.dimensions(bytes,type);
  if(!dimensions||dimensions.some(v=>v<1||v>4096)||dimensions[0]*dimensions[1]>8e6)throw incomplete();
  return 'data:'+type+';base64,'+bytes.toString('base64');
}

export async function generatePersonalMock({folder,prompt,target,aspectRatio,signal,run=cli,fetchImpl=fetch}){
  let workspaceId;
  try{workspaceId=await requirePersonal(folder,run);}catch(e){throw e instanceof StudioError?e:setup();}
  const deadline=AbortSignal.timeout(9*60*1000);
  const guard=signal?AbortSignal.any([deadline,signal]):deadline;
  const configPath=join(privateProfile(folder),'scope-'+randomUUID()+'.json');
  const context={workspaceId,configPath,signal:guard};
  try{
    if(await run(folder,['workspace','status','--json'],{configPath,signal:guard})!=='No workspace selected.')throw wrongScope();
    const ratio=aspectRatio??(target==='web'?'16:9':'9:16');
    if(!['16:9','9:16','2:3','1:1'].includes(ratio))throw incomplete();
    const modelId=proJobType(await run(folder,['model','list','--image','--json'],context));
    const raw=await run(folder,['generate','create',modelId,'--prompt',prompt,'--aspect_ratio',ratio,'--resolution','1k','--json'],{...context,timeout:90000});
    const jobs=submittedJobs(raw);
    if(jobs.length!==1||!jobs[0])throw incomplete();
    let job=jobs[0];
    // Wait for the one submitted operation. Separating submit from wait keeps
    // progress messages out of JSON and avoids a second billable create.
    if(!job.result_url&&!job.results?.raw?.url&&!job.results?.rawUrl&&!job.results?.raw_url){
      const id=job.id||job.job_id;
      if(typeof id!=='string'||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))throw incomplete();
      await run(folder,['generate','wait',id,'--timeout','8m','--quiet'],{...context,timeout:9*60*1000});
      job=jobObjects(JSON.parse(await run(folder,['generate','get',id,'--json'],context)))[0];
    }
    if(!job||job.status&&job.status!=='completed')throw incomplete();
    return await downloadImage(mediaUrl(job),guard,fetchImpl);
  }catch(e){
    // Name the failing CLI step only. Its output can carry account details.
    if(!(e instanceof StudioError))console.error('Higgsfield 이미지 단계 실패: '+(String(e?.cmd||'').match(/\b(?:workspace|model|generate) \w+/)?.[0]||e?.name||'unknown'));
    if(e instanceof StudioError)throw e;throw guard.aborted?new StudioError(504,'image_timeout','시안 생성 확인 시간이 지났습니다. 다시 요청하기 전에 Higgsfield 개인 작업 기록을 확인해 주세요.'):incomplete();}
  finally{await unlink(configPath).catch(()=>{});}
}
