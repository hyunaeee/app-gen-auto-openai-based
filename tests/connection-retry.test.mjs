import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script=await readFile(new URL('../dist/connection.js',import.meta.url),'utf8');

test('personal image sign-in polls one authorization then refreshes provider availability',async()=>{
  const actions=[],events=[];
  let connected=false;
  const url='https://higgsfield.ai/oauth/authorize?code_challenge=fixture';
  const fetch=async(target,options={})=>{
    if(target==='/api/session')return Response.json(options.method==='POST'?{subject:'owner'}:{nonce:'nonce'});
    if(new URL(target).pathname==='/connect')return Response.json({token:'t',assertion:'s',personalImageLoginVersion:1,personalOAuthLinkVersion:2,uiMockProviderVersion:1,higgsfieldImageAvailable:connected});
    assert.equal(new URL(target).pathname,'/api/personal-image-login');
    const {action}=JSON.parse(options.body);actions.push(action);
    if(action==='start')return Response.json({state:'pending',authorizeUrl:url});
    connected=true;return Response.json({state:'connected'});
  };
  const window={dispatchEvent:e=>events.push(e.type)};
  vm.runInNewContext(script,{window,fetch,URL,Event,AbortSignal,setTimeout:fn=>queueMicrotask(fn)});
  const connection=window.OfficeConnection,links=[];
  await connection.ensure();assert.equal(connection.workspace.higgsfieldImageAvailable,false);
  await connection.connectPersonalImage(value=>links.push(value));
  assert.deepEqual(actions,['start','status']);assert.deepEqual(links,[url]);
  assert.ok(events.includes('mo-image-account-connected'));assert.equal(connection.workspace.higgsfieldImageAvailable,true);
});

test('old launchers cannot start a conflicting login and a retry detects the updated launcher',async()=>{
  let version=1,attempts=0;
  const fetch=async(target,options={})=>{
    if(target==='/api/session')return Response.json(options.method==='POST'?{subject:'owner'}:{nonce:'nonce'});
    if(new URL(target).pathname==='/connect')return Response.json({token:'t',assertion:'s',personalImageLoginVersion:1,personalOAuthLinkVersion:version,uiMockProviderVersion:1,higgsfieldImageAvailable:attempts>0});
    assert.equal(new URL(target).pathname,'/api/personal-image-login');
    attempts++;
    return Response.json({state:'connected'});
  };
  const window={dispatchEvent(){}};
  vm.runInNewContext(script,{window,fetch,URL,Event,AbortSignal});
  await assert.rejects(window.OfficeConnection.connectPersonalImage(),{code:'higgsfield_launcher_update'});
  assert.equal(attempts,0);
  version=2;
  await window.OfficeConnection.connectPersonalImage();
  assert.equal(attempts,1);
});

test('launcher capabilities reach the workspace and a specialist attaches to its persisted operation',async()=>{
  const requests=[];let currentVersion=1;
  const fetch=async(url,options={})=>{
    if(url==='/api/session')return Response.json(options.method==='POST'?{subject:'owner'}:{nonce:'nonce'});
    const path=new URL(url).pathname;
    if(path==='/connect')return Response.json({token:'t',assertion:'s',resumableJobs:true,agentWorkflowVersion:1,specialistWorkflowVersion:currentVersion,imageGenerationAvailable:true,figmaDraftVersion:1});
    const body=JSON.parse(options.body);requests.push({path,operationId:body.operationId});
    return Response.json(path==='/api/specialist'?{pending:true}:{worker:'specialist',roleId:'danbi'});
  };
  const window={};vm.runInNewContext(script,{window,fetch,URL,AbortSignal,setTimeout:fn=>queueMicrotask(fn)});
  const connection=window.OfficeConnection;await connection.ensure();
  assert.equal(connection.workspace.specialistWorkflowVersion,1);assert.equal(connection.workspace.imageGenerationAvailable,true);
  assert.equal(connection.workspace.figmaDraftVersion,1,'The Figma board reads capabilities through the public workspace getter');
  const op=webcrypto.randomUUID();
  await connection.api('specialist',{roleId:'danbi'},'local',false,op);
  await connection.api('specialist',{roleId:'danbi'},'local',true,op);
  assert.deepEqual(requests.map(call=>call.path),['/api/specialist','/api/job-status','/api/job-status']);
  assert.ok(requests.every(call=>call.operationId===op));
  currentVersion=0;await connection.ensure(true);assert.equal(connection.workspace.specialistWorkflowVersion,0);
});

test('image resume polls a locally scoped operation and never resubmits an expired job',async()=>{
  const saved=new Map(),requests=[];let interrupt=true,expire=false;
  const fetch=async(url,options={})=>{
    if(url==='/api/session')return Response.json(options.method==='POST'?{subject:'owner'}:{nonce:'nonce'});
    const path=new URL(url).pathname;
    if(path==='/connect')return Response.json({token:'token',assertion:'assertion',resumableJobs:true,imageGenerationAvailable:true});
    const body=JSON.parse(options.body);requests.push({path,body});
    if(path==='/api/design-image')return Response.json({pending:true});
    if(interrupt){interrupt=false;throw new TypeError('failed to fetch');}
    return expire?Response.json({available:false,code:'job_missing'},{status:404}):Response.json({stage:'design'});
  };
  function open(){
    const window={};vm.runInNewContext(script,{window,fetch,URL,AbortSignal,crypto:webcrypto,TextEncoder,setTimeout:fn=>queueMicrotask(fn),localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}});return window.OfficeConnection;
  }
  const body={stage:'design',brief:'fixture'},scope='project-private';
  await assert.rejects(open().api('design-image',body,scope),{code:'launcher_unreachable'});
  assert.ok([...saved.keys()].every(key=>key.includes(scope)));
  assert.equal((await open().api('design-image',body,scope,true)).stage,'design');
  assert.equal(requests.filter(r=>r.path==='/api/design-image').length,1);
  interrupt=true;await assert.rejects(open().api('design-image',body,scope),{code:'launcher_unreachable'});
  expire=true;await assert.rejects(open().api('design-image',body,scope,true),{code:'job_missing'});
  await assert.rejects(open().api('design-image',body,scope,true),{code:'job_missing'});
  assert.equal(requests.filter(r=>r.path==='/api/design-image').length,2);
  assert.ok(requests.every(call=>!JSON.stringify(call.body).includes(scope)));
});

test('the signed-in account label follows the verified installation and clears on failed reauthentication',async()=>{
  let installation='owner',siteSubject='owner',includeProfile=true;
  const calls=[];
  const fetch=async(url,options={})=>{
    if(url==='/api/session'){
      if(!options.method)return Response.json({nonce:'fixture'});
      calls.push(JSON.parse(options.body));
      return Response.json({subject:siteSubject});
    }
    assert.equal(new URL(url).pathname,'/connect');
    const profile=includeProfile?{email:'reader@example.invalid',nickname:'책방지기'}:undefined;
    return Response.json({token:'session',assertion:'signed',publicKey:'public',vaultKey:'vault',installationId:installation,profile});
  };
  const window={OfficeLocale:{t:(_ko,en)=>en}};
  vm.runInNewContext(script,{window,fetch,URL,AbortSignal});
  const connection=window.OfficeConnection;
  assert.equal(connection.workspace,null);
  await connection.ensure();assert.equal(connection.workspace.profile.nickname,'책방지기');
  siteSubject='another-account';
  await assert.rejects(connection.ensure(true),{code:'workspace_changed'});
  assert.equal(connection.workspace?.profile??null,null);
  installation=siteSubject='owner';includeProfile=false;
  await connection.ensure(true);
  assert.equal(connection.workspace.profileStatus,'legacy');
  assert.equal(connection.workspace.profile,null);
  await assert.rejects(connection.setNickname('new name'));
  assert.ok(calls.every(call=>Object.keys(call).sort().join(',')==='assertion,publicKey'));
});

test('a launcher the open studio has not seen joins on a second request, the only one that carries its name',async()=>{
  const calls=[];let full=false;
  const fetch=async(url,options={})=>{
    if(url==='/api/session'){
      if(!options.method)return Response.json({nonce:'fixture'});
      const sent=JSON.parse(options.body);calls.push(sent);
      if(!sent.join)return Response.json({code:'join_available',reason:'새로고침'},{status:403});
      if(full)return Response.json({code:'member_limit',reason:'지금은 작업실 사용 인원(64명)이 가득 찼습니다.'},{status:409});
      return Response.json({subject:'guest',role:'guest',isOwner:false});
    }
    return Response.json({token:'session',assertion:'signed',publicKey:'public',vaultKey:'vault',installationId:'guest',profile:{email:'reader@example.invalid',nickname:'책방지기'}});
  };
  const window={OfficeLocale:{t:ko=>ko}};
  vm.runInNewContext(script,{window,fetch,URL,AbortSignal});
  const session=await window.OfficeConnection.ensure();
  assert.equal(session.subject,'guest');assert.equal(session.isOwner,false);
  assert.deepEqual(calls.map(call=>Object.keys(call).sort().join(',')),['assertion,publicKey','assertion,join,label,publicKey']);
  assert.equal(calls[1].label,'책방지기');assert.equal(calls[1].assertion,calls[0].assertion);
  // A full studio answers the second request, and its message reaches the sign-in page.
  full=true;
  await assert.rejects(window.OfficeConnection.ensure(true),{code:'member_limit',message:/가득 찼습니다/});
});

test('interrupted release review reattaches after reload; a confirmed failure allows a fresh attempt',async()=>{
  const stored=new Map(),jobs=new Set();
  let dropPoll=true,reviewFailure=false;
  const fetch=async(url,options={})=>{
    const payload=options.body?JSON.parse(options.body):{};
    if(url==='/api/session')return Response.json(options.method==='POST'?{subject:'test-owner'}:{nonce:'test-nonce'});
    const path=new URL(url).pathname;
    if(path==='/connect')return Response.json({token:'token',assertion:'signed',vaultKey:'key',resumableJobs:true});
    if(path==='/api/review'){
      jobs.add(payload.operationId);
      return Response.json({pending:true},{status:202});
    }
    assert.equal(path,'/api/job-status');assert.ok(jobs.has(payload.operationId));
    if(dropPoll){dropPoll=false;throw new TypeError('Failed to fetch');}
    if(reviewFailure)return Response.json({available:false,code:'codex_network',reason:'model offline'},{status:503});
    return Response.json({available:true,verified:true});
  };
  function load(){
    const window={OfficeLocale:{t:(_ko,en)=>en}};
    vm.runInNewContext(script,{window,fetch,URL,AbortSignal,crypto:webcrypto,TextEncoder,
      setTimeout:fn=>queueMicrotask(fn),localStorage:{getItem:key=>stored.get(key)??null,
        setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)}});
    return window.OfficeConnection;
  }
  const input={projectId:'p-network-test',target:'android',html:'<main>Fixture</main>'};
  await assert.rejects(load().api('review',input),{code:'launcher_unreachable'});assert.equal(jobs.size,1);
  assert.ok(![...stored.values()].some(value=>value.includes('Fixture')));
  assert.equal((await load().api('review',input)).verified,true);assert.equal(jobs.size,1);
  reviewFailure=true;
  await assert.rejects(load().api('review',input),{code:'codex_network'});assert.equal(jobs.size,2);
  reviewFailure=false;
  assert.equal((await load().api('review',input)).verified,true);assert.equal(jobs.size,3);
});
