import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { StudioError } from './codex.mjs';
import { fingerprint, loadOwnerRecord } from './owner.mjs';

// The workspace password never leaves this computer. It yields two values: a secret that
// encrypts the installation key, and a verifier the studio site checks before returning the ciphertext.
const aad=Buffer.from('naoner/workspace-key/v1');
const derive=promisify(scrypt);
const encoded=(value,length)=>typeof value==='string'&&/^[A-Za-z0-9_-]+$/.test(value)&&Buffer.from(value,'base64url').length===length;

async function keys(password,salt) {
  if(typeof password!=='string'||[...password].length<8||password.length>256)throw new StudioError(400,'weak_password','작업실 암호는 8자 이상으로 정해 주세요.');
  const bytes=await derive(password.normalize('NFKC'),salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return {secret:bytes.subarray(0,32),verifier:bytes.subarray(32).toString('base64url')};
}

export async function wrapKey(folder,account,password) {
  const record=JSON.parse(await readFile(join(folder,'.private','owner.json'),'utf8'));
  loadOwnerRecord(record).assertAccount(account);
  const salt=randomBytes(16),iv=randomBytes(12),{secret,verifier}=await keys(password,salt);
  const cipher=createCipheriv('aes-256-gcm',secret,iv);
  cipher.setAAD(aad);
  const data=Buffer.concat([cipher.update(JSON.stringify({fingerprint:record.fingerprint,key:record.key}),'utf8'),cipher.final(),cipher.getAuthTag()]);
  return {accountId:fingerprint(account),salt:salt.toString('base64url'),verifier,iv:iv.toString('base64url'),data:data.toString('base64url')};
}

export async function keyVerifier(password,salt) {
  if(!encoded(salt,16))throw new StudioError(400,'invalid_key','작업실 암호 요청을 다시 시작해 주세요.');
  return (await keys(password,Buffer.from(salt,'base64url'))).verifier;
}

export async function unwrapKey({password,salt,iv,data},account) {
  if(!encoded(salt,16)||!encoded(iv,12)||typeof data!=='string'||data.length>2000||!/^[A-Za-z0-9_-]+$/.test(data))throw new StudioError(400,'invalid_key','작업실 암호 요청을 다시 시작해 주세요.');
  const {secret}=await keys(password,Buffer.from(salt,'base64url')),bytes=Buffer.from(data,'base64url');
  let record;
  try {
    const cipher=createDecipheriv('aes-256-gcm',secret,Buffer.from(iv,'base64url'));
    cipher.setAAD(aad);cipher.setAuthTag(bytes.subarray(-16));
    record=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(0,-16)),cipher.final()]));
    loadOwnerRecord(record);
  } catch {throw new StudioError(403,'password_wrong','작업실 암호가 맞지 않습니다.');}
  loadOwnerRecord(record).assertAccount(account);
  return {fingerprint:record.fingerprint,key:record.key};
}
