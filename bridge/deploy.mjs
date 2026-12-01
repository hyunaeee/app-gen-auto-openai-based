import {createHash, randomUUID} from 'node:crypto';
import {StudioError} from './codex.mjs';
import {withDeployState} from './deploy-store.mjs';
import '../dist/artifact-security.js';

const maxHtml = 8 * 1024 * 1024;
const apiOrigin = 'https://api.vercel.com';
const vercelId = /^prj_[A-Za-z0-9]{1,90}$/;
const teamId = /^team_[A-Za-z0-9]{1,90}$/;
const deploymentId = /^dpl_[A-Za-z0-9]{1,90}$/;
const publicHost = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/;
const timers = new Map();
const issue = (status,code,message) => new StudioError(status,code,message);
const digest = (value,algorithm='sha256') => createHash(algorithm).update(value).digest('hex');
const ambiguous = () => issue(503,'vercel_network','Vercel 응답을 받지 못했습니다. 잠시 후 배포 상태를 확인해 주세요.');

function view(state) {
  if (!state) return {provider:'vercel',connected:false};
  const current = state.queue ?? state.run;
  const deployment = current && {
    sourceHash:current.sourceHash,revision:current.revision,status:current.status,
    ...(current.deploymentId && {deploymentId:current.deploymentId}),
    ...(current.url && {url:current.url}),...(current.error && {error:current.error})
  };
  return {provider:'vercel',connected:true,vercelProjectId:state.vercelProjectId,projectName:state.projectName,
    teamId:state.teamId,autoEnabled:state.autoEnabled, ...(state.domain && {targetUrl:'https://'+state.domain}),
    ...(deployment && {deployment}),...(state.lastPublished && {lastPublished:state.lastPublished})};
}

function client(state,options) {
  return async (path,{query={},method='GET',json,bytes,headers={},allowMissing=false}={}) => {
    const url = new URL(path,apiOrigin);
    if (state.teamId) url.searchParams.set('teamId',state.teamId);
    for (const [key,value] of Object.entries(query)) url.searchParams.set(key,String(value));
    const timeout = AbortSignal.timeout(20000);
    const signal = options.signal ? AbortSignal.any([timeout,options.signal]) : timeout;
    let response;
    try {
      response = await (options.fetch ?? fetch)(url,{method,redirect:'error',signal,
        headers:{Authorization:'Bearer '+state.token,...(json && {'Content-Type':'application/json'}),...headers},
        ...(json ? {body:JSON.stringify(json)} : bytes ? {body:bytes} : {})});
      if (response.ok) return bytes ? null : await response.json();
    } catch { throw ambiguous(); }
    await response.body?.cancel().catch(()=>{});
    if (allowMissing && response.status===404) return null;
    if ([401,403].includes(response.status)) throw issue(403,'vercel_access','Vercel 토큰과 팀 권한을 확인하고 배포 계정을 다시 연결해 주세요.');
    if (response.status===404) throw issue(404,'vercel_missing','Vercel에서 배포 대상을 찾을 수 없습니다. 프로젝트 ID와 팀 ID를 확인해 주세요.');
    if (response.status===429) throw issue(429,'vercel_limit','Vercel 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
    if (response.status>=500) throw ambiguous();
    throw issue(422,'vercel_rejected','Vercel이 배포 요청을 거절했습니다. 프로젝트의 빌드 설정과 배포 권한을 확인해 주세요.');
  };
}

function guardHost(state,origin) {
  let host = '';
  try { host = new URL(origin).hostname; } catch {}
  return new Set(['me-owner.vercel.app',state.studioHost,host].filter(Boolean));
}

async function checkDomains(state,request,origin) {
  const guarded = guardHost(state,origin);
  const verified = [];
  let cursor;
  for (let page=0;page<10;page++) {
    const result = await request('/v9/projects/'+state.vercelProjectId+'/domains',{query:{limit:100,...(cursor && {until:cursor})}});
    if (!Array.isArray(result.domains)) throw ambiguous();
    for (const domain of result.domains) {
      if (guarded.has(domain.name)) throw issue(409,'vercel_workspace_target','나오너 작업실의 운영 주소입니다. 이 앱 전용 Vercel 프로젝트를 연결해 주세요.');
      if (publicHost.test(domain.name) && domain.projectId===state.vercelProjectId && domain.verified===true &&
          !domain.redirect && !domain.gitBranch && !domain.customEnvironmentId) verified.push(domain.name);
    }
    if (!result.pagination?.next) {
      if (state.domain && !verified.includes(state.domain)) throw issue(409,'vercel_domain_changed','연결한 운영 주소가 Vercel 프로젝트에서 사라졌습니다. Vercel 도메인 설정을 확인해 주세요.');
      return state.domain || verified.sort()[0] || '';
    }
    cursor=result.pagination.next;
  }
  throw issue(409,'vercel_domains','도메인이 너무 많아 배포 대상을 확인할 수 없습니다. 이 앱 전용 Vercel 프로젝트를 연결해 주세요.');
}

function validateSource(body,state) {
  if (!Number.isSafeInteger(body.revision) || body.revision<1 || typeof body.html!=='string' || !/^<!doctype html[\s>]/i.test(body.html) ||
      Buffer.byteLength(body.html)>maxHtml || digest(body.html)!==body.sourceHash) {
    throw issue(400,'deploy_source','저장한 검수본과 배포 파일이 다릅니다. 최신 프로젝트를 열고 다시 검수해 주세요.');
  }
  if (body.html.includes(state.token) || globalThis.OfficeArtifactSecurity.redact(body.html)!==body.html) {
    throw issue(400,'deploy_secret','배포 파일에서 인증 정보를 발견했습니다. 해당 값을 지운 뒤 다시 검수해 주세요.');
  }
}

function configFor(html) {
  const mapFrame='https://www.openstreetmap.org/export/embed.html';
  const frame=html.includes('frame-src '+mapFrame) ? mapFrame : "'none'";
  const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src "+frame+"; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'";
  return JSON.stringify({framework:null,buildCommand:'',installCommand:'',outputDirectory:'public',
    headers:[{source:'/(.*)',headers:[{key:'Content-Security-Policy',value:policy},{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'}]}]});
}

async function checkPublished(domain,run,options) {
  if (!publicHost.test(domain)) throw issue(409,'vercel_domain','Vercel 프로젝트의 운영 주소를 확인해 주세요.');
  const timeout = AbortSignal.timeout(15000);
  const signal = options.signal ? AbortSignal.any([timeout,options.signal]) : timeout;
  try {
    // A production URL can exist while deployment protection is showing a login
    // screen. Fetch only the managed host, anonymously, and verify the actual bytes.
    const response = await (options.fetch ?? fetch)('https://'+domain+'/',{redirect:'manual',signal,cache:'no-store'});
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if ([301,302,303,307,308,401,403].includes(response.status)) {
        throw issue(422,'vercel_private','운영 주소를 열면 로그인이나 리디렉션 화면이 나옵니다. Vercel의 운영 배포 접근 설정을 확인해 주세요.');
      }
      return false;
    }
    const bytes = createHash('sha256');
    let count = 0;
    for await (const chunk of response.body) {
      count += chunk.length;
      if (count > maxHtml) return false;
      bytes.update(chunk);
    }
    return bytes.digest('hex')===run.sourceHash;
  } catch (error) { if (error instanceof StudioError) throw error; throw ambiguous(); }
}

function fail(run,message) {
  run.status='failed'; run.error=message;
  delete run.html;
}

async function submit(state,run,request,save,options) {
  state.domain=await checkDomains(state,request,options.origin);
  const bytes=Buffer.from(run.html,'utf8'),sha=digest(bytes,'sha1');
  await request('/v2/files',{method:'POST',bytes,headers:{'Content-Type':'application/octet-stream','x-vercel-digest':sha}});
  // Persist the receipt before the only non-idempotent request. A lost response
  // can then be reconciled with the provider without immediately issuing another.
  run.submittedAt=Date.now();
  await save(state);
  const body={name:state.projectName,project:state.vercelProjectId,target:'production',
    files:[{file:'public/index.html',sha,size:bytes.length},{file:'vercel.json',data:Buffer.from(configFor(run.html)).toString('base64'),encoding:'base64'}],
    meta:{naonerReceipt:run.receipt,naonerHash:run.sourceHash}};
  const result=await request('/v13/deployments',{method:'POST',json:body});
  if (!deploymentId.test(result.id)) throw ambiguous();
  run.deploymentId=result.id;
  delete run.html;
  await save(state);
}

async function advance(state,save,options) {
  const run=state.run,request=client(state,options);
  try {
    if (!run.deploymentId && run.submittedAt) {
      const result=await request('/v6/deployments',{query:{projectId:state.vercelProjectId,target:'production',limit:100,
        'meta-naonerReceipt':run.receipt,since:run.submittedAt-60000}});
      const found=result.deployments?.find(item=>item.meta?.naonerReceipt===run.receipt && item.meta.naonerHash===run.sourceHash && deploymentId.test(item.uid));
      if (found) { run.deploymentId=found.uid; delete run.html; await save(state); }
      else {
        if (Date.now()-run.submittedAt>120000) fail(run,'Vercel에서 이전 배포 요청을 찾지 못했습니다. 다시 배포해 주세요.');
        return;
      }
    }
    if (!run.deploymentId) await submit(state,run,request,save,options);
    const info=await request('/v13/deployments/'+run.deploymentId);
    if (info.id!==run.deploymentId || info.projectId!==state.vercelProjectId || info.target!=='production' ||
        info.meta?.naonerReceipt!==run.receipt || info.meta.naonerHash!==run.sourceHash) {
      fail(run,'Vercel이 반환한 배포와 요청한 검수본이 다릅니다. 프로젝트 설정을 확인해 주세요.'); return;
    }
    if (['ERROR','CANCELED','BLOCKED'].includes(info.readyState)) {
      fail(run,'Vercel에서 배포를 완료하지 못했습니다. 해당 배포의 빌드 기록을 확인한 뒤 다시 시도해 주세요.'); return;
    }
    if (info.readyState!=='READY') return;
    state.domain ||= await checkDomains(state,request,options.origin);
    const alias=state.domain && await request('/v4/aliases/'+state.domain,{allowMissing:true});
    if (alias?.deploymentId===run.deploymentId && alias.projectId===state.vercelProjectId && !alias.redirect &&
        await checkPublished(state.domain,run,options)) {
      run.status='ready'; run.url='https://'+state.domain;
      state.lastPublished={sourceHash:run.sourceHash,revision:run.revision,url:run.url,deploymentId:run.deploymentId};
      delete run.error;
    } else if (Date.now()-run.submittedAt>300000) {
      fail(run,'운영 주소에서 검수한 파일을 확인하지 못했습니다. Vercel에 연결한 운영 도메인을 확인해 주세요.');
    }
  } catch (error) {
    if (!(error instanceof StudioError)) throw error;
    // Failed reads do not prove an accepted production deployment has stopped.
    // Keep the ID to await its terminal state after reconnecting or a retry.
    if ((run.deploymentId && ['vercel_access','vercel_network','vercel_limit'].includes(error.code)) ||
        (run.submittedAt && error.code==='vercel_network')) run.error=error.message;
    else fail(run,error.message);
  }
}

function schedule(folder,owner,body,options) {
  if (options.background===false) return;
  const key=[folder,owner.installationId,body.projectId].join('\0');
  if (timers.has(key)) return;
  const timer=setTimeout(()=>{
    timers.delete(key);
    const {signal,...next}=options;
    deployRequest(folder,owner,{action:'status',projectId:body.projectId},next).catch(()=>{});
  },15000);
  timer.unref(); timers.set(key,timer);
}

async function connect(state,body,save,others,options) {
  if (!vercelId.test(body.vercelProjectId) || (body.teamId && !teamId.test(body.teamId)) ||
      typeof body.token!=='string' || !/^[A-Za-z0-9_.=-]{8,512}$/.test(body.token)) {
    throw issue(400,'vercel_connection','Vercel 프로젝트 ID, 팀 ID, 액세스 토큰을 확인해 주세요.');
  }
  if (state && state.vercelProjectId!==body.vercelProjectId) throw issue(409,'vercel_rebind','기존 배포 연결을 해제한 뒤 새 프로젝트를 연결해 주세요.');
  if ((await others()).some(other=>other?.vercelProjectId===body.vercelProjectId)) throw issue(409,'vercel_in_use','다른 앱이 이 Vercel 프로젝트를 쓰고 있습니다. 이 앱 전용 프로젝트를 선택해 주세요.');
  const newState={autoEnabled:false,...state,token:body.token,vercelProjectId:body.vercelProjectId,teamId:body.teamId||state?.teamId||''};
  const project=await client(newState,options)('/v9/projects/'+newState.vercelProjectId);
  if (project.id!==newState.vercelProjectId || typeof project.name!=='string' || !/^[a-z0-9._-]{1,100}$/.test(project.name) ||
      (newState.teamId && project.accountId!==newState.teamId)) throw issue(403,'vercel_project','Vercel 프로젝트 ID와 소유 팀이 일치하는지 확인해 주세요.');
  if (teamId.test(project.accountId)) newState.teamId=project.accountId;
  newState.projectName=project.name;
  newState.domain=await checkDomains(newState,client(newState,options),options.origin);
  if (options.origin) newState.studioHost=new URL(options.origin).hostname;
  await save(newState);
  return view(newState);
}

export async function deployRequest(folder,owner,body,options={}) {
  if (!body || !['connect','status','disconnect','publish','auto'].includes(body.action)) throw issue(400,'deploy_action','배포 작업을 다시 선택해 주세요.');
  return withDeployState(folder,owner,'vercel',body.projectId,async(state,save,others)=>{
    if (body.action==='connect') return connect(state,body,save,others,options);
    if (body.action==='disconnect') { await save(null); return view(null); }
    if (!state) {
      if (body.action==='publish') throw issue(409,'deploy_unconnected','먼저 이 앱의 Vercel 프로젝트를 연결해 주세요.');
      return view(null);
    }
    if (body.action==='auto' && !state.autoEnabled) return view(state);
    if (body.action==='publish' || body.action==='auto') {
      validateSource(body,state);
      const latest=state.queue ?? state.run;
      if (latest && (latest.revision>body.revision || (latest.revision===body.revision && latest.sourceHash!==body.sourceHash))) {
        throw issue(409,'deploy_stale','더 최근에 저장한 검수본이 있습니다. 최신 프로젝트를 다시 열어 주세요.');
      }
      state.autoEnabled=true;
      if (latest?.sourceHash===body.sourceHash && !(latest.status==='failed' && body.action==='publish')) {
        latest.revision=body.revision;
        if (latest.status==='ready') state.lastPublished.revision=body.revision;
      } else {
        const intent={status:'pending',sourceHash:body.sourceHash,revision:body.revision,receipt:randomUUID(),html:body.html};
        if (state.run?.status==='pending') state.queue=intent;
        else state.run=intent;
      }
      await save(state);
    }
    if (state.run?.status==='pending') { await advance(state,save,options); await save(state); }
    if (state.run?.status!=='pending' && state.queue) {
      state.run=state.queue; delete state.queue;
      await save(state);
      await advance(state,save,options); await save(state);
    }
    if (state.run?.status==='pending') schedule(folder,owner,body,options);
    return view(state);
  });
}
