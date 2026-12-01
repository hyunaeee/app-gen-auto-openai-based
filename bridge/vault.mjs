import { createDecipheriv, createHash, randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { StudioError } from './codex.mjs';

// Use a separate sequence for each installation backup. Legacy browser revisions may start above 1.
const idPattern = /^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/;
const filePattern = /^([1-9][0-9]{0,12})\.json$/;
const ciphertextLimit = 8 * 1024 * 1024;
export const vaultBodyLimit = 4 * Math.ceil(ciphertextLimit / 3) + 1024;
const invalid = () => new StudioError(400,'invalid_record','프로젝트의 암호화 기록을 확인할 수 없습니다.');
const conflict = () => new StudioError(409,'vault_conflict','다른 브라우저가 먼저 저장했습니다. 두 기록을 다시 확인합니다.');

function requireId(id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw invalid();
}
function bytes(value, max) {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(max / 3)) throw invalid();
  const result = Buffer.from(value, 'base64');
  if (result.length > max || result.toString('base64') !== value) throw invalid();
  return result;
}
function envelope(input, key) {
  const {id,revision} = input;
  requireId(id);
  if (!Number.isSafeInteger(revision) || revision < 1) throw invalid();
  const iv = bytes(input.iv,12), data = bytes(input.data,ciphertextLimit);
  if (iv.length !== 12 || data.length <= 16) throw invalid();
  // Authenticate legacy envelopes before writing. No plaintext fields are persisted.
  let deleted=false;
  try {
    const decipher = createDecipheriv('aes-256-gcm',Buffer.from(key,'base64url'),iv);
    decipher.setAuthTag(data.subarray(-16));
    const p = JSON.parse(Buffer.concat([decipher.update(data.subarray(0,-16)),decipher.final()]).toString('utf8'));
    if (p.id !== id || p.revision !== revision || typeof p.brief !== 'string') throw invalid();
    deleted=p.deleted===true;
    if(input.deleted===true&&!deleted)throw invalid();
  } catch { throw invalid(); }
  const tag = createHash('sha256').update(iv).update(data).digest('hex');
  return {id,revision,tag,iv:input.iv,data:input.data,...(deleted?{deleted:true}:{})};
}
function metadata(record) {
  const {id,revision,tag} = record;
  return {id,revision,tag,...(record.deleted?{deleted:true}:{})};
}
async function entries(path, options) {
  try { return await readdir(path,options); }
  catch (err) { if (err.code === 'ENOENT') return []; throw err; }
}
async function head(folder) {
  for(;;){
    const versions=(await entries(folder)).filter(f=>filePattern.test(f)).map(f=>Number.parseInt(f,10));
    const sequence=versions.reduce((max,n)=>Math.max(max,n),0);
    if(!sequence)return {sequence,record:null};
    try{return {sequence,record:JSON.parse(await readFile(join(folder,sequence+'.json'),'utf8'))};}
    catch(error){if(error.code!=='ENOENT')throw error;} // A deletion may have just retired the old head.
  }
}
async function retireVersions(folder,sequence){
  const retired=(await entries(folder)).filter(name=>filePattern.test(name)&&Number.parseInt(name,10)<sequence);
  await Promise.all(retired.map(name=>unlink(join(folder,name)).catch(error=>{if(error.code!=='ENOENT')throw error;})));
}
export async function isVaultProjectDeleted(root,id){
  requireId(id);
  return (await head(join(root,'.private','project-vault',id))).record?.deleted===true;
}
export async function vaultRequest(root, key, action, body) {
  const vault = join(root,'.private','project-vault');
  if(action==='usage'){
    const records=[];
    for(const dir of await entries(vault,{withFileTypes:true})){
      if(!dir.isDirectory()||!idPattern.test(dir.name))continue;
      const path=join(vault,dir.name);
      let bytes=0,versions=0;
      for(const file of await entries(path,{withFileTypes:true})){
        if(!file.isFile()||!filePattern.test(file.name))continue;
        try{bytes+=(await stat(join(path,file.name))).size;versions++;}
        catch(e){if(e.code!=='ENOENT')throw e;}
      }
      records.push({id:dir.name,bytes,versions});
    }
    return {directory:vault,records,bytes:records.reduce((sum,row)=>sum+row.bytes,0)};
  }
  if (action === 'list') {
    const records = [];
    for (const folder of await entries(vault,{withFileTypes:true})) {
      if (!folder.isDirectory() || !idPattern.test(folder.name)) continue;
      const dir=join(vault,folder.name),{record,sequence}=await head(dir);
      if (record) {
        if(record.deleted)await retireVersions(dir,sequence);
        records.push(metadata(record));
      }
    }
    return {records};
  }
  requireId(body.id);
  const folder = join(vault,body.id);
  const {sequence,record} = await head(folder);
  if (action === 'get') {
    if (!record) throw new StudioError(404,'record_missing','프로젝트 백업을 찾지 못했습니다.');
    let containsKnown = false;
    if (body.known !== undefined) {
      if (typeof body.known !== 'string' || !/^[a-f0-9]{64}$/.test(body.known)) throw invalid();
      containsKnown = record.tag === body.known;
      for (let slot = sequence-1; slot > 0 && !containsKnown&&!record.deleted; slot--) {
        let older;
        try{older=JSON.parse(await readFile(join(folder,slot+'.json'),'utf8'));}
        catch(error){if(error.code==='ENOENT')break;throw error;}
        containsKnown = older.tag === body.known;
      }
    }
    return {record,containsKnown};
  }
  if (action !== 'put') throw invalid();
  if (body.base !== null && (typeof body.base !== 'string' || !/^[a-f0-9]{64}$/.test(body.base))) throw invalid();
  const next = envelope(body,key);
  if(record?.deleted){
    if(!next.deleted)throw conflict();
    await retireVersions(folder,sequence);
    return {record:metadata(record)};
  }
  if (record?.tag === next.tag && !next.deleted) return {record:metadata(record)};
  if (!next.deleted && ((record?.tag ?? null) !== body.base || (record && record.revision >= next.revision))) throw conflict();
  await mkdir(folder,{recursive:true,mode:0o700});
  const temporary = join(folder,randomUUID()+'.tmp');
  const file = await open(temporary,'wx',0o600);
  try {
    try { await file.writeFile(JSON.stringify(next)); await file.sync(); }
    finally { await file.close(); }
    // link() atomically publishes only if the immutable next slot is still free.
    try { await link(temporary,join(folder,(sequence+1)+'.json')); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const latest = (await head(folder)).record;
      if (latest?.tag !== next.tag) throw conflict();
    }
  } finally { await unlink(temporary); }
  if(next.deleted)await retireVersions(folder,sequence+1);
  else{
    const latest=await head(folder);
    if(latest.record?.deleted){await retireVersions(folder,latest.sequence);throw conflict();}
  }
  return {record:metadata(next)};
}
