import test from 'node:test';
import assert from 'node:assert/strict';
import {availableLoginPort,generatePersonalMock,higgsfieldImageAvailable,loginUrlFromCli,loopbackHasListener} from '../bridge/higgsfield-image.mjs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {pathToFileURL} from 'node:url';
import {designImage} from '../bridge/design-image.mjs';

const input={stage:'ui-mock',target:'ios',screen:'서점',brief:'신간 보기',projectName:'책방',palette:[],provider:'higgsfield'};
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4LsAAAAASUVORK5CYII=','base64');
const cdn='https://d8j0ntlcm91z4.cloudfront.net/example.png';
const personalId='00000000-0000-4000-8000-000000000001';
const catalog=JSON.stringify({items:[{name:'Nano Banana 2',job_type:'nano_banana_v2'},{name:' Nano  BANANA Pro ',job_type:'nano_banana_2'}]});

function publicLoginUrl(){
  const url=new URL('https://clerk.higgsfield.ai/oauth/authorize');
  url.search=new URLSearchParams({
    response_type:'code',client_id:'fixture-client',code_challenge_method:'S256',
    code_challenge:'fixture-public-challenge',state:'fixture-state',redirect_uri:'http://localhost:8765/callback'
  });
  return url;
}

test('the CLI reader extracts only the public authorization URL from output or its own temporary sign-in page',async t=>{
  const temp=await mkdtemp(join(tmpdir(),'mo-login-parser-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const page=join(temp,'higgsfield-auth-fixture','sign-in.html');
  await mkdir(join(temp,'higgsfield-auth-fixture'));
  const expected=publicLoginUrl().href;
  const output='Opening the browser to sign in.\r\n'+pathToFileURL(page).href+'\r\nWaiting for authorization.';
  await writeFile(page,'<!doctype html><a href="'+expected.replaceAll('&','&amp;')+'">Sign in</a>');
  assert.equal(await loginUrlFromCli(output,temp),expected);
  assert.equal(await loginUrlFromCli(output,temp,8765),expected);
  assert.equal(await loginUrlFromCli(output,temp,8766),undefined);
  assert.equal(await loginUrlFromCli('Official authorization URL:\n'+expected+'\nWaiting for callback.',temp),expected);
  assert.equal(await loginUrlFromCli(output,join(temp,'another-directory')),undefined);
  await mkdir(join(temp,'unrelated'));
  const unrelated=join(temp,'unrelated','sign-in.html');
  await writeFile(unrelated,'<a href="'+expected+'">Sign in</a>');
  assert.equal(await loginUrlFromCli(pathToFileURL(unrelated).href,temp),undefined);
  await writeFile(page,'x'.repeat(33000)+'<a href="'+expected+'">Sign in</a>');
  assert.equal(await loginUrlFromCli(output,temp),undefined);
});

test('authorization links require the Clerk endpoint, a public PKCE challenge and a local callback',async()=>{
  const invalid=[
    u=>{u.hostname='login.example.invalid';},
    u=>{u.protocol='http:';},
    u=>{u.pathname='/dashboard';},
    u=>{u.hash='fragment';},
    u=>u.searchParams.delete('state'),
    u=>u.searchParams.set('code_challenge_method','plain'),
    u=>u.searchParams.set('access_token','fixture'),
    u=>u.searchParams.set('code_verifier','fixture'),
    u=>u.searchParams.set('redirect_uri','https://example.invalid/callback'),
    u=>u.searchParams.set('redirect_uri','http://localhost:8765/other-path'),
    u=>u.searchParams.set('redirect_uri','http://localhost:8765/other/../callback'),
    u=>u.searchParams.set('redirect_uri','http://localhost:8765/callback?scope=other'),
    u=>u.searchParams.set('redirect_uri','http://localhost:49152/callback'),
    u=>u.searchParams.set('redirect_uri','http://127.0.0.1:8765/callback'),
    u=>u.searchParams.set('redirect_uri','http://[::1]:8765/callback'),
    u=>u.searchParams.set('redirect_uri','http://localhost/callback')
  ];
  for(const change of invalid){
    const url=publicLoginUrl();change(url);
    assert.equal(await loginUrlFromCli(url.href),undefined);
  }
  for(const port of [8765,8766]){
    const url=publicLoginUrl();url.searchParams.set('redirect_uri','http://localhost:'+port+'/callback');
    assert.equal(await loginUrlFromCli(url.href,undefined,port),url.href);
  }
});

function listenForTest(host,port){
  const server=createServer();
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen({host,port,exclusive:true,ipv6Only:host.includes(':')},()=>resolve(server));
  });
}
const closeProbe=server=>new Promise(done=>server.close(done));
const noIpv6=['EAFNOSUPPORT','EPROTONOSUPPORT','EADDRNOTAVAIL'];

test('the two registered ports are considered in order; both families must be checked',async()=>{
  for(const occupied of [[],['127.0.0.1'],['::1']]){
    const connected=[],bound=[],closed=[];
    const port=await availableLoginPort({
      hasListener:async(host,port)=>{connected.push([host,port]);return port===8765&&occupied.includes(host);},
      bind:async(host,port)=>{bound.push([host,port]);return {close(done){closed.push([host,port]);done();}};}
    });
    const expected=occupied.length?8766:8765;
    assert.equal(port,expected);
    assert.deepEqual(connected,(expected===8765?[8765]:[8765,8766]).flatMap(p=>[['127.0.0.1',p],['::1',p]]));
    assert.deepEqual(bound,[['127.0.0.1',expected],['::1',expected]]);
    assert.deepEqual(closed,bound);
  }
});

test('actual TCP probes detect a wildcard listener and send it zero bytes',async t=>{
  for(const [wildcard,local] of [['0.0.0.0','127.0.0.1'],['::','::1']]){
    await t.test(wildcard,async t=>{
      let occupied;
      try{occupied=await listenForTest(wildcard,0);}
      catch(error){if(local==='::1'&&noIpv6.includes(error.code)){t.skip('IPv6 loopback is unavailable');return;}throw error;}
      const port=occupied.address().port;
      t.after(()=>occupied.listening&&closeProbe(occupied));
      let bytes=0;
      const disconnected=new Promise(resolve=>occupied.once('connection',socket=>{
        socket.on('data',data=>{bytes+=data.length;});
        socket.once('close',resolve);
      }));
      assert.equal(await loopbackHasListener(local,port),true);
      await disconnected;
      assert.equal(bytes,0);
      await closeProbe(occupied);
      assert.equal(await loopbackHasListener(local,port),false);
    });
  }
});

test('two busy registered callbacks report the ports without trying any other port',async()=>{
  const attempted=[];
  await assert.rejects(availableLoginPort({
    hasListener:async(host,port)=>{attempted.push([host,port]);return true;},
    bind:()=>assert.fail('must not bind over an active listener')
  }),error=>error.code==='higgsfield_callback_unavailable'&&/8765.*8766/.test(error.message));
  assert.deepEqual(attempted,[['127.0.0.1',8765],['::1',8765],['127.0.0.1',8766],['::1',8766]]);
});

test('bind probes are released on conflicts and only a disabled IPv6 family may be skipped',async()=>{
  for(const code of ['EADDRINUSE',...noIpv6]){
    const probes=[],binds=[];
    const port=await availableLoginPort({
      hasListener:async()=>false,
      bind:async(host,requested)=>{
        binds.push([host,requested]);
        if(host==='::1'&&requested===8765)throw Object.assign(Error('fixture'),{code});
        // Exercise real socket cleanup without taking a real CLI login port.
        const probe=await listenForTest('127.0.0.1',0);probes.push(probe);return probe;
      }
    });
    assert.equal(port,code==='EADDRINUSE'?8766:8765);
    assert.ok(probes.every(probe=>!probe.listening));
    assert.deepEqual(binds.slice(0,2),[['127.0.0.1',8765],['::1',8765]]);
  }
  await assert.rejects(availableLoginPort({
    hasListener:async()=>{throw Error('TCP connect failed');},
    bind:()=>assert.fail('inconclusive connections cannot be selected')
  }),{code:'higgsfield_callback_unavailable'});
});

function fixture(status='No workspace selected.',result={status:'completed',result_url:cdn}){
  const calls=[];
  const run=async(folder,args,options)=>{
    calls.push(args);assert.equal(folder,'installation-dir');
    if(args[0]==='workspace'&&args[1]==='status')return status;
    if(args[0]==='workspace'&&args[1]==='list')return JSON.stringify({workspaces:[{type:'shared',user_role:'owner',id:'team'},{type:'private',user_role:'owner',id:personalId}]});
    assert.equal(options.workspaceId,personalId);
    if(args[0]==='model')return catalog;
    return JSON.stringify(result);
  };
  return {calls,run};
}

test('no image is sent or charged for a shared, selected or unrecognized workspace',async()=>{
  for(const status of ['team workspace','{"type":"shared","id":"workspace"}','{}','']){
    const {calls,run}=fixture(status);
    await assert.rejects(generatePersonalMock({folder:'installation-dir',prompt:'test',run}),{code:'higgsfield_workspace_denied'});
    assert.deepEqual(calls.map(row=>row[0]),['workspace']);
  }
  for(const spaces of [[{id:personalId,type:'shared',user_role:'owner'}],[{id:personalId,type:'private',user_role:'member'}],[]]){
    const run=async(_folder,args)=>{
      assert.equal(args[0],'workspace');
      return args[1]==='status'?'No workspace selected.':JSON.stringify(spaces);
    };
    await assert.rejects(generatePersonalMock({folder:'installation-dir',prompt:'test',run}),{code:'higgsfield_workspace_denied'});
  }
});
test('personal Nano Banana Pro UI mockups retain their intended ratio and provider',async()=>{
  const {calls,run}=fixture();
  const fetchImpl=async(url,options)=>{
    assert.equal(url.href,cdn);assert.equal(options.credentials,'omit');
    assert.equal(options.headers,undefined);assert.equal(options.redirect,'error');
    return new Response(image);
  };
  const result=await designImage(input,{folder:'installation-dir',apiKey:'',fetchImpl,personalMock:args=>generatePersonalMock({...args,run})});
  assert.equal(result.workspaceType,'private');assert.equal(result.model,'nano_banana_pro');
  assert.equal(result.dataUrl,'data:image/png;base64,'+image.toString('base64'));
  assert.equal(calls.filter(args=>args[1]==='create').length,1);
  assert.equal(calls.at(-1)[2],'nano_banana_2');assert(calls.at(-1).includes('9:16'));
  for(const other of [{...input,stage:'wireframe'},{...input,provider:'other'}]){
    await assert.rejects(designImage(other,{folder:'x',fetchImpl:()=>assert.fail()}),{code:'invalid_image_input'});
  }
});
test('unexpected result origins, malformed raster and CLI failures never resubmit or leak provider output',async()=>{
  for(const [url,bytes] of [['https://example.com/x',image],[cdn,'not a PNG']]){
    const {calls,run}=fixture(undefined,{status:'completed',result_url:url});
    await assert.rejects(generatePersonalMock({folder:'installation-dir',run,fetchImpl:async()=>new Response(bytes)}),{code:'higgsfield_image_failed'});
    assert.equal(calls.filter(r=>r[1]==='create').length,1);
  }
});

test('a queued Pro image is polled in the same private workspace with no second submission',async()=>{
  const scoped=fixture();
  const operations=[];
  const id='11111111-1111-4111-8111-111111111111';
  const run=(folder,args,options)=>{
    if(args[0]==='workspace'||args[0]==='model')return scoped.run(folder,args,options);
    assert.equal(options.workspaceId,personalId);
    operations.push(args[1]);
    if(args[1]==='create')return JSON.stringify({jobs:[{id,status:'queued'}]});
    assert.equal(args[2],id);
    if(args[1]==='wait')return '';
    return JSON.stringify({id,status:'completed',result_url:cdn});
  };
  await generatePersonalMock({folder:'installation-dir',prompt:'mock',target:'ios',run,fetchImpl:async()=>new Response(image)});
  assert.deepEqual(operations,['create','wait','get']);
});

test('a submitted job is collected whichever way the CLI names it, and never submitted twice',async()=>{
  const scoped=fixture();
  const id='22222222-2222-4222-8222-222222222222';
  for(const reply of [JSON.stringify([id]),JSON.stringify({job_ids:[id]}),'Created job '+id,JSON.stringify({id,status:'queued'})]){
    const operations=[];
    const run=(folder,args,options)=>{
      if(args[0]==='workspace'||args[0]==='model')return scoped.run(folder,args,options);
      operations.push(args[1]);
      if(args[1]==='create')return reply;
      assert.equal(args[2],id);
      return args[1]==='wait'?'':JSON.stringify({id,status:'completed',result_url:cdn});
    };
    await generatePersonalMock({folder:'installation-dir',prompt:'mock',target:'ios',run,fetchImpl:async()=>new Response(image)});
    assert.deepEqual(operations,['create','wait','get'],reply);
  }
  const run=(folder,args,options)=>args[0]==='workspace'||args[0]==='model'?scoped.run(folder,args,options):'no job here';
  await assert.rejects(generatePersonalMock({folder:'installation-dir',prompt:'mock',run}),{code:'higgsfield_image_failed'});
});

test('an untyped CLI requires the local private receipt, owner membership and a verified Pro catalog',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mo-private-image-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const profile=join(folder,'.private','higgsfield-personal');await mkdir(profile,{recursive:true});
  await writeFile(join(profile,'connected'),'personal');
  let items=[{id:personalId,name:'Private',user_role:'owner'}],models=catalog;
  const run=async(_folder,args,options={})=>{
    if(args[0]==='workspace'&&args[1]==='status')return 'No workspace selected.';
    if(args[0]==='workspace')return JSON.stringify({items});
    assert.equal(options.workspaceId,personalId);assert.ok(options.configPath);
    if(args[0]==='model')return models;
    return JSON.stringify({status:'completed',result_url:cdn});
  };
  assert.equal(await higgsfieldImageAvailable(folder,run),false);
  await writeFile(join(profile,'private-workspace.json'),JSON.stringify({version:1,source:'higgsfield-private-owner',workspaceId:personalId}));
  assert.equal(await higgsfieldImageAvailable(folder,run),true);
  await generatePersonalMock({folder,prompt:'mock',run,fetchImpl:async()=>new Response(image)});
  models='[]';assert.equal(await higgsfieldImageAvailable(folder,run),false);
  models=catalog;items[0].user_role='member';assert.equal(await higgsfieldImageAvailable(folder,run),false);
  items[0]={id:personalId,user_role:'owner',type:'shared'};assert.equal(await higgsfieldImageAvailable(folder,run),false);
});

test('one planned icon uses the verified CLI Pro job type and square design rules',async()=>{
  const {calls,run}=fixture();
  const asset={id:'reading-icon',screen:input.screen,kind:'icon',aspect:'square',subject:'독서 노트와 연필',alt:'독서 기록'};
  const args={...input,stage:'visual-asset',asset,palette:['#000000','#99FFDD']};
  const result=await designImage(args,{folder:'installation-dir',apiKey:'',fetchImpl:async()=>new Response(image),personalMock:options=>generatePersonalMock({...options,run})});
  assert.equal(result.assetId,asset.id);assert.equal(result.screen,asset.screen);assert.equal(result.alt,asset.alt);
  assert.equal(result.stage,'visual-asset');assert.equal(result.workspaceType,'private');
  const call=calls.find(a=>a[1]==='create');
  assert.equal(call[2],'nano_banana_2');assert.equal(call[call.indexOf('--aspect_ratio')+1],'1:1');
  assert.match(call[call.indexOf('--prompt')+1],/48px/);assert.match(call[4],/99FFDD/);
  for(const bad of [{...args,provider:undefined},{...args,asset:{...asset,aspect:'portrait'}},{...args,asset:{...asset,subject:'me@example.org'}}])
    await assert.rejects(designImage(bad,{personalMock:()=>assert.fail()}));
});

test('catalog labels distinguish Nano Banana 2 from Pro and fail closed when ambiguous',async()=>{
  const {run}=fixture();
  for(const [items,expected] of [
    [[{name:'Nano Banana 2',job_type:'nano_banana_2'},{name:'Nano Banana Pro',job_type:'nano_banana_pro'}],'nano_banana_pro'],
    [[{name:'Nano Banana 2',job_type:'nano_banana_2'}],null],
    [[{name:'Nano Banana Pro',job_type:'nano_banana_2'},{name:'Nano Banana Pro',job_type:'nano_banana_pro'}],null]
  ]){
    let created;
    const operation=generatePersonalMock({folder:'installation-dir',run:async(f,a,o)=>{
      if(a[0]==='model')return JSON.stringify(items);
      if(a[1]==='create')created=a[2];
      return run(f,a,o);
    },fetchImpl:async()=>new Response(image)});
    if(expected){await operation;assert.equal(created,expected);}
    else{await assert.rejects(operation,{code:'higgsfield_pro_unavailable'});assert.equal(created,undefined);}
  }
});
