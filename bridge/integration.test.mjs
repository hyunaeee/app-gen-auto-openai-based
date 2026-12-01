import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, verify } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter, once } from 'node:events';
import { get } from 'node:http';
import { createBridge } from './run.mjs';
import { enroll } from './owner.mjs';
import { validateAccount, generate, stageModels } from './codex.mjs';
import { containsQuote, lookup } from './research.mjs';

test('owner enrollment, gate, signed challenge, origin-bound credentials and private vault', async(t)=>{
  const folder=await mkdtemp(join(tmpdir(),'little-office-test-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const alice={type:'chatgpt',email:'owner@example.invalid',planType:'plus',workspaceName:'Local'};
  const bob={...alice,email:'other@example.invalid'};
  let current=alice, requests=0,images=0;
  const options={folder,read:async()=>validateAccount(current),login:async()=>({loginUrl:'https://auth.openai.com/'}),runJob:async(kind,payload,{ownerCheck})=>{ownerCheck(validateAccount(current));requests++;return {available:true,kind};}};
  options.hasImageKey=()=>true;
  let imageLogins=0,finishImageLogin;
  const authorizeUrl='https://higgsfield.ai/oauth/authorize?code_challenge=public-test';
  options.hasPersonalHiggsfield=async()=>false;
  options.signInHiggsfield=async(_folder,show)=>{
    imageLogins++;show(authorizeUrl);
    await new Promise(resolve=>{finishImageLogin=resolve;});
  };
  options.renderImage=async()=>{images++;return {model:'gpt-image-2'};};
  // Reserve an ephemeral server port without exposing anything on the LAN.
  const {createServer}=await import('node:net');const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');options.port=probe.address().port;await new Promise(done=>probe.close(done));
  const server=createBridge(options);server.listen(options.port,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
  const endpoint='http://127.0.0.1:'+options.port;
  const origin='http://127.0.0.1:4318',hosted='https://private-test.vercel.app';
  const nonce=randomBytes(32).toString('base64url');
  const post=(path,body,headers={})=>fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(body)});
  assert.deepEqual(await (await fetch(endpoint+'/health')).json(),{ok:true,vault:1});
  assert.equal((await post('/connect',{nonce})).status,503);
  await enroll(folder,alice);await writeFile(join(folder,'.private','origin.txt'),hosted);
  await assert.rejects(enroll(folder,bob),{code:'owner_mismatch'});
  const bad=await post('/connect',{nonce},{Origin:'https://elsewhere.invalid'});assert.equal(bad.status,403);assert.equal(bad.headers.get('Access-Control-Allow-Origin'),null);
  const wrongHost=await new Promise((done,reject)=>get(endpoint+'/health',{headers:{Host:'external.invalid'}},r=>{r.resume();done(r.statusCode);}).on('error',reject));
  assert.equal(wrongHost,403);
  assert.equal((await post('/connect',{nonce:'short'})).status,400);
  assert.equal((await post('/api/build',{})).status,401);
  current=bob;const mismatched=await post('/connect',{nonce});assert.equal(mismatched.status,403);
  assert.equal((await mismatched.json()).profile,undefined);
  current={...alice,planType:'free'};assert.equal((await post('/connect',{nonce})).status,403);
  current=null;const signedOut=await post('/connect',{nonce});assert.equal(signedOut.status,401);assert.match((await signedOut.json()).loginUrl,/^https:\/\/auth\.openai\.com/);
  current=alice;const auth=await (await post('/connect',{nonce,profile:{email:bob.email}})).json();const [claims,signature]=auth.assertion.split('.');
  assert.deepEqual(auth.profile,{email:alice.email,nickname:''});
  assert.equal(auth.modelPolicyVersion,1);
  assert.equal(auth.agentWorkflowVersion,1);
  assert.equal(auth.specialistWorkflowVersion,1);
  assert.equal(auth.designReferenceVersion,1);
  assert.equal(auth.screenComponentVersion,1);
  assert.equal(auth.stageSkillsVersion,1);
  assert.equal(auth.uiMockReferenceVersion,1);
  assert.equal(auth.personalImageLoginVersion,1);
  assert.equal(auth.personalOAuthLinkVersion,2);
  assert.equal(auth.visualAssetsVersion,1);
  assert.equal((await post('/api/personal-image-login',{action:'start'})).status,401);
  assert.equal((await post('/api/specialist',{})).status,401);
  assert.equal(auth.imageGenerationAvailable,true);
  assert.equal((await post('/api/design-image',{})).status,401);
  assert.equal((await post('/api/supervise',{})).status,401);
  assert.equal(verify(null,Buffer.from(claims),await readFile(join(folder,'config','owner-public.pem')),Buffer.from(signature,'base64url')),true);
  const p=JSON.parse(Buffer.from(claims,'base64url'));assert.equal(p.nonce,nonce);assert.equal(p.aud,origin);assert.equal(p.purpose,'little-office-session');assert.equal(p.exp-p.iat,7200);
  assert.equal(Object.hasOwn(p,'profile'),false);assert.equal(Object.hasOwn(p,'email'),false);
  assert.match(auth.installationId,/^[A-Za-z0-9_-]{43}$/);assert.equal(p.sub,auth.installationId);
  assert.equal(auth.publicKey,await readFile(join(folder,'config','owner-public.pem'),'utf8'));
  assert.equal(Buffer.from(auth.vaultKey,'base64url').length,32);await enroll(folder,alice);
  const other=await (await post('/connect',{nonce:randomBytes(32).toString('base64url')})).json();assert.equal(other.vaultKey,auth.vaultKey);assert.notEqual(other.token,auth.token);
  const authorization={Authorization:'Bearer '+auth.token};assert.equal((await post('/api/plan',{}, {...authorization,Origin:hosted})).status,401);
  const developmentProject='00000000-0000-4000-8000-000000000012';
  const developmentInput={projectId:developmentProject,action:'status'};
  assert.equal(auth.developmentVersion,1);
  assert.equal((await post('/api/development',developmentInput)).status,401);
  assert.equal((await post('/api/development',developmentInput,{...authorization,Origin:hosted})).status,401);
  current=bob;assert.equal((await post('/api/development',developmentInput,authorization)).status,403);
  current=alice;assert.deepEqual(await (await post('/api/development',developmentInput,authorization)).json(),{development:null});
  const imageLogin=(action,headers=authorization)=>post('/api/personal-image-login',{action},headers);
  assert.equal((await imageLogin('start',{...authorization,Origin:hosted})).status,401);
  assert.equal((await imageLogin('invalid')).status,400);
  assert.equal((await imageLogin('status')).status,409);
  assert.equal((await (await imageLogin('start')).json()).state,'pending');
  assert.deepEqual(await (await imageLogin('start')).json(),{state:'pending',authorizeUrl});
  assert.deepEqual(await (await imageLogin('status')).json(),{state:'pending',authorizeUrl});
  assert.equal(imageLogins,1);
  current=bob;
  assert.equal((await imageLogin('status')).status,403);
  current=alice;finishImageLogin();
  assert.deepEqual(await (await imageLogin('status')).json(),{state:'connected'});
  assert.equal((await post('/api/design-image',{}, {...authorization,Origin:hosted})).status,401);
  assert.equal((await post('/api/profile/name',{nickname:'동네책방'})).status,401);
  assert.equal((await post('/api/profile/name',{nickname:'동네책방'}, {...authorization,Origin:hosted})).status,401);
  const renamed=await post('/api/profile/name',{nickname:'  동네책방  ',email:bob.email},authorization);
  assert.deepEqual((await renamed.json()).profile,{email:alice.email,nickname:'동네책방'});
  for(const nickname of ['x'.repeat(41),'공개\n이름',null])assert.equal((await post('/api/profile/name',{nickname},authorization)).status,400);
  assert.equal((await (await post('/connect',{nonce})).json()).profile.nickname,'동네책방');
  current=bob;
  assert.equal((await post('/api/design-image',{},authorization)).status,403);assert.equal(images,0);
  assert.equal((await post('/api/profile/name',{nickname:'다른 계정'},authorization)).status,403);
  current=alice;
  assert.equal((await (await post('/connect',{nonce})).json()).profile.nickname,'동네책방');
  assert.deepEqual((await (await post('/api/profile/name',{nickname:''},authorization)).json()).profile,{email:alice.email,nickname:''});
  assert.equal((await (await post('/connect',{nonce})).json()).profile.nickname,'');
  assert.equal((await post('/api/vault/list',{})).status,401);
  assert.equal((await post('/api/vault/list',{}, {...authorization,Origin:hosted})).status,401);
  assert.deepEqual(await (await post('/api/vault/list',{},authorization)).json(),{records:[]});
  assert.equal((await post('/api/vault/get',{id:'../owner.json'},authorization)).status,400);
  assert.equal((await post('/api/plan',{},authorization)).status,200);assert.equal(requests,1);
  const operationId='00000000-0000-4000-8000-000000000001';
  const starts=await Promise.all([post('/api/review',{operationId},authorization),post('/api/review',{operationId},authorization)]);
  assert.ok(starts.every(response=>[200,202].includes(response.status)));assert.equal(requests,2);
  assert.equal((await (await post('/api/job-status',{operationId},authorization)).json()).kind,'review');
  assert.equal((await post('/api/build',{operationId},authorization)).status,409);
  assert.equal((await post('/api/plan',{large:'x'.repeat(751000)},authorization)).status,413);
  current=bob;assert.equal((await post('/api/review',{},authorization)).status,403);assert.equal(requests,2);
  assert.equal((await post('/api/job-status',{operationId},authorization)).status,403);
  assert.equal((await post('/api/vault/list',{},authorization)).status,403);
  current=alice;
  const handoff='00000000-0000-4000-8000-000000000002';
  await post('/api/supervise',{operationId:handoff},authorization);
  assert.equal((await (await post('/api/job-status',{operationId:handoff},authorization)).json()).kind,'supervise');
  const imageId='00000000-0000-4000-8000-000000000003';
  await Promise.all([post('/api/design-image',{operationId:imageId},authorization),post('/api/design-image',{operationId:imageId},authorization)]);
  let answer=await (await post('/api/job-status',{operationId:imageId},authorization)).json();
  for(let n=0;answer.pending&&n<10;n++)answer=await (await post('/api/job-status',{operationId:imageId},authorization)).json();
  assert.equal(answer.model,'gpt-image-2');assert.equal(images,1);
  current=bob;assert.equal((await post('/api/job-status',{operationId:imageId},authorization)).status,403);
});

test('stage model policy binds both requests to Standard and accounts for the entire single-turn thread',async()=>{
  assert.deepEqual(stageModels.plan,{model:'gpt-6.2-astra',effort:'high'});
  assert.deepEqual(stageModels.build,{model:'gpt-6.2-sol',effort:'medium'});
  assert.equal(stageModels.build,stageModels.review);
  const totals={inputTokens:270,cachedInputTokens:90,outputTokens:34,totalTokens:304};
  async function run(kind,{threadTier='default',reroute=false,report=true,imageInput}={}){
    const rpc=new EventEmitter(),calls=[];
    const {model,effort}=stageModels[kind];
    rpc.request=async(method,params)=>{
      calls.push(method);
      switch(method){
        case 'account/read':return {account:{type:'chatgpt',email:'demo@example.invalid',planType:'plus'}};
        case 'config/read':return {config:{}};
        case 'thread/start':
          assert.deepEqual([params.model,params.serviceTier,params.config.model_reasoning_effort],[model,'default',effort]);
          return {thread:{id:'thread'},model,modelProvider:'openai',serviceTier:threadTier,reasoningEffort:effort};
        case 'turn/start':{
          assert.deepEqual(params.input,[{type:'text',text:'{}'},...(imageInput?[{type:'image',url:imageInput}]:[])]);
          assert.deepEqual([params.model,params.effort,params.serviceTier,params.serviceTierForTurn],[model,effort,'default','default']);
          const notice=(name,value)=>rpc.emit('notice',{method:name,params:{threadId:'thread',turnId:'turn-1',...value}});
          if(reroute)notice('model/rerouted',{toModel:'unexpected'});
          if(report)notice('thread/tokenUsage/updated',{tokenUsage:{total:totals,last:{inputTokens:4}}});
          notice('item/completed',{item:{type:'agentMessage',text:'{}'}});
          notice('turn/completed',{turn:{id:'turn-1',status:'completed',durationMs:321}});
          return {turn:{id:'turn-1'}};
        }
        default:throw Error('Unexpected request '+method);
      }
    };
    const generation=generate({route:stageModels[kind],instructions:'test',input:{},imageInput,schema:{},ownerCheck:()=>{}},
      async()=>({cwd:tmpdir(),rpc,close:async()=>{}}));
    if(threadTier!=='default'||reroute){
      await assert.rejects(generation,{code:'model_unavailable'});
      if(threadTier!=='default')assert.ok(!calls.includes('turn/start'));
      return;
    }
    const missing=Object.fromEntries(Object.keys(totals).map(key=>[key,null]));
    assert.deepEqual((await generation).usage,{id:'turn-1',model,effort,elapsedMs:321,...(report?totals:missing)});
  }
  await run('plan');
  await run('supervise');
  await run('build',{report:false});
  await run('build',{imageInput:'data:image/png;base64,cGl4ZWw='});
  await run('review',{reroute:true});
  await run('plan',{threadTier:'priority'});
});

test('release evidence requires fresh substantive content from the official catalog', async(t)=>{
  const excerpt='Before sending a project to production, verify the preview deployment and its environment settings.';
  const other='The production deployment receives the URL configured for this project. Check access permissions when you enable deployment protection.';
  const seen=[];
  const stub=t.mock.method(globalThis,'fetch',async(url,init)=>{seen.push(String(url));assert.equal(init.redirect,'manual');return new Response('<html><title>Guide</title><main><p>'+excerpt+'</p><p>'+other+'</p></main></html>',{headers:{'content-type':'text/html'}});});
  const docs=await lookup('web','개인 로그인 프로젝트');
  assert.equal(docs.length,2);assert.ok(seen.every(url=>new URL(url).hostname==='vercel.com'&&!url.includes('로그인')));
  assert.ok(containsQuote(docs[0],'verify the preview deployment and its environment settings'));
  assert.equal(containsQuote(docs[0],'this source did not say these words'),false);
  stub.mock.mockImplementation(async()=>new Response(null,{status:302,headers:{location:'https://unexpected.invalid/moved'}}));
  assert.deepEqual(await lookup('web',''),[]);
  stub.mock.mockImplementation(async()=>new Response('<html><title>Verify you are human</title><p>'+excerpt+'</p></html>',{headers:{'content-type':'text/html'}}));
  assert.deepEqual(await lookup('web',''),[]);
});
