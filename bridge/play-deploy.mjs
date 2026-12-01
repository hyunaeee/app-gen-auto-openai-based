import {createHash, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {StudioError} from './codex.mjs';
import {withDeployState} from './deploy-store.mjs';
import '../dist/artifact-security.js';

const releasePath = '.naoner/release.json';
const workflowPath = '.github/workflows/naoner-google-play.yml';
const bad = (message, status=400) => new StudioError(status, 'play_deploy', message);
const hash = text => createHash('sha256').update(text).digest('hex');
const packagePattern = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const repositoryPattern = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i;
const empty = () => ({provider:'google-play',connected:false});
const sameText = (a,b) => a.replace(/\r\n/g,'\n').trimEnd() === b.replace(/\r\n/g,'\n').trimEnd();
const releaseSteps=[workflowPath,'scripts/submit_play.py','scripts/prepare_release.py'];

async function usesReleaseSteps(gh,ref,paths=releaseSteps) {
  const matches=await Promise.all(paths.map(async path=>{
    const [file,template]=await Promise.all([
      gh('GET','contents/'+path+'?ref='+encodeURIComponent(ref),undefined,{missing:true}),
      readFile(new URL('../launcher/google-play/'+path,import.meta.url),'utf8')
    ]);
    return file?.encoding==='base64'&&sameText(Buffer.from(file.content,'base64').toString('utf8'),template);
  }));
  return matches.every(Boolean);
}

function connection(body) {
  const {repository,branch,packageName,track,token} = body;
  if (!repositoryPattern.test(repository) || /\/\.{1,2}$/.test(repository) || typeof branch!=='string' ||
      !/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(branch) || /\.\.|\/\/|[./]$|\.lock(?:\/|$)|\/\./.test(branch) ||
      typeof packageName!=='string' || packageName.length>180 || !packagePattern.test(packageName) ||
      !['internal','production'].includes(track) || typeof token!=='string' || !/^[\x21-\x7e]{10,1024}$/.test(token)) {
    throw bad('GitHub 저장소와 브랜치, Android 패키지 이름, 트랙, 접근 토큰을 확인하세요.');
  }
  return {repository,branch,packageName,track,token};
}

function api(config,options) {
  const base='https://api.github.com/repos/'+config.repository+'/';
  return async (method,path,body,{missing=false}={}) => {
    const signals=[AbortSignal.timeout(30000)];
    if(options.signal)signals.push(options.signal);
    let response;
    try {
      response=await (options.fetchImpl||fetch)(path?base+path:base.slice(0,-1),{method,redirect:'error',signal:AbortSignal.any(signals),
        headers:{Authorization:'Bearer '+config.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'Naoner-Launcher','Content-Type':'application/json'},
        ...(body?{body:JSON.stringify(body)}:{})});
    } catch { throw bad('GitHub에 연결하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',503); }
    if(missing&&response.status===404)return null;
    if(!response.ok){
      if([401,403,404].includes(response.status))throw bad('GitHub 저장소·브랜치와 토큰 권한을 확인하세요. Contents 읽기·쓰기 및 Actions 읽기 권한이 필요합니다.',409);
      if([409,422].includes(response.status))throw bad('GitHub 브랜치에 새 커밋을 쓰지 못했습니다. 브랜치 보호 규칙과 최근 변경을 확인하고 다시 시도하세요.',409);
      throw bad('GitHub 응답을 확인하지 못했습니다. 잠시 뒤 다시 시도하세요 (HTTP '+response.status+').',502);
    }
    return response.json();
  };
}

function summary(state) {
  if(!state)return empty();
  const {repository,branch,packageName,track,deployment,lastPublished}=state;
  return {provider:'google-play',connected:true,repository,branch,packageName,track,deployment,lastPublished};
}

async function connect(body,old,save,others,options) {
  const config=connection(body);
  if(old && (old.repository.toLowerCase()!==config.repository.toLowerCase() || old.branch!==config.branch ||
    old.packageName!==config.packageName || old.track!==config.track))throw bad('현재 연결을 먼저 해제한 뒤 새 대상을 선택하세요.',409);
  if((await others()).some(s=>s.packageName===config.packageName || s.repository.toLowerCase()===config.repository.toLowerCase()&&s.branch===config.branch))
    throw bad('다른 나오너 프로젝트가 이미 이 앱 패키지나 저장소 브랜치를 사용하고 있습니다.',409);
  const gh=api(config,options);
  const repo=await gh('GET','');
  if(!Number.isSafeInteger(repo.id)||repo.full_name?.toLowerCase()!==config.repository.toLowerCase()||
     repo.archived||repo.disabled||repo.permissions?.push===false||old?.repoId&&old.repoId!==repo.id)
    throw bad('쓰기 권한이 있는 전용 GitHub 저장소를 연결하세요.',409);
  if(repo.default_branch!==config.branch)throw bad('전용 GitHub 저장소의 기본 브랜치를 지정하세요.',409);
  if(!await usesReleaseSteps(gh,config.branch))
    throw bad('Google Play 연결 ZIP을 받아 기본 브랜치에 올리세요. 배포 워크플로와 제출 스크립트를 확인하지 못했습니다.',409);
  const state={...old,...config,repository:repo.full_name,repoId:repo.id};
  await save(state);
  return summary(state);
}

async function readRelease(gh,branch) {
  const file=await gh('GET','contents/'+releasePath+'?ref='+encodeURIComponent(branch),undefined,{missing:true});
  if(!file)return null;
  if(!/^[a-f0-9]{40}$/.test(file.sha))throw bad('저장소의 배포 파일을 확인할 수 없습니다.',409);
  const data=file.encoding==='base64'?file:await gh('GET','git/blobs/'+file.sha);
  try {
    return {blob:file.sha,manifest:JSON.parse(Buffer.from(data.content,'base64').toString('utf8'))};
  }catch{throw bad('선택한 브랜치에 다른 배포 파일이 있습니다. 이 앱 전용 브랜치를 선택하세요.',409);}
}

async function refresh(state,save,options) {
  const d=state.deployment;
  if(d?.status!=='pending'||!d.commit)return;
  const gh=api(state,options), params=new URLSearchParams({head_sha:d.commit,event:'push',per_page:'10'});
  const reply=await gh('GET','actions/workflows/naoner-google-play.yml/runs?'+params);
  const run=reply.workflow_runs?.find(r=>r.head_sha===d.commit&&r.head_branch===state.branch&&r.event==='push'&&
    Number.isSafeInteger(r.id)&&(!r.repository||r.repository.id===state.repoId));
  if(!run){
    if(Date.now()-d.startedAt<5*60*1000)return;
    d.status='failed';d.error='GitHub Actions 실행을 찾지 못했습니다. 워크플로를 켠 뒤 다시 배포하세요.';
  }else{
    d.runUrl='https://github.com/'+state.repository+'/actions/runs/'+run.id;
    if(run.status==='completed'){
      if(run.conclusion==='success'&&await usesReleaseSteps(gh,d.commit)){
        d.status='ready';
        d.url=state.track==='production'?'https://play.google.com/store/apps/details?id='+state.packageName:'https://play.google.com/apps/testing/'+state.packageName;
        state.lastPublished={sourceHash:d.sourceHash,url:d.url,revision:d.revision,runUrl:d.runUrl};
      }else{
        d.status='failed';d.error='Google Play 제출이 끝나지 않았습니다. GitHub 실행 기록에서 서명과 제출 단계를 확인하세요.';
      }
    }
  }
  await save(state);
}

async function publish(state,body,owner,save,options) {
  const {revision,html,sourceHash}=body;
  if(!Number.isSafeInteger(revision)||revision<1||typeof html!=='string'||Buffer.byteLength(html)>8*1024*1024||
    !/^\s*<!doctype\s+html\b/i.test(html)||sourceHash!==hash(html)||
    html.includes(state.token)||globalThis.OfficeArtifactSecurity.redact(html)!==html)
    throw bad('검수한 최종 HTML과 저장된 버전을 확인하세요.');
  if(body.action==='auto'&&!state.started)return summary(state);
  const prior=state.deployment;
  if(prior&&revision<prior.revision)return summary(state);
  if(prior&&revision===prior.revision&&prior.sourceHash!==sourceHash)throw bad('같은 버전에 다른 소스가 있습니다. 프로젝트를 다시 여세요.',409);
  if(prior?.sourceHash===sourceHash&&(prior.status!=='failed'||body.action==='auto')){
    if(revision>prior.revision){
      prior.revision=revision;
      if(prior.status==='ready'&&state.lastPublished)state.lastPublished.revision=revision;
      await save(state);
    }
    await refresh(state,save,options);
    return summary(state);
  }
  const gh=api(state,options);
  const projectKey=hash(owner.installationId+'|'+body.projectId);
  const retryKey=prior?.sourceHash===sourceHash&&prior.status==='failed'&&!prior.commit ? prior.requestId : randomUUID();
  const deployment={sourceHash,revision,requestId:retryKey,startedAt:Date.now(),status:'pending'};
  state.started=true;
  try{
    const identity=await gh('GET','');
    if(identity.id!==state.repoId||identity.default_branch!==state.branch)throw bad('GitHub 저장소 또는 기본 브랜치가 바뀌었습니다. 연결 대상을 확인하세요.',409);
    if(!await usesReleaseSteps(gh,state.branch))throw bad('배포 워크플로나 제출 스크립트가 바뀌었습니다. 연결 ZIP의 파일을 확인하세요.',409);
    const current=await readRelease(gh,state.branch),remote=current?.manifest;
    if(current && (remote?.projectKey!==projectKey||remote.packageName!==state.packageName))
      throw bad('이 브랜치는 이미 다른 앱의 배포에 쓰입니다.',409);
    if(current && (remote.revision>revision || remote.revision===revision&&remote.sourceHash!==sourceHash))
      throw bad('저장소에 더 새 버전이 있습니다. 작업실을 새로고침하세요.',409);
    if(current && remote.revision===revision && remote.sourceHash===sourceHash && remote.track===state.track && (!prior?.commit||remote.requestId===retryKey)){
      const commits=await gh('GET','commits?'+new URLSearchParams({sha:state.branch,path:releasePath,per_page:'1'}));
      deployment.commit=commits[0]?.sha;
      if(!/^[0-9a-f]{40}$/.test(deployment.commit)||(await readRelease(gh,deployment.commit))?.blob!==current.blob)
        throw bad('배포 파일이 갱신됐습니다. 최신 프로젝트에서 다시 시도하세요.',409);
    }else{
      const appName=String(body.appName||state.packageName).replace(/[\u0000-\u001f]/g,' ').slice(0,80);
      const manifest={format:1,projectKey,revision,requestId:retryKey,packageName:state.packageName,track:state.track,appName,sourceHash,html};
      const pushed=await gh('PUT','contents/'+releasePath,{branch:state.branch,message:'Publish reviewed app version '+revision,
        content:Buffer.from(JSON.stringify(manifest)).toString('base64'),...(current?{sha:current.blob}:{})});
      deployment.commit=pushed.commit?.sha;
    }
    if(!/^[0-9a-f]{40}$/.test(deployment.commit))throw bad('GitHub 커밋을 확인하지 못했습니다. 다시 시도하세요.',502);
  }catch(error){
    state.deployment={...deployment,status:'failed',error:error instanceof StudioError?error.message:'GitHub에 앱을 저장하지 못했습니다.'};
    await save(state);
    return summary(state);
  }
  state.deployment=deployment;
  await save(state);
  return summary(state);
}

export async function playDeployRequest(folder,owner,body,options={}) {
  return withDeployState(folder,owner,'play',body.projectId,async(state,save,others)=>{
    if(body.action==='connect')return connect(body,state,save,others,options);
    if(body.action==='disconnect'){await save(null);return empty();}
    if(!state){
      if(['auto','status'].includes(body.action))return empty();
      throw bad('먼저 Google Play 저장소를 연결하세요.',409);
    }
    if(body.action==='status'){await refresh(state,save,options);return summary(state);}
    if(['auto','publish'].includes(body.action))return publish(state,body,owner,save,options);
    throw bad('지원하지 않는 배포 요청입니다.');
  });
}
