import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {playDeployRequest} from '../bridge/play-deploy.mjs';

const id='p-play-test',repo='example/music',config={repository:repo,branch:'main',track:'internal',packageName:'example.music',token:'test-credential-for-a-single-repository'};
const owner={installationId:'a'.repeat(43),vaultKey:Buffer.alloc(32,7).toString('base64url')};
const workflow=await readFile(new URL('../launcher/google-play/.github/workflows/naoner-google-play.yml',import.meta.url),'utf8');
const make=(revision,title)=>{const html='<!doctype html><html><head></head><body>'+title+'</body></html>';return {revision,html,appName:'합주',sourceHash:createHash('sha256').update(html).digest('hex')};};
async function fixture(t){
  const folder=await mkdtemp(join(tmpdir(),'naoner-play-'));t.after(()=>rm(folder,{recursive:true,force:true}));
  const state={count:0,requests:[],runs:new Map(),workflow,repoId:21};
  const sha=n=>String(n).padStart(40,'a');
  const fetchImpl=async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer '+config.token);
    const u=new URL(url),path=u.pathname.replace('/repos/'+repo,'');assert.equal(u.origin,'https://api.github.com');
    state.requests.push(path);
    const response=(v,status=200)=>Response.json(v,{status});
    if(!path)return response({id:state.repoId,full_name:repo,permissions:{push:true},default_branch:'main'});
    if(path==='/contents/.github/workflows/naoner-google-play.yml')return response({content:Buffer.from(state.workflow).toString('base64'),encoding:'base64'});
    if(['/contents/scripts/submit_play.py','/contents/scripts/prepare_release.py'].includes(path)){
      const data=await readFile(new URL('../launcher/google-play/'+path.slice(10),import.meta.url));
      return response({encoding:'base64',content:data.toString('base64')});
    }
    if(path==='/contents/.naoner/release.json'){
      if(options.method==='GET')return state.document?response({sha:state.blob,content:state.document,encoding:'base64'}):response({},404);
      const next=JSON.parse(options.body);assert.equal(next.branch,'main');assert.equal(next.sha,state.blob);
      state.document=next.content;state.manifest=JSON.parse(Buffer.from(next.content,'base64'));state.count++;
      state.blob=sha(1000+state.count);state.commit=sha(state.count);
      if(state.loseOnce){state.loseOnce=false;throw Error('connection dropped after commit');}
      return response({commit:{sha:state.commit}},201);
    }
    if(path==='/commits')return response([{sha:state.commit}]);
    if(path.endsWith('/runs')){
      const commit=u.searchParams.get('head_sha');
      const run=state.runs.get(commit);
      return response({workflow_runs:run?[{id:91,repository:{id:21},head_branch:'main',head_sha:commit,event:'push',...run}]:[]});
    }
    throw Error(path);
  };
  return {state,call:(action,payload={})=>playDeployRequest(folder,owner,{projectId:id,...payload,action},{fetchImpl})};
}

test('Play publishes only the reviewed HTML, follows the exact CI commit and preserves the last accepted release on failure',async t=>{
  const {state,call}=await fixture(t),first=make(1,'one'),next=make(2,'two');
  assert.equal((await call('auto',first)).connected,false);
  assert.deepEqual(state.requests,[]);
  const connected=await call('connect',config);assert.ok(connected.connected);assert.ok(!JSON.stringify(connected).includes(config.token));
  await call('auto',first);assert.equal(state.count,0);
  await assert.rejects(call('publish',{...first,html:first.html+'x'}));
  let result=await call('publish',first);assert.equal(result.deployment.status,'pending');
  assert.equal(state.manifest.html,first.html);assert.equal(state.manifest.track,'internal');
  const original=state.commit;
  await call('auto',first);assert.equal(state.count,1);
  state.runs.set(original,{status:'completed',conclusion:'success',head_sha:'wrong'});
  assert.equal((await call('status')).deployment.status,'pending');
  state.runs.set(original,{status:'completed',conclusion:'success'});
  result=await call('status');assert.equal(result.lastPublished.url,'https://play.google.com/apps/testing/example.music');
  await call('auto',next);const changed=state.commit;assert.notEqual(changed,original);
  state.runs.set(changed,{status:'completed',conclusion:'failure'});
  result=await call('status');assert.equal(result.deployment.status,'failed');assert.equal(result.lastPublished.sourceHash,first.sourceHash);
  await call('auto',first);await call('auto',next);assert.equal(state.count,2);
  await call('publish',next);assert.equal(state.count,3);
  await call('disconnect');const before=state.requests.length;
  assert.equal((await call('auto',make(4,'four'))).connected,false);assert.equal(state.requests.length,before);
});

test('a lost response recovers the same commit and a fresh track requires a matching workflow execution',async t=>{
  const {state,call}=await fixture(t),version=make(8,'first');
  await call('connect',config);state.loseOnce=true;
  assert.equal((await call('publish',version)).deployment.status,'failed');
  const recovered=await call('publish',version);assert.equal(recovered.deployment.commit,state.commit);assert.equal(state.count,1);
  await call('disconnect');await call('connect',{...config,track:'production'});
  await call('publish',version);assert.equal(state.count,2);assert.equal(state.manifest.track,'production');
  state.runs.set(state.commit,{status:'completed',conclusion:'success'});
  assert.equal((await call('status')).lastPublished.url,'https://play.google.com/store/apps/details?id=example.music');
});

test('Play validates the dedicated template, repository and app identity before replacing anything',async t=>{
  const {state,call}=await fixture(t);
  state.workflow='name: Other';await assert.rejects(call('connect',config),/워크플로/);
  state.workflow=workflow;await call('connect',config);
  await assert.rejects(call('connect',{...config,projectId:'p-new-play',branch:'experiment',packageName:'example.second'}),/기본 브랜치/);
  await assert.rejects(call('connect',{...config,branch:'invalid/../branch'}));
  await assert.rejects(call('connect',{...config,projectId:'p-other-play'}),/다른 나오너/);
  state.repoId=99;assert.equal((await call('publish',make(3,'three'))).deployment.status,'failed');assert.equal(state.count,0);
});
