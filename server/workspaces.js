import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export class WorkspaceError extends Error {
  constructor(status, code, reason) {super(reason); this.status=status; this.code=code;}
}
const bad = () => new WorkspaceError(400,'invalid_record','요청한 기록 형식을 확인해 주세요.');
const conflict = () => new WorkspaceError(409,'vault_conflict','다른 기기에서 먼저 저장했습니다. 최신 기록을 다시 확인합니다.');
const busy = () => new WorkspaceError(503,'storage_unavailable','계정 저장소에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요.');
const directoryKey='naoner/v1/members.json';
const validId=/^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/;
const validTag=/^[a-f0-9]{64}$/;
const validSubject=/^[A-Za-z0-9_-]{43}$/;
const validLabel=label=>typeof label==='string' && Boolean(label.trim()) && label.trim().length<=64 && !/[\u0000-\u001f\u007f]/.test(label);
const maxMembers=64;
const memberLimit=()=>new WorkspaceError(409,'member_limit','지금은 작업실 사용 인원('+maxMembers+'명)이 가득 찼습니다. 자리가 나면 다시 시도해 주세요.');
const maxBytes=3*1024*1024; // Leaves room for base64 and metadata under the Function request/response limit.
const maxTotal=32*1024*1024;
export const requestLimit=4*Math.ceil(maxBytes/3)+2048;

export function publicIdentity(pem) {
  if(typeof pem!=='string' || pem.length>180 || !/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(pem))throw bad();
  let key;
  try{key=createPublicKey(pem);}catch{throw bad();}
  if(key.asymmetricKeyType!=='ed25519')throw bad();
  const der=key.export({type:'spki',format:'der'});
  return {subject:createHash('sha256').update(der).digest('base64url'),publicKey:key.export({type:'spki',format:'pem'})};
}

export const privateBlobs = {
  async read(pathname) {
    const {get}=await import('@vercel/blob');
    // Blob's compressed response has a weak ETag. Conditional writes require the stored object's strong ETag.
    const response=await get(pathname,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}});
    if(!response)return null;
    if(!response.blob?.etag)throw busy();
    return {value:await new Response(response.stream).json(),etag:response.blob.etag};
  },
  async write(pathname,value,expected) {
    if(expected!==null && (typeof expected!=='string'||!expected.length))throw busy();
    const {put,BlobPreconditionFailedError}=await import('@vercel/blob');
    try{
      await put(pathname,JSON.stringify(value),{access:'private',addRandomSuffix:false,allowOverwrite:expected!==null,
        ...(expected===null?{}:{ifMatch:expected}),contentType:'application/json'});
      return true;
    }catch(e){
      if(e instanceof BlobPreconditionFailedError)return false;
      // Concurrent first creation can return the provider's ordinary pathname-exists error.
      if(expected===null && await this.read(pathname))return false;
      throw e;
    }
  },
  async remove(pathname){const {del}=await import('@vercel/blob');await del(pathname);}
};

function bytes(input,limit){
  if(typeof input!=='string')throw bad();
  if(input.length>4*Math.ceil(limit/3))throw new WorkspaceError(413,'record_too_large','계정 백업은 암호화된 프로젝트당 3 MiB까지 지원합니다.');
  const decoded=Buffer.from(input,'base64');
  if(decoded.length>limit || decoded.toString('base64')!==input)throw bad();
  return decoded;
}
function ciphertext(body) {
  const {id,revision,iv,data,base}=body;
  if(!Number.isSafeInteger(revision)||revision<1||!(base===null||typeof base==='string'&&validTag.test(base)))throw bad();
  const nonce=bytes(iv,12), encrypted=bytes(data,body.deleted===true?512:maxBytes);
  if(nonce.length!==12 || encrypted.length<=16)throw bad();
  const tag=createHash('sha256').update(nonce).update(encrypted).digest('hex');
  return {record:{id,revision,tag,iv,data,...(body.deleted===true?{deleted:true}:{})},size:encrypted.length};
}
const meta=({id,revision,tag,deleted})=>({id,revision,tag,...(deleted?{deleted:true}:{})});
export function newWorkspaces(blobs, ownerSubject) {
  const newDirectory=()=>({ownerBackup:true,members:[]});
  const readDirectory=async()=> (await blobs.read(directoryKey))?.value || newDirectory();
  async function change(pathname,fallback,edit) {
    for(let attempt=0;attempt<6;attempt++){
      const snapshot=await blobs.read(pathname);
      const value=snapshot?.value || fallback();
      const changed=edit(value);
      if(!changed || await blobs.write(pathname,value,snapshot?.etag ?? null))return value;
    }
    throw busy();
  }
  async function member(subject) {
    if(!validSubject.test(subject))return null;
    return (await readDirectory()).members.find(m=>m.subject===subject) || null;
  }
  function backupAllowed(subject,dir) {
    return subject===ownerSubject ? dir.ownerBackup : dir.members.some(m=>m.subject===subject);
  }
  async function status(subject,includeMembers=false,directory) {
    const dir=directory || await readDirectory();
    const isOwner=subject===ownerSubject, enabled=backupAllowed(subject,dir);
    if(!isOwner&&!enabled)throw new WorkspaceError(403,'membership_required','사용 권한을 확인해 주세요.');
    return {authenticated:true,subject,role:isOwner?'owner':'guest',isOwner,installationId:subject,backupEnabled:enabled,
      cloudEnabled:enabled,cloudAvailable:true,...(isOwner&&includeMembers?{members:dir.members.map(({subject,label,createdAt})=>({subject,label,createdAt})),joinCode:dir.joinCode||null,
        openJoin:dir.openJoin!==false,memberLimit:maxMembers}:{})};
  }
  const open=async()=>(await readDirectory()).openJoin!==false;
  // A signed launcher enrolls its own public key: freely while the studio is open to everyone, otherwise with the
  // current invitation link. The owner can still remove it.
  async function join(publicKey,code,label) {
    const guest=publicIdentity(publicKey);
    if(guest.subject===ownerSubject)return false;
    const given=typeof code==='string'&&validSubject.test(code)?Buffer.from(code):null;
    let accepted=false;
    await change(directoryKey,newDirectory,current=>{
      const expected=Buffer.from(String(current.joinCode||''));
      const linked=Boolean(given)&&expected.length===given.length&&timingSafeEqual(expected,given);
      accepted=linked||current.openJoin!==false;
      if(!accepted||current.members.some(m=>m.subject===guest.subject))return false;
      if(current.members.length>=maxMembers)throw memberLimit();
      current.members.push({...guest,label:validLabel(label)?label.trim():linked?'초대 링크로 가입':'초대 없이 가입',createdAt:Date.now(),via:linked?'link':'open'});return true;
    });
    return accepted;
  }
  async function account(subject,action,body) {
    if(body.expectedSubject!==undefined&&body.expectedSubject!==subject || action==='backup'&&body.expectedSubject!==subject)throw new WorkspaceError(409,'workspace_changed','다른 사용자가 로그인했습니다. 새로고침해 주세요.');
    if(action==='status')return status(subject,true);
    if(subject!==ownerSubject)throw new WorkspaceError(403,'owner_required','스튜디오 소유자만 변경할 수 있습니다.');
    const dir=await change(directoryKey,newDirectory,current=>{
      if(action==='backup'){
        if(typeof body.enabled!=='boolean')throw bad();
        if(current.ownerBackup===body.enabled)return false;
        current.ownerBackup=body.enabled;return true;
      }
      if(action==='open'){
        // Open is the default, so only the closed state is stored.
        if(typeof body.enabled!=='boolean')throw bad();
        if((current.openJoin!==false)===body.enabled)return false;
        if(body.enabled)delete current.openJoin;else current.openJoin=false;
        return true;
      }
      if(action==='link'){
        if(typeof body.enabled!=='boolean')throw bad();
        if(!body.enabled&&!current.joinCode)return false;
        // Turning the link on always issues a new code, so an older link stops working.
        if(body.enabled)current.joinCode=randomBytes(32).toString('base64url');else delete current.joinCode;
        return true;
      }
      if(action==='invite'){
        const guest=publicIdentity(body.publicKey);
        if(guest.subject===ownerSubject || !validLabel(body.label))throw bad();
        if(current.members.some(m=>m.subject===guest.subject))return false;
        if(current.members.length>=maxMembers)throw memberLimit();
        current.members.push({...guest,label:body.label.trim(),createdAt:Date.now()});return true;
      }
      if(action==='remove'){
        if(typeof body.subject!=='string'||!validSubject.test(body.subject)||body.subject===ownerSubject)throw bad();
        const index=current.members.findIndex(m=>m.subject===body.subject);
        if(index<0)return false;
        current.members.splice(index,1);return true;
      }
      throw bad();
    });
    return status(subject,true,dir);
  }
  async function vault(subject,action,body) {
    if(body.expectedSubject!==subject)throw new WorkspaceError(409,'workspace_changed','다른 사용자가 로그인했습니다. 새로고침해 주세요.');
    const enabled=backupAllowed(subject,await readDirectory());
    if(!enabled&&!(subject===ownerSubject&&(action==='usage'||action==='put'&&body.deleted===true)))throw new WorkspaceError(403,'backup_disabled','계정 백업을 켜 주세요.');
    const root='naoner/v1/vault/'+subject+'/', catalog=root+'catalog.json';
    const index=async()=>(await blobs.read(catalog))?.value || {records:{}};
    if(action==='usage'){
      const records=Object.values((await index()).records).filter(row=>!row.deleted).map(({id,size})=>({id,bytes:size}));
      return {records,bytes:records.reduce((n,row)=>n+row.bytes,0),limit:maxTotal,perProjectLimit:maxBytes};
    }
    async function finishRemoval(entry){
      if(!entry?.deleted||!entry.retire)return;
      await blobs.remove(root+entry.retire);
      await change(catalog,()=>({records:{}}),doc=>{
        if(doc.records[entry.id]?.retire!==entry.retire)return false;
        delete doc.records[entry.id].retire;return true;
      });
    }
    if(action==='list'){
      const records=Object.values((await index()).records);
      for(const entry of records)if(entry.retire)await finishRemoval(entry);
      return {records:records.map(meta)};
    }
    if(typeof body.id!=='string' || !validId.test(body.id))throw bad();
    const id=body.id;
    if(action==='get'){
      if(body.known!==undefined && (typeof body.known!=='string'||!validTag.test(body.known)))throw bad();
      for(let attempt=0;attempt<3;attempt++){
        const entry=(await index()).records[id];
        if(!entry)throw new WorkspaceError(404,'record_missing','프로젝트 백업을 찾지 못했습니다.');
        const payload=await blobs.read(root+entry.object);
        if(payload)return {record:payload.value,containsKnown:entry.tag===body.known||entry.ancestry.includes(body.known)};
        // A concurrent save can replace the head and retire its former payload between the two reads.
      }
      throw busy();
    }
    if(action!=='put')throw bad();
    const {record,size}=ciphertext(body);
    const object='data/'+randomUUID()+'.json';
    let confirmed=record;
    function canUpdate(records) {
      const previous=records[id];
      if(previous?.deleted){if(!record.deleted)throw conflict();confirmed=previous;return false;}
      // Keep a deletion marker even if an offline device has never uploaded its copy.
      if(previous?.tag===record.tag && previous.revision===record.revision)return false;
      if(!record.deleted&&((previous?.tag??null)!==body.base || previous&&previous.revision>=record.revision || previous?.tag===record.tag))throw conflict();
      if(!record.deleted&&(!previous&&Object.values(records).filter(r=>!r.deleted).length>=128 || Object.values(records).reduce((sum,r)=>sum+(r.deleted?0:r.size),0)-(previous?.size||0)+size>maxTotal))
        throw new WorkspaceError(413,'account_storage_limit','계정의 프로젝트 백업 한도에 도달했습니다.');
      return true;
    }
    if(!canUpdate((await index()).records)){await finishRemoval(confirmed);return {record:meta(confirmed)};}
    if(!await blobs.write(root+object,record,null))throw busy();
    let retired;
    try{
      await change(catalog,()=>({records:{}}),doc=>{
        if(!canUpdate(doc.records)){retired=doc.records[id].object===object?null:object;return false;}
        const prev=doc.records[id];
        retired=prev?.object;
        doc.records[id]={...meta(record),size,object,ancestry:prev&&!record.deleted?[...prev.ancestry,prev.tag].slice(-256):[]};
        if(record.deleted&&retired)doc.records[id].retire=retired;
        return true;
      });
    }catch(e){
      // A definite validation/CAS failure did not publish this unique payload. Ambiguous transport failures can have succeeded.
      if(e instanceof WorkspaceError)await blobs.remove(root+object).catch(()=>{});
      throw e;
    }
    if(record.deleted){
      if(retired===object)await blobs.remove(root+object);
      await finishRemoval((await index()).records[id]);
    }else if(retired)await blobs.remove(root+retired).catch(()=>{});
    return {record:meta(confirmed)};
  }
  // A workspace password lets another device of the same Codex account fetch the installation key.
  // The launcher encrypts that key; this server stores the ciphertext and a hash of the password-derived verifier.
  const keyPath=id=>'naoner/v1/keys/'+id+'.json';
  const token=(value,min,max)=>typeof value==='string'&&value.length>=min&&value.length<=max&&/^[A-Za-z0-9_-]+$/.test(value);
  const digest=value=>createHash('sha256').update('naoner/workspace-key/v1\0').update(value).digest();
  async function keyHolder(accountId) {
    if(typeof accountId!=='string'||!validSubject.test(accountId))return null;
    const doc=(await blobs.read(keyPath(accountId)))?.value;
    if(!doc?.subject||(doc.subject!==ownerSubject&&!await member(doc.subject)))return null;
    return doc;
  }
  const keySalt=async accountId=>(await keyHolder(accountId))?.salt||null;
  async function key(subject,action,body) {
    if(typeof body.accountId!=='string'||!validSubject.test(body.accountId))throw bad();
    const path=keyPath(body.accountId);
    if(action==='get'){
      if(!token(body.verifier,43,43))throw bad();
      if(!await keyHolder(body.accountId))throw new WorkspaceError(404,'key_missing','이 계정에 저장된 작업실 암호가 없습니다.');
      let outcome,found;
      await change(path,()=>({}),doc=>{
        const now=Date.now(),recent=(doc.fails||[]).filter(time=>now-time<3600000);
        if(recent.length>=10){outcome='locked';return false;}
        const expected=Buffer.from(String(doc.check||''),'hex'),given=digest(body.verifier);
        if(expected.length===given.length&&timingSafeEqual(expected,given)){
          outcome='ok';found={iv:doc.iv,data:doc.data};
          if(!doc.fails?.length)return false;
          doc.fails=[];return true;
        }
        outcome='wrong';doc.fails=[...recent,now];return true;
      });
      if(outcome==='locked')throw new WorkspaceError(429,'password_locked','암호를 여러 번 틀렸습니다. 한 시간 뒤에 다시 시도해 주세요.');
      if(outcome!=='ok')throw new WorkspaceError(403,'password_wrong','작업실 암호가 맞지 않습니다.');
      return found;
    }
    if(!subject)throw new WorkspaceError(401,'login_required','로그인 후 다시 시도해 주세요.');
    if(body.expectedSubject!==subject)throw new WorkspaceError(409,'workspace_changed','다른 사용자가 로그인했습니다. 새로고침해 주세요.');
    if(action==='status')return {set:(await blobs.read(path))?.value?.subject===subject};
    if(action!=='put'||!token(body.salt,22,22)||!token(body.verifier,43,43)||!token(body.iv,16,16)||!token(body.data,64,2000))throw bad();
    const holder=await keyHolder(body.accountId);
    if(holder&&holder.subject!==subject)throw new WorkspaceError(409,'key_taken','이 계정의 작업실 암호는 다른 기기에서 이미 정했습니다. 그 기기에서 암호를 바꿔 주세요.');
    await change(path,()=>({}),doc=>{
      Object.assign(doc,{subject,salt:body.salt,check:digest(body.verifier).toString('hex'),iv:body.iv,data:body.data,updatedAt:Date.now(),fails:[]});
      return true;
    });
    return {set:true};
  }
  return {member,open,join,keySalt,key,account,vault,status};
}
