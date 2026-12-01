// Requires the local Docker image used by the development runner.
// Run with: node --test tests/development-repair.integration.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDevelopmentScaffold} from '../bridge/development-adapters.mjs';
import {runDevelopmentArchive} from '../bridge/development-runner.mjs';
import {developmentRequest} from '../bridge/development.mjs';

test('restored PDF source is repaired after a real Docker test failure and only its rechecked ZIP can ship', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'mo-repair-'));
  t.after(()=>rm(folder, {recursive:true,force:true}));
  const owner = {installationId:randomBytes(32).toString('base64url'),vaultKey:randomBytes(32).toString('base64url')};
  const projectId = randomUUID();
  const brief = 'PDF 문서를 올리면 질문에 답하고 출처 쪽수를 보여주는 웹앱을 만들어 주세요.';
  const scaffold = await createDevelopmentScaffold({brief,projectType:'fullstack'});
  const path = 'backend/service.py';
  const correct = 'range(0, len(text), 400)', defect = 'range(0, len(text), 0)';
  assert.ok(scaffold.files[path].includes(correct));
  const broken = {...scaffold.files,[path]:scaffold.files[path].replace(correct, defect)};
  const runs = [];
  const options = {
    runner:async (...args)=>{
      const run = await runDevelopmentArchive(...args);
      runs.push(run);
      return run;
    },
    // Only the repair suggestion is deterministic. All checks use the real
    // runner, independent API verifier, stored project versions and ZIP bytes.
    coder:async ({files,diagnostics})=>{
      assert.match(diagnostics, /backend\/service\.py/);
      assert.match(diagnostics, /range\(\) arg 3 must not be zero/);
      assert.equal(files[path],broken[path]);
      return {files:{...files,[path]:files[path].replace(defect,correct)},summary:'PDF 구절을 400자 간격으로 나누도록 수정'};
    },
    planner:()=>{throw Error('Representative PDF scope should use the existing specification');}
  };
  const call=(action,version,fields={})=>developmentRequest(folder,owner,{action,version,projectId,...fields},options);
  await call('plan',0,{brief,projectType:'fullstack'});
  await call('restore',0,{files:broken});
  assert.equal((await call('archive',1)).verified,false);
  await assert.rejects(call('deliver',1),{code:'development_stage'});

  const {development:fixed}=await call('verify',1);
  assert.equal(runs.length,2,JSON.stringify(runs.map(r=>[r.status,r.results.filter(step=>!step.passed)])));
  assert.deepEqual(runs.map(r=>r.status),['failed','passed']);
  const failed=runs[0].results.find(step=>!step.passed);
  const sameCommand=runs[1].results.find(step=>step.stage===failed.stage);
  assert.equal(failed.command,'python -m unittest discover -s tests');
  assert.equal(failed.exitCode,1);
  assert.equal(sameCommand.command,failed.command);
  assert.equal(sameCommand.exitCode,0);
  assert.equal(fixed.version,2);
  assert.equal(fixed.repairAttempts,1);
  assert.equal(fixed.lastPassingVersion,2);
  assert.deepEqual(fixed.history.at(-1).diff.map(change=>change.path),[path]);
  const diff=fixed.history.at(-1).diff[0];
  assert.ok(diff.preview.includes(defect) && diff.preview.includes(correct));
  assert.ok(fixed.events.some(e=>e.id==='repair'&&e.status==='working'&&e.version===1&&e.detail.includes(path)));
  assert.ok(fixed.events.some(e=>e.id==='regression'&&e.status==='passed'&&e.version===2));
  assert.equal(fixed.files[path],scaffold.files[path]);
  assert.equal((await call('archive',2)).verified,false);
  await assert.rejects(call('deliver',1),{code:'workspace_conflict'});

  await call('design',2);
  const {development:released}=await call('deliver',2);
  const archive=await call('archive',2);
  assert.equal(runs.length,3);
  assert.equal(released.verifiedVersion,2);
  assert.equal(archive.verified,true);
  assert.equal(archive.sha256,runs[2].archiveSha256);
  t.diagnostic(JSON.stringify({failure:{command:failed.command,exitCode:failed.exitCode,path},
    diff:diff.preview,regressionExit:sameCommand.exitCode,verifiedVersion:released.verifiedVersion,archiveSha256:archive.sha256}));
});
