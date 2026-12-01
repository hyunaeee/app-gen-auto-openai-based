import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { allowedOrigins, enroll, fingerprint, getOwner, loadOwnerRecord, readNickname, saveNickname } from './owner.mjs';
import { keyVerifier, unwrapKey, wrapKey } from './workspace-key.mjs';
import { readAccount, startLogin, StudioError, subscriptionImageAvailable } from './codex.mjs';
import { job } from './jobs.mjs';
import {figmaDraft} from './figma-draft.mjs';
import { vaultRequest, vaultBodyLimit } from './vault.mjs';
import { exportWithPassword } from './recovery.mjs';
import { designImage, imageGenerationAvailable } from './design-image.mjs';
import {higgsfieldImageAvailable,loginPersonalHiggsfield,confirmPersonalHiggsfield} from './higgsfield-image.mjs';
import {look, maxLookBody} from './look.mjs';
import {findBrowser} from './capture.mjs';
import {verifyAndroidEmulator} from './android-emulator.mjs';
import {deployRequest} from './deploy.mjs';
import {playDeployRequest} from './play-deploy.mjs';
import {developmentRequest} from './development.mjs';
import {deleteDevelopmentWorkspace} from './development-workspace.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const ttl=7200000;
const maxBody=750000;
const status=(res,n,data)=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(n===204?'':JSON.stringify(data));}};

async function readBody(req,limit=maxBody) {
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw new StudioError(415,'json_required','JSON 요청이 필요합니다.');
  const chunks=[];let length=0;
  const oversized=()=>new StudioError(413,'body_too_large','요청이 허용한 크기를 넘었습니다.');
  if(Number(req.headers['content-length'])>limit){req.resume();throw oversized();}
  for await (const c of req.iterator({destroyOnReturn:false})){
    length+=c.length;if(length>limit){req.resume();throw oversized();}chunks.push(c);
  }
  try{const object=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!object||typeof object!=='object'||Array.isArray(object))throw 0;return object;}
  catch{throw new StudioError(400,'invalid_json','올바른 JSON을 보내세요.');}
}
function checkNonce(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value)&&Buffer.from(value,'base64url').toString('base64url')===value;}

export function createBridge({folder=root,read=readAccount,login=startLogin,runJob=job,runLook=look,runAndroid=verifyAndroidEmulator,hasBrowser=findBrowser,renderImage=designImage,hasImageKey=imageGenerationAvailable,hasPersonalHiggsfield=higgsfieldImageAvailable,hasSubscriptionImage=subscriptionImageAvailable,signInHiggsfield=loginPersonalHiggsfield,origins,adopt,port=4317}={}) {
  const tokens=new Map();
  const operations=new Map();
  const validOperation=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
  let running=0;
  let accountRead;
  let personalLogin;
  function loginProgress(action,origin,installationId,workspaceId){
    if(!['start','status','confirm'].includes(action))throw new StudioError(400,'invalid_login_action','로그인 동작을 확인해 주세요.');
    const same=personalLogin?.origin===origin&&personalLogin?.installationId===installationId;
    if(action==='confirm'&&(!same||personalLogin?.error?.code!=='higgsfield_personal_id_needed'||!validOperation(workspaceId)))throw new StudioError(409,'invalid_personal_confirmation','개인 작업공간 ID를 확인하고 다시 시도해 주세요.');
    if(action==='confirm'||action==='start'&&personalLogin?.state!=='pending'){
      const attempt={origin,installationId,state:'pending'};personalLogin=attempt;
      Promise.resolve().then(()=>action==='confirm'?confirmPersonalHiggsfield(folder,workspaceId):signInHiggsfield(folder,url=>{attempt.url=url;})).then(
        ()=>{attempt.state='connected';},error=>{attempt.state='failed';attempt.error=error;}
      ).finally(()=>{delete attempt.url;});
    }else if(!same)throw new StudioError(409,'login_unavailable','이 작업실에서 개인 계정 연결을 다시 시작하세요.');
    if(personalLogin.state==='failed')throw personalLogin.error;
    return {state:personalLogin.state,...(personalLogin.url?{authorizeUrl:personalLogin.url}:{})};
  }
  function checkAccount(owner){
    accountRead??=Promise.resolve().then(read).finally(()=>{accountRead=null;});
    return accountRead.then(account=>{owner.assertAccount(account);return account;});
  }
  async function sendOperation(res,entry,owner){
    if(!entry.done)return status(res,202,{pending:true});
    await checkAccount(owner);
    if(entry.error)throw entry.error;
    return status(res,200,entry.result);
  }
  async function perform(kind,payload,owner,signal){
    if(kind==='development'){
      await checkAccount(owner);
      const result=await developmentRequest(folder,owner,payload,{signal});
      await checkAccount(owner);
      return result;
    }
    if(kind==='android-emulator'){
      await checkAccount(owner);
      return runAndroid(payload,{signal});
    }
    if(kind==='figma-draft')return figmaDraft(payload,{folder,owner});
    if(kind==='design-image'){
      await checkAccount(owner);
      return renderImage(payload,{signal,folder,ownerCheck:owner.assertAccount});
    }
    if(kind==='look')return runLook(payload,{ownerCheck:owner.assertAccount,signal});
    return runJob(kind,payload,{ownerCheck:owner.assertAccount,signal});
  }
  return http.createServer(async(req,res)=>{
    try {
      if(req.headers.host!==`127.0.0.1:${port}`)throw new StudioError(403,'host_denied','허용하지 않은 호스트입니다.');
      const origin=req.headers.origin;
      if(req.method==='GET'&&req.url==='/health'&&!origin)return status(res,200,{ok:true,vault:1});
      if(!(origins||await allowedOrigins(folder)).has(origin))throw new StudioError(403,'origin_denied','이 주소는 로컬 실행기에 등록되지 않았습니다.');
      res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
      if(req.method==='OPTIONS'){
        const allowed=['content-type','authorization'];
        const headers=(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
        if(!['POST','GET'].includes(req.headers['access-control-request-method'])||headers.some(x=>!allowed.includes(x)))throw new StudioError(403,'preflight_denied','허용하지 않은 요청입니다.');
        res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Private-Network','true');res.setHeader('Access-Control-Max-Age','600');return status(res,204,{});
      }
      if(req.method==='GET'&&req.url==='/health')return status(res,200,{ok:true,vault:1});
      if(req.method!=='POST')throw new StudioError(405,'post_required','POST 요청이 필요합니다.');
      const vaultAction=/^\/api\/vault\/(list|get|put|usage)$/.exec(req.url)?.[1];
      const deployHandler=req.url==='/api/deploy'?deployRequest:req.url==='/api/play-deploy'?playDeployRequest:null;
      if(!deployHandler&&!vaultAction&&!['/connect','/api/development','/api/development-cancel','/api/plan','/api/build','/api/review','/api/supervise','/api/specialist','/api/look','/api/android-emulator','/api/figma-draft','/api/design-image','/api/job-status','/api/profile/name','/api/personal-image-login','/api/workspace-key'].includes(req.url))throw new StudioError(404,'not_found','경로를 찾을 수 없습니다.');
      const now=Date.now();
      for(const [key,item] of tokens)if(item.expires<=now)tokens.delete(key);
      const owner=await getOwner(folder);
      if(req.url==='/connect'){
        const body=await readBody(req);
        if(!checkNonce(body.nonce))throw new StudioError(400,'invalid_nonce','새 로그인 요청을 시작하세요.');
        let account;
        try{account=await read();}catch(error){
          if(error.code!=='login_required')throw error;
          const next=await login();return status(res,401,{available:false,code:'login_required',reason:'공식 ChatGPT 로그인 후 다시 연결하세요.',loginUrl:next.loginUrl});
        }
        owner.assertAccount(account);
        const token=randomBytes(32).toString('base64url');
        if(tokens.size>=64)tokens.delete(tokens.keys().next().value);
        tokens.set(token,{origin,installationId:owner.installationId,expires:now+ttl});
        return status(res,200,{
          assertion:owner.assertion(origin,body.nonce),publicKey:owner.publicPem,installationId:owner.installationId,
          accountId:fingerprint(account),developmentVersion:1,workspaceKeyVersion:1,personalImageLoginVersion:1,sampleDataVersion:1,mobileReviewVersion:1,androidEmulator:1,deployVersion:1,personalOAuthLinkVersion:2,figmaDraftVersion:1,
          token,vaultKey:owner.vaultKey,resumableJobs:true,modelPolicyVersion:1,agentWorkflowVersion:1,specialistWorkflowVersion:1,designResearchVersion:2,screenLookVersion:await hasBrowser()?1:0,designReferenceVersion:1,screenComponentVersion:1,stageSkillsVersion:1,uiMockReferenceVersion:1,uiMockProviderVersion:1,visualAssetsVersion:1,subscriptionImageVersion:hasSubscriptionImage()?1:0,imageGenerationAvailable:hasImageKey(),higgsfieldImageAvailable:await hasPersonalHiggsfield(folder),profile:{email:account.email.trim(),nickname:await readNickname(folder,owner)}
        });
      }
      const credential=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
      if(!credential||tokens.get(credential)?.origin!==origin||tokens.get(credential)?.installationId!==owner.installationId)throw new StudioError(401,'session_expired','실행기 연결이 만료되었습니다. 다시 연결하세요.');
      if(req.url==='/api/personal-image-login'){
        const body=await readBody(req,256);await checkAccount(owner);
        return status(res,200,loginProgress(body.action,origin,owner.installationId,body.workspaceId));
      }
      if(req.url==='/api/workspace-key'){
        const body=await readBody(req,4096),account=await checkAccount(owner);
        if(body.action==='wrap')return status(res,200,await wrapKey(folder,account,body.password));
        if(body.action==='verifier')return status(res,200,{verifier:await keyVerifier(body.password,body.salt)});
        if(body.action!=='restore')throw new StudioError(400,'invalid_key','작업실 암호 요청을 다시 시작해 주세요.');
        if(!adopt)throw new StudioError(409,'restore_unavailable','이 실행기는 운영 계정으로 등록되어 있어 다른 작업실을 가져올 수 없습니다.');
        if(running)throw new StudioError(429,'busy','실행 중인 제작 작업을 마친 뒤 다시 시도하세요.');
        const record=await unwrapKey(body,account);
        // Later requests read the restored installation; credentials issued for the former one stop working.
        folder=await adopt(record,account);tokens.clear();
        return status(res,200,{installationId:loadOwnerRecord(record).installationId});
      }
      if(req.url==='/api/profile/name'){
        const body=await readBody(req,2048),account=await checkAccount(owner);
        const nickname=await saveNickname(folder,owner,body.nickname);
        return status(res,200,{profile:{email:account.email.trim(),nickname}});
      }
      if(deployHandler){
        await checkAccount(owner);
        const body=await readBody(req,16*1024*1024+65536);
        return status(res,200,await deployHandler(folder,owner,body,{origin}));
      }
      if(vaultAction){
        await checkAccount(owner);
        const body=await readBody(req,vaultAction==='put'?vaultBodyLimit:4096);
        const result=await vaultRequest(folder,owner.vaultKey,vaultAction,body);
        if(vaultAction==='put'&&result.record?.deleted){
          for(const [id,op] of operations)if(op.projectId===body.id&&id.startsWith(owner.installationId+'|')){
            op.controller?.abort();operations.delete(id);
          }
          await deleteDevelopmentWorkspace(folder,owner,body.id);
        }
        return status(res,200,result);
      }
      // A screen to photograph arrives with its pictures inside, so it is larger than a model request.
      const body=await readBody(req,req.url==='/api/development'?6*1024*1024:['/api/look','/api/android-emulator'].includes(req.url)?maxLookBody+65536:req.url==='/api/design-image'?64000:['/api/build','/api/specialist'].includes(req.url)?maxBody+4*Math.ceil(600*1024/3)+512:maxBody);
      if(req.url==='/api/development-cancel'){
        await checkAccount(owner);
        const op=operations.get([owner.installationId,origin,body.operationId].join('|'));
        if(!op?.controller||op.projectId!==body.projectId)throw new StudioError(404,'job_missing','이 프로젝트의 실행 기록을 찾을 수 없습니다.');
        op.controller.abort();
        return status(res,200,{cancelled:true});
      }
      if(req.url==='/api/job-status'||body.operationId!==undefined){
        if(!validOperation(body.operationId))throw new StudioError(400,'invalid_operation','작업 번호를 확인할 수 없습니다.');
        const key=[owner.installationId,origin,body.operationId].join('|');
        for(const [id,op] of operations)if(op.done&&op.expires<=now)operations.delete(id);
        const existing=operations.get(key);
        if(req.url==='/api/job-status'){
          if(!existing)throw new StudioError(404,'job_missing','실행기가 다시 시작되었거나 작업 확인 시간이 지났습니다. 현재 단계에서 다시 시도해 주세요.');
          return await sendOperation(res,existing,owner);
        }
        const kind=req.url.slice(5), {operationId,...payload}=body;
        const fingerprint=createHash('sha256').update(kind).update(JSON.stringify(payload)).digest('hex');
        if(existing){
          if(existing.fingerprint!==fingerprint)throw new StudioError(409,'job_conflict','작업 내용이 변경되었습니다. 현재 프로젝트를 다시 열어 주세요.');
          return await sendOperation(res,existing,owner);
        }
        if(running>=2)throw new StudioError(429,'busy','최대 두 개의 제작 작업이 실행 중입니다. 잠시 후 다시 시도하세요.');
        if(operations.size>=32){
          const oldest=[...operations].find(([,op])=>op.done);
          if(oldest)operations.delete(oldest[0]);
        }
        const entry={fingerprint,done:false,...(kind==='development'?{controller:new AbortController(),projectId:payload.projectId}:{})};
        operations.set(key,entry);running++;
        // A brief browser disconnect leaves this bounded job available to the same installation.
        Promise.resolve().then(()=>perform(kind,payload,owner,entry.controller?.signal)).then(
          result=>{entry.result=result;},error=>{entry.error=error;}
        ).finally(()=>{entry.done=true;entry.expires=Date.now()+ttl;running--;});
        return status(res,202,{pending:true});
      }
      if(running>=2)throw new StudioError(429,'busy','최대 두 개의 제작 작업이 실행 중입니다. 잠시 후 다시 시도하세요.');
      const controller=new AbortController();res.on('close',()=>{if(!res.writableEnded)controller.abort();});
      running++;
      try{const kind=req.url.slice(5),result=await perform(kind,body,owner,controller.signal);if(kind==='design-image')await checkAccount(owner);return status(res,200,result);}
      finally{running--;}
    }catch(error){const safe=error instanceof StudioError;status(res,safe?error.status:500,{available:false,code:safe?error.code:'bridge_error',reason:safe?error.message:'개인 실행기에서 요청을 완료하지 못했습니다.'});}
  });
}

export async function authenticatedAccount(){
    let account;
    try{account=await readAccount();}catch(error){
      if(error.code!=='login_required')throw error;
      const attempt=await startLogin();
      console.error('이 PC의 브라우저에서 공식 ChatGPT 로그인을 완료하세요.\n'+attempt.loginUrl);
      if(!await attempt.completed)throw new StudioError(401,'login_incomplete','ChatGPT 로그인이 완료되지 않았습니다.');
      account=await readAccount();
    }
    return account;
}
export function serveBridge(options={}){
  const server=createBridge(options);
  server.requestTimeout=600000;server.headersTimeout=15000;
  server.on('error',()=>{console.error(JSON.stringify({ok:false,code:'listen_failed',reason:'개인 실행기 포트를 열 수 없습니다.'}));process.exitCode=1;});
  server.listen(4317,'127.0.0.1',()=>console.log(JSON.stringify({ok:true,address:'http://127.0.0.1:4317'})));
  return server;
}
async function main(){
  const args=process.argv.slice(2);
  if(args.length<=2&&args[0]==='--higgsfield-login'){
    const owner=await getOwner(root);owner.assertAccount(await authenticatedAccount());
    await loginPersonalHiggsfield(root,undefined,args[1]);console.log('Higgsfield 개인 워크스페이스에 연결했습니다.');return;
  }
  if(args.length===1&&args[0]==='--init'){
    await enroll(root,await authenticatedAccount());console.log(JSON.stringify({ok:true,enrolled:true,publicKey:'config/owner-public.pem'}));return;
  }
  if(args.length===1&&args[0]==='--public-key'){
    const owner=await getOwner(root);owner.assertAccount(await readAccount());console.log(owner.publicPem);return;
  }
  if(args.length===2&&args[0]==='--export'){
    const owner=await getOwner(root),account=await authenticatedAccount();
    owner.assertAccount(account);await exportWithPassword(root,account,resolve(args[1]));return;
  }
  if(args.length)throw new StudioError(400,'usage','node bridge/run.mjs [--init | --public-key | --export 파일 | --higgsfield-login]');
  serveBridge();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){main().catch(error=>{console.error(JSON.stringify({ok:false,code:error.code||'startup_failed',reason:error instanceof StudioError?error.message:'개인 실행기 초기화를 완료하지 못했습니다.'}));process.exitCode=1;});}
