import {createCipheriv, createDecipheriv, createHmac, randomBytes} from 'node:crypto';
import {mkdir, readFile, readdir, rename, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from './codex.mjs';

const projectIdPattern = /^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/;
const locks = new Map();

// One launcher owns this directory. Serialize a channel's callbacks so two local
// projects cannot claim the same provider target between reading and saving it.
export async function withDeployState(folder, owner, channel, projectId, operation) {
  if (!['vercel','play'].includes(channel)) {
    throw new StudioError(400,'invalid_deploy_project','배포할 프로젝트를 다시 열어 주세요.');
  }
  return withPrivateState(folder, owner, 'deploy', channel, projectId, operation);
}

export function withDevelopmentRecord(folder, owner, projectId, operation) {
  return withPrivateState(folder, owner, 'development', 'workspace', projectId, operation);
}

async function withPrivateState(folder, owner, namespace, channel, projectId, operation) {
  if (typeof projectId !== 'string' || !projectIdPattern.test(projectId)) {
    if(namespace==='deploy')throw new StudioError(400,'invalid_deploy_project','배포할 프로젝트를 다시 열어 주세요.');
    throw new StudioError(400,'invalid_project','프로젝트 ID를 확인해 주세요.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(owner?.installationId) || !/^[A-Za-z0-9_-]{43}$/.test(owner?.vaultKey)) {
    throw new StudioError(403,'deploy_owner','배포 설정을 열 수 없습니다. 실행기에 다시 연결해 주세요.');
  }
  const dir = join(folder,'.private',namespace,owner.installationId,channel);
  const key = createHmac('sha256',Buffer.from(owner.vaultKey,'base64url')).update('naoner/'+namespace+'/v1/'+channel).digest();
  const context = id => Buffer.from([owner.installationId,channel,id].join('/'));
  const filename = id => join(dir,id+'.bin');
  async function read(id) {
    let data;
    try { data = await readFile(filename(id)); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    try {
      const cipher = createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
      cipher.setAAD(context(id));
      cipher.setAuthTag(data.subarray(12,28));
      return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8'));
    } catch {
      if(namespace==='development')throw new StudioError(500,'development_store_invalid','개발 기록을 열 수 없습니다. 이 PC의 실행기와 소유자 계정을 확인해 주세요.');
      throw new StudioError(500,'deploy_store_invalid','저장한 배포 설정을 열 수 없습니다. 이 PC의 실행기와 소유자 계정을 확인해 주세요.');
    }
  }
  async function save(value) {
    if (value === null) {
      await unlink(filename(projectId)).catch(error => { if (error.code !== 'ENOENT') throw error; });
      return;
    }
    await mkdir(dir,{recursive:true,mode:0o700});
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(context(projectId));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
    const temp = join(dir,randomBytes(16).toString('hex')+'.tmp');
    try {
      await writeFile(temp,Buffer.concat([iv,cipher.getAuthTag(),encrypted]),{flag:'wx',mode:0o600});
      await rename(temp,filename(projectId));
    } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }
  async function readOthers() {
    const files = await readdir(dir).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
    const ids = files.filter(file=>file.endsWith('.bin')).map(file=>file.slice(0,-4)).filter(id=>id!==projectId && projectIdPattern.test(id));
    return Promise.all(ids.map(read));
  }
  // Deploy channels arbitrate provider targets across projects. Development
  // records only share a lock when they update the same project.
  const lockKey = namespace==='development' ? filename(projectId) : dir;
  const previous = locks.get(lockKey) ?? Promise.resolve();
  let release;
  const next = new Promise(resolve => { release = resolve; });
  locks.set(lockKey,next);
  await previous;
  try { return await operation(await read(projectId),save,readOthers); }
  finally { release(); if (locks.get(lockKey) === next) locks.delete(lockKey); }
}
