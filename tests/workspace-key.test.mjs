import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createBridge} from '../bridge/run.mjs';
import {adoptInstallation} from '../bridge/member.mjs';
import {enroll,fingerprint} from '../bridge/owner.mjs';
import {validateAccount} from '../bridge/codex.mjs';

const origin='https://studio.example';
async function launcher(t,options){
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;await new Promise(done=>probe.close(done));
  const server=createBridge({...options,port,origins:new Set([origin]),hasPersonalHiggsfield:async()=>false,hasImageKey:()=>false});
  server.listen(port,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
  const post=async(path,body,token)=>{
    const reply=await fetch('http://127.0.0.1:'+port+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    return {status:reply.status,data:await reply.json()};
  };
  const connect=async()=>(await post('/connect',{nonce:randomBytes(32).toString('base64url')})).data;
  return {post,connect};
}

test('a workspace password moves the installation key to another device of the same Codex account',async t=>{
  const temp=await mkdtemp(join(tmpdir(),'naoner-workspace-key-'));t.after(()=>rm(temp,{recursive:true,force:true}));
  const alice={type:'chatgpt',email:'reader@example.invalid',planType:'plus',workspaceName:'Local'},bob={...alice,email:'other@example.invalid'};
  const password='example workspace password';
  // The first computer seals its key. Its own bridge has no way to adopt another installation.
  const windows=join(temp,'windows','primary');await enroll(windows,alice);
  const first=await launcher(t,{folder:windows,read:async()=>validateAccount(alice)});
  const original=await first.connect();
  assert.equal(original.accountId,fingerprint(alice));assert.equal(original.workspaceKeyVersion,1);
  assert.equal((await first.post('/api/workspace-key',{action:'wrap',password})).status,401);
  assert.equal((await first.post('/api/workspace-key',{action:'wrap',password:'short'},original.token)).data.code,'weak_password');
  const sealed=(await first.post('/api/workspace-key',{action:'wrap',password},original.token)).data;
  assert.equal(sealed.accountId,original.accountId);
  const stored=JSON.stringify(sealed);
  assert.equal(stored.includes('PRIVATE KEY'),false);assert.equal(stored.includes(password),false);
  assert.equal((await first.post('/api/workspace-key',{action:'restore',password,...sealed},original.token)).data.code,'restore_unavailable');

  // The second computer starts with its own new key under the same account.
  const home=join(temp,'mac'),primary=join(home,'primary');await enroll(primary,alice);
  let current=alice;
  const second=await launcher(t,{folder:primary,read:async()=>validateAccount(current),adopt:(record,account)=>adoptInstallation(home,record,account)});
  const before=await second.connect();
  assert.equal(before.accountId,original.accountId);assert.notEqual(before.installationId,original.installationId);
  const key=(body,token=before.token)=>second.post('/api/workspace-key',body,token);
  assert.equal((await key({action:'verifier',password,salt:sealed.salt})).data.verifier,sealed.verifier);
  assert.notEqual((await key({action:'verifier',password:'another password',salt:sealed.salt})).data.verifier,sealed.verifier);
  assert.equal((await key({action:'restore',...sealed,password:'another password'})).data.code,'password_wrong');
  assert.equal((await key({action:'restore',...sealed,password,data:sealed.data.slice(0,-4)+'AAAA'})).data.code,'password_wrong');
  current=bob;assert.equal((await key({action:'restore',...sealed,password})).status,403);current=alice;
  assert.equal((await second.connect()).installationId,before.installationId);
  const restored=await key({action:'restore',...sealed,password});
  assert.equal(restored.status,200);assert.equal(restored.data.installationId,original.installationId);
  assert.equal((await key({action:'verifier',password,salt:sealed.salt})).status,401);
  const after=await second.connect();
  assert.equal(after.installationId,original.installationId);assert.equal(after.publicKey,original.publicKey);assert.equal(after.vaultKey,original.vaultKey);
  assert.equal((await readFile(join(home,'selected.txt'),'utf8')).trim(),original.installationId);
  // Restoring the same key again keeps the installation in place.
  assert.equal((await key({action:'restore',...sealed,password},after.token)).data.installationId,original.installationId);
});
