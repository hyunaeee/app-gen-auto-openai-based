import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { open, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { StudioError } from './codex.mjs';
import { enroll, getOwner, loadOwnerRecord } from './owner.mjs';
import { vaultRequest } from './vault.mjs';

const maxPlain = 128 * 1024 * 1024;
const aad = Buffer.from('naoner-installation-recovery-v1');
export async function password(prompt){
  if(!process.stdin.isTTY)throw new StudioError(400,'terminal_required','복구 암호는 본인의 터미널에서 입력하세요.');
  const output=new Writable({write(_chunk,_enc,cb){cb();}});
  const rl=createInterface({input:process.stdin,output,terminal:true});
  process.stdout.write(prompt);
  try {return await rl.question('');}
  finally {rl.close();process.stdout.write('\n');}
}
export async function exportWithPassword(root,account,dest){
  const pass=await password('새 복구 암호 (12자 이상): ');
  if(pass!==await password('복구 암호 확인: '))throw new StudioError(400,'passphrase_mismatch','두 암호가 일치하지 않습니다.');
  await exportInstallation(root,account,dest,pass);
  console.log('복구 파일을 저장했습니다.');
}
const large = () => new StudioError(413,'large_backup','복구 파일이 허용 크기를 초과합니다. 설치의 .private 폴더를 별도로 보관하세요.');
function derive(passphrase,salt) {
  if (typeof passphrase !== 'string' || [...passphrase].length < 12 || passphrase.length > 2048) throw new StudioError(400,'weak_passphrase','12자 이상의 복구 암호를 입력하세요.');
  return scryptSync(passphrase,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
}
export async function exportInstallation(root,account,dest,password) {
  const owner=await getOwner(root);
  owner.assertAccount(account);
  const record=JSON.parse(await readFile(join(root,'.private','owner.json'),'utf8'));
  const snapshots=[];
  const {records}=await vaultRequest(root,owner.vaultKey,'list',{});
  let length=0;
  for (const {id} of records) {
    const {record:snapshot}=await vaultRequest(root,owner.vaultKey,'get',{id});
    length+=snapshot.data.length+1024;
    if(length>maxPlain)throw large();
    snapshots.push(snapshot);
  }
  const salt=randomBytes(16), iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',derive(password,salt),iv);
  cipher.setAAD(aad);
  const data=Buffer.concat([cipher.update(JSON.stringify({owner:{fingerprint:record.fingerprint,key:record.key},snapshots}),'utf8'),cipher.final()]);
  // Exclusive creation protects any previous recovery file chosen by the user.
  const file=await open(dest,'wx',0o600);
  try {await file.writeFile(Buffer.concat([aad,salt,iv,cipher.getAuthTag(),data]));await file.sync();}
  finally {await file.close();}
}
export async function readRecovery(src,account,password) {
  if ((await stat(src)).size>maxPlain+8192)throw large();
  const raw=await readFile(src);
  const offset=aad.length;
  if(!raw.subarray(0,offset).equals(aad)||raw.length<=offset+44)throw new StudioError(400,'invalid_backup','나오너 복구 파일을 확인하세요.');
  const key=derive(password,raw.subarray(offset,offset+16));
  let bundle,owner;
  try{
    const cipher=createDecipheriv('aes-256-gcm',key,raw.subarray(offset+16,offset+28));
    cipher.setAAD(aad);cipher.setAuthTag(raw.subarray(offset+28,offset+44));
    bundle=JSON.parse(Buffer.concat([cipher.update(raw.subarray(offset+44)),cipher.final()]));
    owner=loadOwnerRecord(bundle.owner);
    if(!Array.isArray(bundle.snapshots))throw Error();
  }catch{throw new StudioError(400,'invalid_backup','복구 암호 또는 파일을 확인하세요.');}
  owner.assertAccount(account);
  return {bundle,installationId:owner.installationId};
}
export async function restoreInstallation(root,account,bundle) {
  const owner=await enroll(root,account,bundle.owner);
  for(const snapshot of bundle.snapshots){
    try {await vaultRequest(root,owner.vaultKey,'put',{...snapshot,base:null});}
    catch(error){
      // Retain both the current vault and the supplied archive on conflicts.
      if(error.code==='vault_conflict')throw new StudioError(409,'existing_projects','같은 설치에 다른 버전의 프로젝트가 있습니다. 현재 기록과 복구 파일을 모두 보존했습니다.');
      throw error;
    }
  }
  return owner;
}
