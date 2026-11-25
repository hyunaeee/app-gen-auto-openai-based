import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {figmaConnections} from '../server/figma.js';
import {createHandler} from '../api/site.js';

const origin='https://studio.example';
const frame='https://www.figma.com/design/sample/File?node-id=3-10&t=ignore';
function setup() {
  const records=new Map(), calls=[];
  let time=1_800_000_000_000,sequence=0;
  const blobs={
    async read(key){return structuredClone(records.get(key)||null);},
    async write(key,value,expected){
      if((records.get(key)?.etag??null)!==expected)return false;
      records.set(key,{value:structuredClone(value),etag:String(++sequence)});return true;
    }
  };
  const env={FIGMA_CLIENT_ID:'sample',FIGMA_CLIENT_SECRET:'test-only-client-secret',FIGMA_REDIRECT_URI:origin+'/api/figma/callback',
    FIGMA_TOKEN_ENCRYPTION_KEY:randomBytes(32).toString('base64')};
  const fetchImpl=async(input,options)=>{
    const url=new URL(input);
    calls.push({url,options});
    assert.equal(url.origin,'https://api.figma.com');
    if(url.pathname==='/v1/oauth/token')return Response.json({access_token:'private-access',refresh_token:'private-refresh',expires_in:3600});
    if(url.pathname==='/v1/me')return Response.json({id:'101',handle:'Studio Designer',email:'private@example.com'});
    if(url.pathname==='/v1/oauth/refresh')return Response.json({access_token:'replacement-access',expires_in:3600});
    if(url.pathname==='/v1/files/sample/nodes')return Response.json({name:'Mobile',nodes:{'3:10':{document:{
      type:'FRAME',name:'Overview',absoluteBoundingBox:{width:390,height:844},paddingLeft:16,itemSpacing:8,
      layoutGrids:[{pattern:'COLUMNS',count:4,gutterSize:16,offset:20}],
      fills:[{type:'SOLID',color:{r:0,g:0.5,b:1}}],
      children:[{type:'TEXT',style:{fontFamily:'Inter'},characters:'unselected secret copy'},{type:'INSTANCE',name:'Toolbar'}]
    }}}});
    throw Error('unexpected request');
  };
  const options={origin,blobs,env,fetchImpl,now:()=>time};
  const run=figmaConnections(options);
  const start=async(user='userA',proof='browserA')=>new URL((await run(user,'connect',{},proof)).authorizationUrl);
  const finish=(url,user='userA',proof='browserA')=>run(user,'callback',{state:url.searchParams.get('state'),code:'example-code'},proof);
  return {options,run,start,finish,records,calls,advance:ms=>{time+=ms;}};
}

test('PKCE ties a one-time grant to the workspace and browser, storing only encrypted credentials',async()=>{
  const {run,start,finish,records,calls}=setup();
  const url=await start();
  assert.equal(url.origin+url.pathname,'https://www.figma.com/oauth');
  assert.equal(url.searchParams.get('scope'),'current_user:read file_content:read');
  assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/figma/callback');
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  await assert.rejects(finish(url,'userB'),{code:'figma_state_expired'});
  await assert.rejects(finish(url,'userA','other-browser'),{code:'figma_state_expired'});
  assert.equal(calls.length,0);
  assert.deepEqual(await finish(url),{configured:true,connected:true,accountName:'Studio Designer'});
  const verifier=calls[0].options.body.get('code_verifier');
  assert.equal(createHash('sha256').update(verifier).digest('base64url'),url.searchParams.get('code_challenge'));
  assert.equal(calls[0].options.headers.Authorization,'Basic '+Buffer.from('sample:test-only-client-secret').toString('base64'));
  await assert.rejects(finish(url),{code:'figma_state_expired'});
  assert.equal(calls.length,2);
  const stored=JSON.stringify([...records]);
  for(const secret of ['private-access','private-refresh','Studio Designer','example.com',verifier])assert.ok(!stored.includes(secret));
  assert.equal((await run('userA','status',{})).accountName,'Studio Designer');
  assert.equal((await run('userB','status',{})).connected,false);
});

test('limited node read normalizes style values, refreshes expired access, and disconnect removes the grant',async()=>{
  const {run,start,finish,calls,records,advance}=setup();
  await finish(await start());
  advance(3700000);
  const {reference}=await run('userA','frame',{url:frame});
  assert.deepEqual(reference,{url:'https://www.figma.com/design/sample/?node-id=3-10',nodeId:'3:10',fileName:'Mobile',name:'Overview',
    width:390,height:844,colors:['#0080FF'],fonts:['Inter'],spacing:[8,16],components:['Toolbar'],
    layoutGrids:[{pattern:'COLUMNS',count:4,size:null,gutter:16,offset:20}]});
  assert.equal(calls.at(-2).options.body.get('refresh_token'),'private-refresh');
  assert.equal(calls.at(-1).options.headers.Authorization,'Bearer replacement-access');
  assert.equal(calls.at(-1).url.searchParams.get('ids'),'3:10');
  const pending=await start();
  await run('userA','disconnect',{});
  await assert.rejects(finish(pending),{code:'figma_state_expired'});
  await assert.rejects(run('userA','frame',{url:frame}),{code:'figma_reconnect'});
  assert.ok([...records.values()].every(row=>!Object.hasOwn(row.value,'credentials')));
});

test('expired requests, changed workspace, unsupported links and incomplete operator registration give actionable results',async()=>{
  const {start,finish,run,options,advance,calls}=setup();
  const expired=await start();
  advance(600001);
  await assert.rejects(finish(expired),{code:'figma_state_expired'});
  await assert.rejects(run('userA','connect',{expectedSubject:'userB'}),{code:'workspace_changed'});
  for(const url of ['https://www.figma.com/design/sample/File','https://site.example/design/sample/File?node-id=1-2'])
    await assert.rejects(run('userA','frame',{url}),{code:'figma_frame_url'});
  assert.equal(calls.length,0);
  const unavailable=figmaConnections({...options,env:{}});
  assert.deepEqual(await unavailable('userA','status',{}),{configured:false,connected:false,accountName:null});
  await assert.rejects(unavailable('userA','connect',{}),{code:'figma_unconfigured'});
});

test('simultaneous callbacks exchange once, and disconnect during exchange cannot resurrect credentials',async()=>{
  const {options,start,run,calls,finish}=setup();
  const url=await start();
  const replies=await Promise.allSettled([finish(url),finish(url)]);
  assert.equal(replies.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(calls.filter(call=>call.url.pathname==='/v1/oauth/token').length,1);
  const second=await start();
  let entered,release;
  const paused=new Promise(resolve=>{entered=resolve;});
  const resume=new Promise(resolve=>{release=resolve;});
  const delayed=figmaConnections({...options,fetchImpl:async(input,init)=>{
    if(input.endsWith('/me')){entered();await resume;}
    return options.fetchImpl(input,init);
  }});
  const ongoing=delayed('userA','callback',{state:second.searchParams.get('state'),code:'example-code'},'browserA');
  await paused;
  await run('userA','disconnect',{});
  release();
  await assert.rejects(ongoing,{code:'figma_state_expired'});
  assert.equal((await run('userA','status',{})).connected,false);
});

test('HTTP entry point requires an active signed session and same origin; callback bootstrap works on cross-site arrival',async()=>{
  const {options}=setup();
  const pair=generateKeyPairSync('ed25519');
  const handler=createHandler({ownerKey:pair.publicKey.export({type:'spki',format:'pem'}),blobs:options.blobs,figmaEnv:options.env,figmaFetch:options.fetchImpl});
  const iat=Math.floor(Date.now()/1000);
  const payload=Buffer.from(JSON.stringify({purpose:'little-office-session',aud:origin,nonce:randomBytes(32).toString('base64url'),iat,exp:iat+3600})).toString('base64url');
  const cookie='__Host-lo_session='+payload+'.'+sign(null,Buffer.from(payload),pair.privateKey).toString('base64url');
  async function api(action,method='POST',cookies=cookie,source=origin,body={}){
    const headers={};let result;
    const response={statusCode:200,setHeader(k,v){headers[k]=v;},end(output){result=output;}};
    await handler({method,body,url:'/api/figma/'+action,query:{view:'figma',action},
      headers:{host:new URL(origin).host,cookie:cookies,origin:source,'content-type':'application/json'}},response);
    return {status:response.statusCode,headers,result};
  }
  assert.equal((await api('status','POST','')).status,401);
  assert.equal((await api('connect','POST',cookie,'https://other.example')).status,403);
  const bootstrap=await api('callback','GET','');
  assert.match(bootstrap.result,/src="\/figma-callback.js"/);
  const first=await api('connect');
  const proof=first.headers['Set-Cookie'].split(';')[0];
  assert.match(first.headers['Set-Cookie'],/HttpOnly; SameSite=Strict; Secure/);
  const state=new URL(JSON.parse(first.result).authorizationUrl).searchParams.get('state');
  const verified=await api('callback','POST',cookie+'; '+proof,origin,{state,code:'example-code'});
  assert.equal(verified.status,200);assert.equal(JSON.parse(verified.result).connected,true);
  assert.match(verified.headers['Set-Cookie'],/Max-Age=0/);
});

test('an inaccessible frame does not discard the account and Figma rate limits do not trigger redundant reads',async()=>{
  const {options,start,finish,run}=setup();
  await finish(await start());
  const requests=[];
  let status=403;
  const limited=figmaConnections({...options,fetchImpl:async(input,init)=>{
    requests.push(new URL(input).pathname);
    if(input.includes('/nodes?'))return new Response(null,{status});
    return options.fetchImpl(input,init);
  }});
  await assert.rejects(limited('userA','frame',{url:frame}),{code:'figma_frame_access'});
  assert.deepEqual(requests,['/v1/files/sample/nodes','/v1/me']);
  status=429;
  await assert.rejects(limited('userA','frame',{url:frame}),{code:'figma_rate_limited'});
  assert.equal(requests.length,3);
  assert.equal((await run('userA','status',{})).connected,true);
});

test('callback page clears the query and returns to the studio without credentials in the address',async()=>{
  const script=await readFile(new URL('../dist/figma-callback.js',import.meta.url),'utf8');
  let cleanUrl,destination,posts=0;
  const context={URL,URLSearchParams,location:{origin,search:'?code=example-code&state=example-state',
    replace:url=>{destination=url;}},history:{replaceState:(_,__,url)=>{cleanUrl=url;}},
    fetch:async(url,options)=>{
      assert.equal(cleanUrl,'/api/figma/callback');
      assert.equal(url,cleanUrl);assert.equal(options.credentials,'same-origin');assert.equal(options.method,'POST');
      assert.deepEqual(JSON.parse(options.body),{state:'example-state',code:'example-code'});posts++;
      return Response.json({connected:true});
    }};
  await vm.runInNewContext(script,context);
  assert.equal(destination,origin+'/?figma=connected');
  context.location.search='?error=access_denied';
  await vm.runInNewContext(script,context);
  assert.equal(destination,origin+'/?figma=error&reason=figma_cancelled');
  assert.equal(posts,1);
});
