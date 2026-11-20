import { createHash, createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StudioError } from './codex.mjs';

export function fingerprint(account) {
  const identity=[account.email.trim().toLowerCase(),String(account.workspaceName||'').trim()];
  return createHash('sha256').update('little-office/codex-owner/v1\0').update(JSON.stringify(identity)).digest('base64url');
}

export function loadOwnerRecord(record) {
  if(typeof record?.fingerprint!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(record.fingerprint))throw new Error('Invalid owner record');
  const privateKey=createPrivateKey(record.key);
  if(privateKey.asymmetricKeyType!=='ed25519')throw new Error('Invalid owner key');
  const publicPem=createPublicKey(privateKey).export({type:'spki',format:'pem'});
  const installationId=createHash('sha256').update(createPublicKey(privateKey).export({type:'spki',format:'der'})).digest('base64url');
  const vaultKey=createHmac('sha256',privateKey.export({type:'pkcs8',format:'der'})).update('little-office/browser-vault/v1').digest('base64url');
  return {publicPem,installationId,vaultKey,assertAccount(account) {
    if(fingerprint(account)!==record.fingerprint) throw new StudioError(403,'owner_mismatch','현재 Codex 계정 또는 워크스페이스가 이 설치의 소유자와 다릅니다.');
  },assertion(aud,nonce) {
    const iat=Math.floor(Date.now()/1000);
    const claims=Buffer.from(JSON.stringify({aud,purpose:'little-office-session',sub:installationId,nonce,iat,exp:iat+7200})).toString('base64url');
    return claims+'.'+sign(null,Buffer.from(claims,'ascii'),privateKey).toString('base64url');
  }};
}

export async function getOwner(root) {
  let data;
  try{data=await readFile(join(root,'.private','owner.json'),'utf8');}
  catch(error){if(error.code==='ENOENT')throw new StudioError(503,'not_enrolled','이 PC의 터미널에서 node bridge/run.mjs --init 명령으로 소유자를 먼저 등록하세요.');throw error;}
  return loadOwnerRecord(JSON.parse(data));
}

function nicknameFile(root,owner) {
  return join(root,'.private','nickname-'+owner.installationId+'.txt');
}
function validNickname(name) {
  return typeof name==='string' && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(name) && [...name.trim()].length<=40;
}
export async function readNickname(root,owner) {
  try {
    const name=await readFile(nicknameFile(root,owner),'utf8');
    return validNickname(name)?name.trim():'';
  } catch(error) {if(error.code==='ENOENT')return '';throw error;}
}
export async function saveNickname(root,owner,value) {
  if(!validNickname(value))throw new StudioError(400,'invalid_nickname','작업실 닉네임은 줄바꿈 없이 40자까지 입력해 주세요.');
  const name=value.trim(),file=nicknameFile(root,owner);
  const temp=file+'.'+randomBytes(12).toString('hex')+'.tmp';
  try {
    await writeFile(temp,name,{flag:'wx',mode:0o600});
    await rename(temp,file);
  } finally {await unlink(temp).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  return name;
}

export async function enroll(root,account,recovery) {
  const restored=recovery&&loadOwnerRecord(recovery);
  restored?.assertAccount(account);
  const local=join(root,'.private');
  await mkdir(local,{recursive:true,mode:0o700});
  let owner;
  try{owner=await getOwner(root);}catch(error){
    if(error.code!=='not_enrolled')throw error;
    const record=recovery?{fingerprint:recovery.fingerprint,key:recovery.key}:{fingerprint:fingerprint(account),key:generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'})};
    const temp=join(local,'owner-'+randomBytes(12).toString('hex')+'.tmp');
    await writeFile(temp,JSON.stringify(record),{flag:'wx',mode:0o600});
    try {await link(temp,join(local,'owner.json'));}
    catch(error2){if(error2.code!=='EEXIST')throw error2;}
    finally{await unlink(temp);}
    owner=await getOwner(root);
  }
  owner.assertAccount(account);
  if(restored && restored.installationId!==owner.installationId)throw new StudioError(409,'installation_exists','이 위치에 다른 설치의 작업이 있습니다. 기존 설치를 보존했습니다.');
  const configDir=join(root,'config');
  await mkdir(configDir,{recursive:true});
  const publicFile=join(configDir,'owner-public.pem');
  const temporaryPublic=publicFile+'.'+randomBytes(8).toString('hex')+'.tmp';
  await writeFile(temporaryPublic,owner.publicPem,{flag:'wx'});
  await rename(temporaryPublic,publicFile);
  return owner;
}

export async function allowedOrigins(root) {
  const values=new Set(['http://127.0.0.1:4318']);
  let file;
  try{file=await readFile(join(root,'.private','origin.txt'),'utf8');}
  catch(error){if(error.code==='ENOENT')return values;throw error;}
  const configured=file.trim();
  if(!configured) return values;
  const url=new URL(configured);
  if(url.protocol!=='https:'||url.origin!==configured||url.username||url.password) throw new StudioError(503,'invalid_origin','origin.txt에는 경로 없이 정확한 HTTPS 운영 주소 하나를 입력하세요.');
  values.add(url.origin);
  return values;
}
