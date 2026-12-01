import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes, randomUUID} from 'node:crypto';
import {deleteDevelopmentWorkspace, validateDevelopmentFiles, withDevelopmentWorkspace} from '../bridge/development-workspace.mjs';
import {createDevelopmentArchive,runDevelopmentArchive} from '../bridge/development-runner.mjs';

const account = () => ({installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')});
test('versions survive a reconnect, preserve old files, and reject stale changes', async t => {
  const root = await mkdtemp(join(tmpdir(),'mo-workspace-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const owner = account(), id = randomUUID();
  const open = fn => withDevelopmentWorkspace(root,owner,id,fn);
  const first = {'src/app.py':'one\ntwo\nthree','README.md':'read this'};
  await open(async ws=>{
    assert.equal(ws.head,0);
    assert.equal((await ws.commit(first,{reason:'first'},0)).version,1);
    await ws.saveState({pending:'build'});
  });
  const edits = {'src/app.py':'one\nchanged\nthree','README.md':null};
  await assert.rejects(open(async ws=>{
    await ws.patch({'src/app.py':'interrupted'}, {},1);
    throw Error('interrupted before checkpoint');
  }), /interrupted/);
  const changes = await Promise.allSettled([open(ws=>ws.patch(edits,{},1)),open(ws=>ws.patch({'src/app.py':'stale'}, {},1))]);
  assert.equal(changes[0].status,'fulfilled');
  assert.equal(changes[1].reason.code,'workspace_conflict');
  await open(ws=>{
    assert.equal(ws.state.pending,'build');
    assert.deepEqual({...ws.read(1)},first);
    assert.deepEqual({...ws.read(2)},{'src/app.py':'one\nchanged\nthree'});
    assert.equal(ws.history[1].diff[1].preview,'-two\n+changed');
    assert.equal(ws.history[1].diff[1].line,2);
  });
  const persisted = await readFile(join(root,'.private','development',owner.installationId,'workspace',id+'.bin'));
  assert.ok(!persisted.includes('one\nchanged'));
  assert.ok(!persisted.includes('README.md'));
  await withDevelopmentWorkspace(root,account(),id,ws=>assert.equal(ws.head,0));
  await assert.rejects(withDevelopmentWorkspace(root,{...owner,vaultKey:account().vaultKey},id,()=>{}), {code:'development_store_invalid'});
  await deleteDevelopmentWorkspace(root,owner,id);
  await open(ws=>assert.equal(ws.head,0));
});

test('workspace and ZIP share portable path, quota and credential checks', () => {
  for (const path of ['../other','C:/files','a\\b','a/.env.local','docs/.git/config','aux.txt','doc.','private.pem','db.sqlite','node_modules/a']) {
    assert.throws(()=>createDevelopmentArchive({[path]:'content'}),{code:'invalid_project_files'});
  }
  for (const files of [{'a':'file','a/b':'nested'},{'Source/a':'one','source/b':'two'},{'code.py':'x'.repeat(2*1024*1024)}]) {
    assert.throws(()=>validateDevelopmentFiles(files),{code:'invalid_project_files'});
  }
  assert.throws(()=>validateDevelopmentFiles({'x.py':'sk-proj-'+'A'.repeat(35)}),{code:'artifact_credential'});
  assert.throws(()=>validateDevelopmentFiles({'.env.example':'APP_PASSWORD=actual-private-password'}),{code:'artifact_credential'});
  const one = createDevelopmentArchive({'가/나.py':'안녕','.env.example':'OPENAI_API_KEY='});
  const two = createDevelopmentArchive({'.env.example':'OPENAI_API_KEY=','가/나.py':'안녕'});
  assert.deepEqual(one,two);
});

test('unsupported profiles and cancellation cannot run generated commands on the host', async () => {
  const zip = createDevelopmentArchive({'a':'b'});
  await assert.rejects(runDevelopmentArchive(zip,{adapterId:'custom'}),{code:'development_profile'});
  const run = await runDevelopmentArchive(zip,{adapterId:'python-web',signal:AbortSignal.abort()});
  assert.equal(run.status,'cancelled');
  assert.equal(run.results[0].reason,'cancelled');
  assert.equal(run.results[0].exitCode,null);
});

test('a remote Docker endpoint never receives project bytes or appears in the receipt', async () => {
  const old = process.env.DOCKER_HOST;
  try {
    process.env.DOCKER_HOST = 'tcp://example.invalid:2375';
    const run = await runDevelopmentArchive(createDevelopmentArchive({'a':'b'}),{adapterId:'python-web'});
    assert.equal(run.status,'unavailable');
    assert.deepEqual(run.results.map(row=>row.stage),['engine']);
    assert.equal(run.results[0].reason,'local_engine_required');
    assert.ok(!JSON.stringify(run).includes('example.invalid'));
  } finally {
    if (old === undefined) delete process.env.DOCKER_HOST;
    else process.env.DOCKER_HOST = old;
  }
});
