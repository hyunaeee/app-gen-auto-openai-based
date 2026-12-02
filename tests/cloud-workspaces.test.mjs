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
  async function login(user,as=user,overrides={},extra={}){
    const c=await api('session',null,'',{},'GET');
    const iat=Math.floor(Date.now()/1000);
    const payload=Buffer.from(JSON.stringify({purpose:'little-office-session',aud:origin,nonce:c.data.nonce,exp:iat+3600,iat,...overrides})).toString('base64url');
    const assertion=payload+'.'+sign(null,Buffer.from(payload),user.privateKey).toString('base64url');
    return api('session',null,c.cookie,{assertion,...(as?{publicKey:as.pem}:{}),...extra});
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
  // This studio accepts invited launchers only.
  assert.equal((await api('account','open',auth.cookie,{expectedSubject:owner.subject,enabled:false})).data.openJoin,false);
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

test('an invitation link enrolls a signed launcher until the owner turns it off or replaces it',async()=>{
  const {owner,login,api}=fixture(),guest=account(),late=account(),id={expectedSubject:owner.subject};
  const admin=await login(owner,null);
  await api('account','open',admin.cookie,{...id,enabled:false});
  assert.equal((await api('account','status',admin.cookie,id)).data.joinCode,null);
  assert.equal((await login(guest,guest,{},{invite:randomBytes(32).toString('base64url')})).data.code,'invite_invalid');
  const first=(await api('account','link',admin.cookie,{...id,enabled:true})).data.joinCode;
  assert.match(first,/^[A-Za-z0-9_-]{43}$/);
  assert.equal((await login(guest)).data.code,'membership_required');
  assert.equal((await login(late,guest,{},{invite:first})).status,401);
  const joined=await login(guest,guest,{},{invite:first,label:'reader@example.invalid'});
  assert.equal(joined.status,200);assert.equal(joined.data.role,'guest');
  assert.deepEqual((await api('account','status',admin.cookie,id)).data.members.map(m=>[m.subject,m.label]),[[guest.subject,'reader@example.invalid']]);
  assert.equal((await api('account','link',joined.cookie,{expectedSubject:guest.subject,enabled:true})).status,403);
  assert.equal((await api('account','status',joined.cookie,{expectedSubject:guest.subject})).data.joinCode,undefined);
  const second=(await api('account','link',admin.cookie,{...id,enabled:true})).data.joinCode;
  assert.notEqual(second,first);
  assert.equal((await login(late,late,{},{invite:first})).data.code,'invite_invalid');
  assert.equal((await api('account','link',admin.cookie,{...id,enabled:false})).data.joinCode,null);
  assert.equal((await login(late,late,{},{invite:second})).data.code,'invite_invalid');
  assert.equal((await login(guest)).status,200);
});

test('a signed launcher joins without an invitation until the studio is full or the owner closes it',async()=>{
  const {owner,login,api}=fixture(),first=account(),id={expectedSubject:owner.subject};
  const admin=await login(owner,null),status=async()=>(await api('account','status',admin.cookie,id)).data;
  assert.equal((await status()).openJoin,true,'A studio is open until its owner closes it');
  assert.equal((await status()).memberLimit,64);
  // The signature still has to match the key that joins.
  const join={join:true};
  assert.equal((await login(account(),first,{},join)).status,401);
  // An ordinary sign-in carries no name, so a new launcher is only told that it may join.
  const offered=await login(first);
  assert.equal(offered.status,403);assert.equal(offered.data.code,'join_available');assert.equal(offered.cookie,'');
  assert.deepEqual((await status()).members,[]);
  const joined=await login(first,first,{},{...join,label:'reader@example.invalid'});
  assert.equal(joined.status,200);assert.equal(joined.data.role,'guest');assert.equal(joined.data.backupEnabled,true);
  assert.equal((await api('vault','list',joined.cookie,{expectedSubject:first.subject})).status,200);
  const unnamed=account();assert.equal((await login(unnamed,unnamed,{},join)).status,200);
  assert.deepEqual((await status()).members.map(m=>m.label),['reader@example.invalid','초대 없이 가입']);
  // A stale invitation in the browser does not get in the way.
  assert.equal((await login(account(),undefined,{},{invite:'x'.repeat(43)})).status,200);
  for(let i=3;i<64;i++)assert.equal((await login(account(),undefined,{},join)).status,200);
  assert.equal((await status()).members.length,64);
  const late=account(),full=await login(late,late,{},join);
  assert.equal(full.status,409);assert.equal(full.data.code,'member_limit');assert.match(full.data.reason,/사용 인원\(64명\)이 가득 찼습니다/);
  assert.equal((await login(first)).status,200,'Someone who already joined still signs in when the studio is full');
  // A place the owner frees goes to the next person.
  await api('account','remove',admin.cookie,{...id,subject:unnamed.subject});
  assert.equal((await login(late,late,{},join)).status,200);
  await api('account','remove',admin.cookie,{...id,subject:late.subject});
  // Only the owner closes the studio; afterwards an invitation is required again.
  assert.equal((await api('account','open',joined.cookie,{expectedSubject:first.subject,enabled:false})).status,403);
  assert.equal((await api('account','open',admin.cookie,{...id,enabled:'no'})).status,400);
  assert.equal((await api('account','open',admin.cookie,{...id,enabled:false})).data.openJoin,false);
  for(const extra of [{},join]){
    const refused=await login(late,late,{},extra);
    assert.equal(refused.status,403);assert.equal(refused.data.code,'membership_required');
  }
  assert.equal((await login(first)).status,200);
  assert.equal((await api('account','open',admin.cookie,{...id,enabled:true})).data.openJoin,true);
  assert.equal((await login(late,late,{},join)).status,200);
});

test('a workspace password releases the sealed installation key only to its verifier and limits wrong attempts',async()=>{
  const {owner,login,api}=fixture(),guest=account(),device=account(),other=account();
  const b64=n=>randomBytes(n).toString('base64url'),accountId=b64(32),verifier=b64(32);
  const sealed={accountId,salt:b64(16),verifier,iv:b64(12),data:b64(200)};
  const admin=await login(owner,null),link=(await api('account','link',admin.cookie,{expectedSubject:owner.subject,enabled:true})).data.joinCode;
  const member=await login(guest,guest,{},{invite:link}),mine={expectedSubject:guest.subject};
  assert.equal((await api('key','put','',sealed)).status,401);
  assert.equal((await api('key','status',member.cookie,{...mine,accountId})).data.set,false);
  assert.equal((await api('key','put',member.cookie,{...mine,...sealed,salt:'short'})).status,400);
  assert.equal((await api('key','put',member.cookie,{...mine,...sealed})).data.set,true);
  assert.equal((await api('key','status',member.cookie,{...mine,accountId})).data.set,true);
  // A new device of the same account is asked for the password before it could enroll as a second, empty member.
  const asked=await login(device,device,{},{accountId,invite:link});
  assert.equal(asked.status,403);assert.equal(asked.data.code,'workspace_password_required');assert.equal(asked.data.salt,sealed.salt);
  assert.equal((await api('key','get','',{accountId,verifier:b64(32)})).data.code,'password_wrong');
  assert.equal((await api('key','get','',{accountId,verifier},'POST','https://other.example')).status,403);
  assert.deepEqual((await api('key','get','',{accountId,verifier})).data,{iv:sealed.iv,data:sealed.data});
  assert.equal((await api('key','get','',{accountId:b64(32),verifier})).status,404);
  // Another installation cannot replace the key while its holder can still sign in.
  const second=await login(other,other,{},{invite:link});
  assert.equal((await api('key','put',second.cookie,{expectedSubject:other.subject,...sealed})).data.code,'key_taken');
  const fresh=await login(device,device,{},{accountId,invite:link,fresh:true});
  assert.equal(fresh.status,200);assert.equal(fresh.data.subject,device.subject);
  for(let i=0;i<10;i++)assert.equal((await api('key','get','',{accountId,verifier:b64(32)})).data.code,'password_wrong');
  assert.equal((await api('key','get','',{accountId,verifier})).status,429);
  await api('account','remove',admin.cookie,{expectedSubject:owner.subject,subject:guest.subject});
  assert.equal((await api('key','get','',{accountId,verifier})).status,404);
  assert.equal((await login(account(),null,{},{accountId})).status,401);
});
