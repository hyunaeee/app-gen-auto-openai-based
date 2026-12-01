import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {deployRequest} from '../bridge/deploy.mjs';
import {withDeployState} from '../bridge/deploy-store.mjs';

const target='prj_Sample',account='team_Sample',token='test-token.Vercel',domain='naoner-sample.vercel.app';
const hash=(value,alg='sha256')=>createHash(alg).update(value).digest('hex');
const source=(revision,text)=>{const html='<!doctype html><html><head></head><body>'+text+'</body></html>';return {revision,html,sourceHash:hash(html)};};
const json=(value,status=200)=>Response.json(value,{status});

// A hermetic Vercel contract fixture. No process credentials, DNS, or real provider.
async function fixture(t) {
  const folder=await mkdtemp(join(tmpdir(),'naoner-deploy-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const owner={installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
  const projectId=randomUUID(),uploads=new Map(),deployments=[];
  const service={ready:true,publicStatus:200,missingAlias:false,domain,requests:[],deployments,alterBytes:false,dropResponse:false,denied:false};
  async function fetch(input,init) {
    const url=new URL(input),path=url.pathname;
    service.requests.push([url.hostname,init.method,path]);
    if (url.hostname===domain) {
      assert.equal(init.headers?.Authorization,undefined);
      assert.equal(init.redirect,'manual');
      return new Response(service.alterBytes?'stale':uploads.get(deployments.at(-1)?.sha),{status:service.publicStatus});
    }
    assert.equal(url.origin,'https://api.vercel.com');
    assert.equal(init.redirect,'error');
    if (init.headers.Authorization!=='Bearer '+token || service.denied) return json({error:{message:token}},403);
    assert.equal(url.searchParams.get('teamId'),account);
    if (path==='/v9/projects/'+target) return json({id:target,accountId:account,name:'naoner-sample'});
    if (path.endsWith('/domains')) return json({domains:[{name:service.domain,projectId:target,verified:true}]});
    if (path==='/v2/files') {
      const sha=hash(init.body,'sha1');
      assert.equal(init.headers['x-vercel-digest'],sha);
      uploads.set(sha,init.body); return new Response(null);
    }
    if (path==='/v13/deployments' && init.method==='POST') {
      const body=JSON.parse(init.body),[page,config]=body.files;
      assert.equal(body.target,'production'); assert.equal(body.project,target);
      assert.equal(page.file,'public/index.html'); assert.equal(page.size,uploads.get(page.sha).length);
      assert.equal(config.file,'vercel.json');
      assert.equal(JSON.parse(Buffer.from(config.data,config.encoding)).outputDirectory,'public');
      assert.equal(body.meta.naonerHash,hash(uploads.get(page.sha)));
      const id='dpl_Test'+(deployments.length+1);
      deployments.push({id,uid:id,sha:page.sha,meta:body.meta,projectId:target,target:'production'});
      if (service.dropResponse) {service.dropResponse=false;throw Error('connection lost');}
      return json({id});
    }
    if (path.startsWith('/v13/deployments/')) {
      const info=deployments.find(item=>path.endsWith('/'+item.id));
      return info?json({...info,readyState:service.failed?'ERROR':service.ready?'READY':'BUILDING'}):json({},404);
    }
    if (path==='/v6/deployments') {
      assert.equal(url.searchParams.get('projectId'),target);
      return json({deployments:deployments.filter(item=>item.meta.naonerReceipt===url.searchParams.get('meta-naonerReceipt'))});
    }
    if (path==='/v4/aliases/'+domain) return service.missingAlias?json({},404):json({projectId:target,deploymentId:deployments.at(-1).id});
    throw Error('unexpected path '+path);
  }
  const options={fetch,background:false,origin:'https://studio.example.com'};
  const call=(action,body={})=>deployRequest(folder,owner,{action,projectId,...body},options);
  const connect=(body={})=>call('connect',{token,vercelProjectId:target,teamId:account,...body});
  const file=join(folder,'.private','deploy',owner.installationId,'vercel',projectId+'.bin');
  return {call,connect,service,folder,owner,file,projectId,options};
}

test('connection, explicit first publish and automatic revision reach the same verified anonymous production URL',async t=>{
  const {call,connect,service,file}=await fixture(t);
  const a=source(1,'최초 공개'),b=source(2,'수정본');
  assert.equal((await call('auto',a)).connected,false); assert.equal(service.requests.length,0);
  const connected=await connect();
  assert.equal(connected.projectName,'naoner-sample'); assert.equal(connected.autoEnabled,false);
  const before=service.requests.length;
  await call('auto',a); assert.equal(service.requests.length,before);
  const first=await call('publish',a),second=await call('auto',b);
  assert.equal(first.deployment.status,'ready'); assert.equal(first.lastPublished.url,'https://'+domain);
  assert.equal(second.lastPublished.url,first.lastPublished.url); assert.equal(second.lastPublished.sourceHash,b.sourceHash);
  assert.notEqual(second.lastPublished.deploymentId,first.lastPublished.deploymentId);
  await call('auto',{...b,revision:3}); await call('publish',{...b,revision:3});
  assert.equal(service.deployments.length,2);
  assert.equal((await call('status')).lastPublished.revision,3);
  assert.equal(JSON.stringify(first).includes(token),false);
  assert.equal((await readFile(file)).includes(Buffer.from(token)),false);
  await call('disconnect'); assert.equal((await call('status')).connected,false);
  assert.equal((await call('auto',source(4,'연결 해제'))).connected,false); assert.equal(service.deployments.length,2);
});

test('rejects bad credentials, workspace targets, overlapping app bindings, stale and mismatched bytes',async t=>{
  const {call,connect,service}=await fixture(t);
  await assert.rejects(connect({token:'invalid-token'}),e=>e.code==='vercel_access' && !e.message.includes(token));
  service.domain='me-owner.vercel.app';
  await assert.rejects(connect(),e=>e.code==='vercel_workspace_target');
  service.domain='studio.example.com';
  await assert.rejects(connect(),e=>e.code==='vercel_workspace_target');
  service.domain=domain; await connect();
  await assert.rejects(connect({projectId:randomUUID()}),e=>e.code==='vercel_in_use');
  await assert.rejects(call('publish',{...source(1,'before'),html:source(1,'after').html}),e=>e.code==='deploy_source');
  await assert.rejects(call('publish',source(1,token)),e=>e.code==='deploy_secret');
  const value=source(3,'actual'); await call('publish',value);
  await assert.rejects(call('auto',source(2,'late')),e=>e.code==='deploy_stale');
  await assert.rejects(call('publish',source(3,'different')),e=>e.code==='deploy_stale');
  assert.equal(service.deployments.length,1);
});

test('keeps only the newest queued revision and resumes an accepted request after a lost provider reply',async t=>{
  const {call,connect,service}=await fixture(t);
  await connect(); service.ready=false; service.dropResponse=true;
  const a=source(1,'one'),b=source(2,'two'),c=source(3,'three');
  const pending=await call('publish',a); assert.equal(pending.deployment.status,'pending');
  const [same,queued]=await Promise.all([call('publish',a),call('auto',b)]);
  assert.equal(same.deployment.deploymentId,'dpl_Test1');
  assert.equal(queued.deployment.sourceHash,b.sourceHash);
  await call('auto',c); assert.equal(service.deployments.length,1);
  service.ready=true;
  const done=await call('status');
  assert.deepEqual(service.deployments.map(x=>x.meta.naonerHash),[a.sourceHash,c.sourceHash]);
  assert.equal(done.lastPublished.sourceHash,c.sourceHash); assert.equal(done.lastPublished.revision,3);
});

test('verified alias and downloaded bytes are both required, and failed updates preserve the last success',async t=>{
  const {call,connect,service}=await fixture(t);
  const a=source(1,'one'),b=source(2,'two');
  await connect(); service.missingAlias=true;
  let row=await call('publish',a); assert.equal(row.deployment.status,'pending'); assert.equal(row.lastPublished,undefined);
  service.missingAlias=false; service.alterBytes=true;
  row=await call('status'); assert.equal(row.deployment.status,'pending');
  service.alterBytes=false;
  await call('status'); service.publicStatus=403;
  row=await call('auto',b); assert.equal(row.deployment.status,'failed'); assert.equal(row.lastPublished.sourceHash,a.sourceHash);
  assert.match(row.deployment.error,/접근 설정/);
  service.publicStatus=200;
  await call('auto',b); assert.equal(service.deployments.length,2);
  row=await call('publish',b); assert.equal(row.deployment.status,'ready'); assert.equal(service.deployments.length,3);
});

test('deployment settings are authenticated, channel and project isolated, and saved atomically',async t=>{
  const {folder,owner,projectId,file,connect}=await fixture(t);
  await connect(); const encrypted=await readFile(file);
  assert.equal(await withDeployState(folder,owner,'play',projectId,async state=>state),null);
  const other=randomUUID(); await withDeployState(folder,owner,'vercel',other,async(_,save)=>save({ok:true}));
  await writeFile(join(folder,'.private','deploy',owner.installationId,'vercel',other+'.bin'),encrypted);
  await assert.rejects(withDeployState(folder,owner,'vercel',other,async state=>state),e=>e.code==='deploy_store_invalid');
  await assert.rejects(withDeployState(folder,owner,'vercel','../x',async()=>{}),e=>e.code==='invalid_deploy_project');
});
