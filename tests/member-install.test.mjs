import test from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {accountRoot,productionOrigin,storageBase} from '../bridge/member.mjs';
import {enroll,getOwner} from '../bridge/owner.mjs';
import {exportInstallation,readRecovery,restoreInstallation} from '../bridge/recovery.mjs';
import {vaultRequest} from '../bridge/vault.mjs';

test('macOS and Windows keep installation data under the signed-in OS user',()=>{
  assert.equal(storageBase('win32','C:\\Users\\member\\AppData\\Local'),'C:\\Users\\member\\AppData\\Local');
  assert.equal(storageBase('darwin',undefined,'/Users/member'),'/Users/member/Library/Application Support');
  assert.throws(()=>storageBase('win32',''),{code:'storage_unavailable'});
  assert.equal(productionOrigin,'https://me-owner.vercel.app');
});

test('invited installations remain independent; portable backup requires both the passphrase and the same ChatGPT account',async t=>{
  const temp=await mkdtemp(join(tmpdir(),'naoner-members-test-'));t.after(()=>rm(temp,{recursive:true,force:true}));
  const a={email:'reader-a@example.invalid',workspaceName:'A'}, b={email:'reader-b@example.invalid',workspaceName:'B'};
  const first=accountRoot(temp,a), second=accountRoot(temp,b);
  const alice=await enroll(first,a),bob=await enroll(second,b);
  assert.notEqual(first,second);assert.notEqual(alice.installationId,bob.installationId);assert.notEqual(alice.vaultKey,bob.vaultKey);
  const id=randomUUID(), iv=randomBytes(12), revision=3;
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(alice.vaultKey,'base64url'),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify({id,revision,brief:'private recovery fixture'})),cipher.final(),cipher.getAuthTag()]).toString('base64');
  await vaultRequest(first,alice.vaultKey,'put',{id,revision,iv:iv.toString('base64'),data,base:null});
  const dest=join(temp,'my-recovery.naoner'),pass='example passphrase for testing';
  await exportInstallation(first,a,dest,pass);
  const encrypted=await readFile(dest);
  assert.equal(encrypted.includes('PRIVATE KEY'),false);assert.equal(encrypted.includes('private recovery fixture'),false);
  await assert.rejects(exportInstallation(first,a,dest,pass),{code:'EEXIST'});
  await assert.rejects(readRecovery(dest,a,'this is incorrect'),{code:'invalid_backup'});
  await assert.rejects(readRecovery(dest,b,pass),{code:'owner_mismatch'});
  const restored=await readRecovery(dest,a,pass),newPC=join(temp,'new-pc');
  await restoreInstallation(newPC,a,restored.bundle);
  await restoreInstallation(newPC,a,restored.bundle);
  assert.equal((await getOwner(newPC)).installationId,alice.installationId);
  assert.equal((await vaultRequest(newPC,alice.vaultKey,'get',{id})).record.data,data);
  await assert.rejects(restoreInstallation(second,a,restored.bundle),{code:'owner_mismatch'});
  assert.equal((await getOwner(second)).installationId,bob.installationId);
});
