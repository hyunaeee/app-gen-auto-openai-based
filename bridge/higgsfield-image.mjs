import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,unlink,writeFile} from 'node:fs/promises';
import {delimiter,isAbsolute,join} from 'node:path';
import {promisify} from 'node:util';
import {StudioError} from './codex.mjs';
import '../dist/ui-mock-reference.js';

const execute=promisify(execFile);
const privateProfile=folder=>join(folder,'.private','higgsfield-personal');
const setup=()=>new StudioError(409,'higgsfield_login_needed','개인 실행기의 --higgsfield-login 옵션으로 Higgsfield에 연결해 주세요.');
const wrongScope=()=>new StudioError(409,'higgsfield_workspace_denied','개인 기본 워크스페이스를 확인할 수 없어 이미지 생성을 중지했습니다. 개인 실행기에서 Higgsfield를 다시 연결해 주세요.');
const incomplete=()=>new StudioError(502,'higgsfield_image_failed','시안을 확인하지 못했습니다. 재생성하기 전에 Higgsfield 개인 작업 기록을 확인해 주세요.');
const mediaLimit=8*1024*1024;

function executable(){
  const windows=process.platform==='win32';
  const paths=(process.env.PATH||'').split(delimiter).map(p=>p.replace(/^"|"$/g,'')).filter(isAbsolute);
  for(const path of paths){
    const candidates=windows?[join(path,'higgsfield.exe'),join(path,'node_modules','@higgsfield','cli','vendor','hf.exe')]:[join(path,'higgsfield')];
    const file=candidates.find(existsSync);
    if(file)return file;
  }
  throw setup();
}

// The CLI's credentials and workspace preferences live in an installation-specific
// profile. Other shells can change their own workspace while an MO job is running.
async function cli(folder,args,{signal,timeout=15000,workspaceId,configPath,loginOutput=false}={}){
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
  if(loginOutput){
    // Some hosts cannot open the browser automatically. Only relay the public
    // authorization URL, never the credential response, callback or CLI account output.
    let shown=false;
    const show=chunk=>{
      if(shown)return;
      for(const match of String(chunk).matchAll(/https:\/\/[^\s"'<>]+/g)){
        try{
          const url=new URL(match[0]);
          if(!(url.hostname==='higgsfield.ai'||url.hostname.endsWith('.higgsfield.ai'))||url.username||url.password||url.hash)continue;
          if(!url.searchParams.has('code_challenge')||[...url.searchParams.keys()].some(k=>/^(code|token|access_token|refresh_token|client_secret)$/i.test(k)))continue;
          console.log('공식 로그인 주소: '+url.href);shown=true;return;
        }catch{}
      }
    };
    pending.child.stdout.on('data',show);pending.child.stderr.on('data',show);
  }
  const {stdout}=await pending;
  return stdout.trim();
}

async function requirePersonal(folder,run){
  // The CLI documents an unset workspace as its private account context. A
  // selected workspace, malformed output or a new CLI format must fail closed.
  if(await run(folder,['workspace','status','--json'])!=='No workspace selected.')throw wrongScope();
  const payload=JSON.parse(await run(folder,['workspace','list','--json']));
  const list=[payload,payload?.items,payload?.workspaces,payload?.data,payload?.data?.items,payload?.data?.workspaces].find(Array.isArray)||[];
  // The v1.2.2 CLI's display DTO omits 'type'. Do not choose a workspace
  // from its name, credits or owner role. The CLI's documented unset/default
  // context bills the personal account. Generation supplies a fresh empty
  // settings path even if a different shell switches workspaces mid-job.
  if(list.length&&list.every(w=>w&&typeof w.id==='string'&&typeof w.user_role==='string'&&w.type===undefined&&w.workspace_type===undefined)){
    const account=JSON.parse(await run(folder,['account','status','--json']));
    if(!account||typeof account!=='object'||Array.isArray(account)||!Object.keys(account).length||account.error)throw setup();
    return undefined;
  }
  const personal=list.filter(item=>(item?.type??item?.workspace_type)==='private'&&(item.user_role??item.role)==='owner');
  if(personal.length!==1||!/^([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(personal[0].id))throw wrongScope();
  return personal[0].id;
}

export async function loginPersonalHiggsfield(folder){
  await mkdir(privateProfile(folder),{recursive:true,mode:0o700});
  try{
    if(await cli(folder,['workspace','status','--json'])!=='No workspace selected.')throw wrongScope();
    await cli(folder,['auth','login'],{timeout:5*60*1000,loginOutput:true});
    await requirePersonal(folder,cli);
    await writeFile(join(privateProfile(folder),'connected'),'personal\n',{mode:0o600});
  }catch(e){throw e instanceof StudioError?e:setup();}
}
export async function higgsfieldImageAvailable(folder){
  if(!existsSync(join(privateProfile(folder),'connected')))return false;
  try{await requirePersonal(folder,cli);return true;}catch{return false;}
}

function jobObjects(value){
  if(Array.isArray(value))return value;
  if(Array.isArray(value?.jobs))return value.jobs;
  if(Array.isArray(value?.data))return value.data;
  if(Array.isArray(value?.results))return value.results;
  if(value?.data?.jobs&&Array.isArray(value.data.jobs))return value.data.jobs;
  return [value?.job||value?.data||value];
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

export async function generatePersonalMock({folder,prompt,target,signal,run=cli,fetchImpl=fetch}){
  let workspaceId;
  try{workspaceId=await requirePersonal(folder,run);}catch(e){throw e instanceof StudioError?e:setup();}
  const deadline=AbortSignal.timeout(9*60*1000);
  const guard=signal?AbortSignal.any([deadline,signal]):deadline;
  const configPath=join(privateProfile(folder),'scope-'+randomUUID()+'.json');
  const context={workspaceId,configPath,signal:guard};
  try{
    if(await run(folder,['workspace','status','--json'],{configPath,signal:guard})!=='No workspace selected.')throw wrongScope();
    const raw=await run(folder,['generate','create','nano_banana_2','--prompt',prompt,'--aspect_ratio',target==='web'?'16:9':'9:16','--resolution','1k','--json'],{...context,timeout:90000});
    const jobs=jobObjects(JSON.parse(raw));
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
  }catch(e){if(e instanceof StudioError)throw e;throw guard.aborted?new StudioError(504,'image_timeout','시안 생성 확인 시간이 지났습니다. 다시 요청하기 전에 Higgsfield 개인 작업 기록을 확인해 주세요.'):incomplete();}
  finally{await unlink(configPath).catch(()=>{});}
}
