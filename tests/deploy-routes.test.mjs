import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {request} from 'node:http';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {enroll} from '../bridge/owner.mjs';
import {createBridge} from '../bridge/run.mjs';
import {withDeployState} from '../bridge/deploy-store.mjs';

test('live launcher requires the current owner, session and bound origin on web and Play deployment routes',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'naoner-deploy-routes-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const account={type:'chatgpt',email:'owner@example.invalid',workspaceName:'local',planType:'plus'};
  let current=account;
  await enroll(folder,account);
  const origin='https://studio.example.invalid',otherOrigin='https://second.example.invalid';
  const probe=createServer();
  probe.listen(0,'127.0.0.1'); await once(probe,'listening');
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const server=createBridge({folder,port,origins:new Set([origin,otherOrigin]),read:async()=>current,
    hasBrowser:async()=>false,hasImageKey:()=>false,hasPersonalHiggsfield:async()=>false,hasSubscriptionImage:()=>false});
  server.listen(port,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const secret='throwaway-route-credential',attempted=[];
  t.mock.method(globalThis,'fetch',async(input,options)=>{
    const address=new URL(input);
    attempted.push(address.hostname);
    assert.ok(['api.github.com','api.vercel.com'].includes(address.hostname));
    assert.equal(options.headers.Authorization,'Bearer '+secret);
    return Response.json({error:secret},{status:403});
  });
  async function post(path,body,token,from=origin) {
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,path,method:'POST',headers:{'Content-Type':'application/json',
        Origin:from,...(token && {Authorization:'Bearer '+token})}},async res=>{
        try {
          const chunks=[]; for await (const chunk of res) chunks.push(chunk);
          const text=Buffer.concat(chunks).toString('utf8');
          assert.equal(text.includes(secret),false);
          resolve({status:res.statusCode,body:JSON.parse(text),allowOrigin:res.headers['access-control-allow-origin']});
        } catch (error) {reject(error);}
      });
      req.on('error',reject); req.end(JSON.stringify(body));
    });
  }
  const session=(await post('/connect',{nonce:randomBytes(32).toString('base64url')})).body;
  assert.equal(session.deployVersion,1);
  const projectId=randomUUID(),base={projectId,action:'status'};
  for(const [path,channel,config] of [
    ['/api/deploy','vercel',{vercelProjectId:'prj_Sample',teamId:'team_Sample'}],
    ['/api/play-deploy','play',{repository:'example/app',branch:'main',packageName:'com.example.app',track:'internal'}]
  ]){
    const calls=attempted.length;
    const stray=await post(path,base,session.token,'https://unregistered.example.invalid');
    assert.equal(stray.status,403); assert.equal(stray.allowOrigin,undefined);
    assert.equal((await post(path,base)).status,401);
    assert.equal((await post(path,base,session.token,otherOrigin)).status,401);
    current={...account,email:'another@example.invalid'};
    assert.equal((await post(path,base,session.token)).body.code,'owner_mismatch');
    current=account;
    for(const action of ['status','auto']){
      const reply=await post(path,{projectId,action},session.token);
      assert.equal(reply.status,200); assert.equal(reply.body.connected,false); assert.equal(reply.allowOrigin,origin);
    }
    assert.equal(attempted.length,calls);
    const operationId=randomUUID();
    const denied=await post(path,{...config,action:'connect',projectId,operationId,token:secret},session.token);
    assert.ok(denied.status>=400); assert.equal(attempted.length,calls+1);
    assert.equal((await post('/api/job-status',{operationId},session.token)).body.code,'job_missing');
    // A successful provider connection has already been persisted by the launcher.
    // Even its owning browser cannot retrieve the provider token through status.
    await withDeployState(folder,session,channel,projectId,async(_,save)=>save({...config,token:secret}));
    const connected=await post(path,base,session.token);
    assert.equal(connected.status,200); assert.equal(connected.body.connected,true);
    assert.equal((await post(path,{...base,action:'disconnect'},session.token)).body.connected,false);
    assert.equal(attempted.length,calls+1);
  }
});
