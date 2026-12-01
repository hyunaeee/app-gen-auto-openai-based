// Opt in with node --test tests/development-sandbox.integration.mjs
// Requires a local Linux Docker engine with python:3.12-slim-bookworm.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';
import {createDevelopmentArchive, runDevelopmentArchive} from '../bridge/development-runner.mjs';
import {createDevelopmentScaffold} from '../bridge/development-adapters.mjs';

const issueBrief = 'GitHub Issue를 분석하고 관련 코드를 탐색한 뒤 수정안을 생성하고 테스트하는 AI Agent를 만들어줘.';
for (const [projectType, brief] of [['fullstack','PDF RAG 웹앱'], ['agent',issueBrief]]) {
  test('downloadable '+projectType+' ZIP passes independent HTTP fixtures', async t => {
    const scaffold = await createDevelopmentScaffold({projectType,brief});
    if (projectType === 'agent') {
      // Verify the active guest settings, including proxies injected by some Docker clients.
      scaffold.files['tests/test_isolation.py'] = [
        'import os, socket, unittest',
        'from pathlib import Path',
        'class Isolation(unittest.TestCase):',
        ' def test_boundaries(self):',
        '  self.assertEqual(os.getuid(),65534)',
        '  self.assertEqual(set(n for _,n in socket.if_nameindex()),{"lo"})',
        '  self.assertFalse(any(v for k,v in os.environ.items() if k.lower().endswith("_proxy")))',
        '  self.assertFalse({"OPENAI_API_KEY","CODEX_HOME","GITHUB_TOKEN"} & os.environ.keys())',
        '  self.assertFalse(Path("/var/run/docker.sock").exists())',
        '  status=Path("/proc/self/status").read_text()',
        '  self.assertRegex(status,r"NoNewPrivs:\\s+1")',
        '  self.assertRegex(status,r"CapEff:\\s+0+\\b")',
        '  mounts=Path("/proc/mounts").read_text().splitlines()',
        '  for mount in ["/project","/tmp"]:',
        '   fs=next(line.split() for line in mounts if line.split()[1]==mount)',
        '   self.assertEqual(fs[2],"tmpfs");self.assertIn("noexec",fs[3].split(","))',
        '  root=next(line.split() for line in mounts if line.split()[1]=="/")',
        '  self.assertIn("ro",root[3].split(","))',
      ].join('\n');
    }
    const run = await runDevelopmentArchive(createDevelopmentArchive(scaffold.files), {adapterId:scaffold.adapterId});
    t.diagnostic(JSON.stringify({adapterId:run.adapterId, image:run.image, archiveSha256:run.archiveSha256,
      stages:run.results.map(({stage,exitCode,evidenceIds})=>({stage,exitCode,evidenceIds}))}));
    assert.equal(run.status, 'passed', JSON.stringify(run.results.filter(r=>!r.passed)));
    assert.equal(run.results.find(r=>r.stage==='acceptance').evidenceIds.length, 4);
  });
}

test('a green generated test suite cannot attest a service with a missing API', async () => {
  const project = await createDevelopmentScaffold({projectType:'agent',brief:issueBrief});
  project.files['backend/server.py'] = [
    'from http.server import BaseHTTPRequestHandler, HTTPServer',
    'class App(BaseHTTPRequestHandler):',
    ' def do_GET(self):',
    '  self.send_response(200); self.end_headers(); self.wfile.write(b\'{"ok":true}\')',
    'HTTPServer(("127.0.0.1",8000),App).serve_forever()'
  ].join('\n');
  for (const path of Object.keys(project.files)) if (path.startsWith('tests/')) delete project.files[path];
  project.files['tests/test_green.py']='import unittest\nclass AlwaysGreen(unittest.TestCase):\n def test_green(self): self.assertTrue(True)\n';
  const run = await runDevelopmentArchive(createDevelopmentArchive(project.files), {adapterId:project.adapterId});
  assert.equal(run.results.find(r=>r.stage==='functional')?.passed,true,JSON.stringify(run.results));
  assert.equal(run.results.find(r=>r.stage==='acceptance')?.passed,false);
  assert.equal(run.status,'failed');
});

test('cancelling during execution removes this job’s containers', async () => {
  const exec = promisify(execFile), controller = new AbortController();
  const project = await createDevelopmentScaffold({projectType:'agent',brief:issueBrief});
  project.files['backend/install.py'] = '# '+randomUUID()+'\nimport time\ntime.sleep(45)\n';
  const zip = createDevelopmentArchive(project.files);
  const sha = createHash('sha256').update(zip).digest('hex');
  const list = async ()=>(await exec('docker',['ps','-aq','--filter','label=io.naoner.source-sha256='+sha],{timeout:4000,windowsHide:true})).stdout.trim();
  const pending = runDevelopmentArchive(zip,{adapterId:project.adapterId,signal:controller.signal});
  let observed = false;
  try {
    for(let i=0;i<60;i++){
      if(await list()){observed=true;break;}
      await sleep(100);
    }
    if(observed) await sleep(300);
  } finally {
    controller.abort();
    const run = await pending;
    assert.equal(run.status,'cancelled',JSON.stringify(run.results));
  }
  assert.ok(observed, 'test must see a running job before cancelling it');
  assert.equal(await list(),'');
});

for (const [stage, source, diagnostic] of [
  ['lint','def total(): return unknown_count\n', /undefined name/],
  ['typecheck','def total() -> int:\n    return "wrong type"\n', /Incompatible return value/]
]) {
  test('offline '+stage+' detects a source defect before generated code runs', async () => {
    const zip = createDevelopmentArchive({
      'backend/example.py':source,
      'pyflakes.py':'raise Exception("untrusted analyzer import")\n',
      'mypy.ini':'[mypy]\nplugins = backend.example\n'
    });
    const run = await runDevelopmentArchive(zip, {adapterId:'python-web'});
    const failure = run.results.find(row=>!row.passed);
    assert.equal(failure?.stage,stage,JSON.stringify(run.results));
    assert.match(failure.log,diagnostic);
    assert.equal(run.status,'failed');
    assert.ok(!run.results.some(row=>row.stage==='dependency'));
  });
}
