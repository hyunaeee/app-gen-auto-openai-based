import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,randomUUID,sign,createCipheriv,createDecipheriv} from 'node:crypto';
import {createHandler} from '../api/site.js';
import {publicIdentity} from '../server/workspaces.js';

const origin='https://studio.example';
function account(){
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const pem=publicKey.export({type:'spki',format:'pem'});
  return {pem,privateKey,key:randomBytes(32),subject:publicIdentity(pem).subject};
}
function fixture(){
  const entries=new Map();
  let serial=0,interruptRemoval=false;
  const blobs={
    async read(path){return structuredClone(entries.get(path)||null);},
    async write(path,value,expected){
      if((entries.get(path)?.etag??null)!==expected)return false;
      entries.set(path,{value:structuredClone(value),etag:'v'+(++serial)});
      return true;
    },
    async remove(path){if(interruptRemoval){interruptRemoval=false;throw Error('simulated provider outage');}entries.delete(path);}
  };
  const owner=account(),handler=createHandler({ownerKey:owner.pem,blobs});
  async function api(view,action,cookie='',body={},method='POST',site=origin){
    const headers={};
    const req={method,url:'/',query:{view,action},body,headers:{host:'studio.example',origin:site,cookie,'content-type':'application/json'}};
    let data;
    const res={statusCode:200,setHeader(k,v){headers[k]=v;},end(value){data=JSON.parse(value);}};
    await handler(req,res);
    const raw=headers['Set-Cookie'];
    return {status:res.statusCode,data,cookie:(Array.isArray(raw)?raw[0]:raw||'').split(';')[0]};
  }
  async function login(user,as=user,overrides={}){
    const c=await api('session',null,'',{},'GET');
    const iat=Math.floor(Date.now()/1000);
    const payload=Buffer.from(JSON.stringify({purpose:'little-office-session',aud:origin,nonce:c.data.nonce,exp:iat+3600,iat,...overrides})).toString('base64url');
    const assertion=payload+'.'+sign(null,Buffer.from(payload),user.privateKey).toString('base64url');
    return api('session',null,c.cookie,{assertion,...(as?{publicKey:as.pem}:{})});
  }
  return {owner,login,api,entries,interruptNextRemoval:()=>{interruptRemoval=true;}};
}
function encrypted(user,id,revision,base,brief){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',user.key,iv);
  const contents=JSON.stringify({id,revision,brief});
  const bytes=Buffer.concat([cipher.update(contents),cipher.final(),cipher.getAuthTag()]);
  return {expectedSubject:user.subject,id,revision,base,iv:iv.toString('base64'),data:bytes.toString('base64')};
}
function decrypt(user,row){
  const bytes=Buffer.from(row.data,'base64'),dc=createDecipheriv('aes-256-gcm',user.key,Buffer.from(row.iv,'base64'));
  dc.setAuthTag(bytes.subarray(-16));return JSON.parse(Buffer.concat([dc.update(bytes.subarray(0,-16)),dc.final()]));
}
test('permanent deletion removes the cloud payload while backup is off and rejects stale writes after login',async()=>{
  const {owner,login,api,entries,interruptNextRemoval}=fixture(),id=randomUUID();
  const {cookie}=await login(owner,null),identity={expectedSubject:owner.subject};
  await api('account','backup',cookie,{...identity,enabled:true});
  const source=encrypted(owner,id,2,null,'original project');
  const saved=await api('vault','put',cookie,source);assert.equal(saved.status,200);
  await api('account','backup',cookie,{...identity,enabled:false});
  const usage=await api('vault','usage',cookie,identity);
  assert.equal(usage.data.bytes,Buffer.from(source.data,'base64').length);
  assert.deepEqual(usage.data.records,[{id,bytes:usage.data.bytes}]);
  assert.equal(usage.data.perProjectLimit,3*1024*1024);
  assert.equal(usage.data.limit,32*1024*1024);
  const erased={...encrypted(owner,id,1,null,''),deleted:true};
  interruptNextRemoval();assert.ok((await api('vault','put',cookie,erased)).status>=500);
  const receipt=await api('vault','put',cookie,erased);assert.equal(receipt.status,200);assert.equal(receipt.data.record.deleted,true);
  assert.ok(![...entries.values()].some(blob=>blob.value.data===source.data));
  assert.equal((await api('vault','usage',cookie,identity)).data.bytes,0);
  assert.equal((await api('vault','list',cookie,identity)).status,403);
  const {cookie:again}=await login(owner,null);await api('account','backup',again,{...identity,enabled:true});
  assert.equal((await api('vault','list',again,identity)).data.records[0].deleted,true);
  assert.equal((await api('vault','put',again,encrypted(owner,id,3,receipt.data.record.tag,'stale'))).status,409);
  assert.equal((await api('vault','put',again,erased)).data.record.tag,receipt.data.record.tag);
});
test('cloud enrollment requires owner, signed enrolled installation and current challenge',async()=>{
  const {owner,login,api}=fixture(),guest=account(),stranger=account();
  const auth=await login(owner,null);
  assert.equal(auth.status,200);assert.equal(auth.data.isOwner,true);assert.equal(auth.data.backupEnabled,true);
  assert.equal((await api('vault','list',auth.cookie,{expectedSubject:owner.subject})).status,200);
  await api('account','backup',auth.cookie,{expectedSubject:owner.subject,enabled:false});
  assert.equal((await login(guest)).status,403);
  assert.equal((await api('account','invite','',{publicKey:guest.pem,label:'친구'})).status,401);
  assert.equal((await api('account','invite',auth.cookie,{publicKey:guest.pem,label:'친구'},'POST','https://other.example')).status,403);
  assert.equal((await api('account','invite',auth.cookie,{publicKey:guest.privateKey.export({format:'pem',type:'pkcs8'}),label:'친구'})).status,400);
  const invited=await api('account','invite',auth.cookie,{publicKey:guest.pem,label:'친구'});
  assert.deepEqual(invited.data.members.map(m=>m.subject),[guest.subject]);
  assert.equal((await login(stranger,guest)).status,401);
  assert.equal((await login(guest,guest,{nonce:randomBytes(32).toString('base64url')})).status,401);
  const signed=await login(guest);assert.equal(signed.data.role,'guest');assert.equal(signed.data.backupEnabled,true);
  const active=await api('session',null,signed.cookie,{},'GET');assert.equal(active.data.subject,guest.subject);
  assert.equal((await api('account','invite',signed.cookie,{publicKey:stranger.pem,label:'test'})).status,403);
  assert.equal((await api('account','status',signed.cookie)).data.members,undefined);
  assert.equal((await api('vault','list',auth.cookie,{expectedSubject:owner.subject})).data.code,'backup_disabled');
  assert.equal((await login(owner)).data.backupEnabled,false);
  assert.equal((await api('account','backup',auth.cookie,{enabled:true})).data.code,'workspace_changed');
  assert.equal((await api('account','backup',auth.cookie,{enabled:true,expectedSubject:owner.subject})).data.cloudEnabled,true);
  assert.equal((await api('vault','list',signed.cookie,{expectedSubject:owner.subject})).data.code,'workspace_changed');
  assert.equal((await api('account','remove',auth.cookie,{subject:guest.subject})).data.members.length,0);
  assert.equal((await api('vault','list',signed.cookie,{expectedSubject:guest.subject})).status,401);
  assert.equal((await login(guest)).status,403);
});

test('two installations restore only their encrypted records after a new login; conditional writes preserve ancestry and retry',async()=>{
  const {owner,login,api,entries}=fixture(),a=account(),b=account(),id=randomUUID();
  const admin=await login(owner);
  await Promise.all([a,b].map(user=>api('account','invite',admin.cookie,{publicKey:user.pem,label:'멤버'})));
  const aa=await login(a),bb=await login(b);
  const call=(user,auth,action,payload={})=>api('vault',action,auth.cookie,{expectedSubject:user.subject,...payload});
  const first=encrypted(a,id,7,null,'only-in-the-browser-private-A'),second=encrypted(b,id,9,null,'only-in-the-browser-private-B');
  const a1=await call(a,aa,'put',first);assert.equal(a1.status,200);
  assert.deepEqual((await call(b,bb,'list')).data.records,[]);
  assert.equal((await call(b,bb,'get',{id})).status,404);
  await call(b,bb,'put',second);
  assert.equal((await call(a,aa,'put',first)).data.record.tag,a1.data.record.tag);
  const next=[encrypted(a,id,8,a1.data.record.tag,'A branch 1'),encrypted(a,id,8,a1.data.record.tag,'A branch 2')];
  const writes=await Promise.all(next.map(row=>call(a,aa,'put',row)));
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);
  const fresh=await login(a);
  const got=await call(a,fresh,'get',{id,known:a1.data.record.tag});
  assert.equal(got.data.containsKnown,true);assert.equal(decrypt(a,got.data.record).revision,8);
  assert.throws(()=>decrypt(b,got.data.record));
  assert.equal((await call(a,fresh,'get',{id,known:'a'.repeat(64)})).data.containsKnown,false);
  assert.equal(decrypt(b,(await call(b,await login(b),'get',{id})).data.record).brief,'only-in-the-browser-private-B');
  assert.equal((await call(a,aa,'get',{id:'../../'+b.subject})).status,400);
  assert.equal((await call(a,aa,'put',{...first,data:'not-ciphertext'})).status,400);
  assert(!JSON.stringify([...entries.values()]).includes('only-in-the-browser-private'));
  await api('account','remove',admin.cookie,{subject:a.subject});
  await api('account','invite',admin.cookie,{publicKey:a.pem,label:'다시 초대'});
  assert.equal((await call(a,await login(a),'list')).data.records[0].revision,8);
});
