// Run with node --test tests/development-issue-e2e.mjs. PYTHON can select Python 3.12.
// ISSUE_AGENT_LIVE_GITHUB=1 also reads a public issue; ISSUE_AGENT_CAPTURE=1 saves the browser fixture.
import assert from 'node:assert/strict';
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {chromium} from 'playwright';
import {createDevelopmentScaffold} from '../bridge/development-adapters.mjs';

const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const personalKey = 'sk-browser-fixture';
const githubToken = 'github-fixture';
const fixture = fileURLToPath(new URL('./fixtures/issue-browser-server.py', import.meta.url));
const capture = fileURLToPath(new URL('../docs/images/issue-agent-github.png', import.meta.url));
const run = promisify(execFile);
const pythonEnv = {};
for (const name of ['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG']) {
  if (process.env[name]) pythonEnv[name] = process.env[name];
}

async function generatedApp(t) {
  const {adapterId, files} = await createDevelopmentScaffold({
    projectType: 'agent', brief: 'GitHub Issue를 분석한 뒤 관련 코드의 수정안을 만드는 AI Agent'
  });
  assert.equal(adapterId, 'issue-agent');
  const folder = await mkdtemp(path.join(tmpdir(), 'mo-issue-browser-'));
  t.after(() => rm(folder, {recursive: true, force: true}));
  for (const [name, content] of Object.entries(files)) {
    const dest = path.join(folder, name);
    await mkdir(path.dirname(dest), {recursive: true});
    await writeFile(dest, content);
  }
  return folder;
}

test('generated browser imports GitHub files and uses a per-request model key with simulated transports',
  {timeout: 65000}, async t => {
  const cwd = await generatedApp(t);
  const server = spawn(python, ['-I', '-B', '-X', 'utf8', fixture], {
    cwd, env: pythonEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit']
  });
  const finished = once(server, 'exit');
  const lines = createInterface({input: server.stdout});
  let browser;
  try {
    const [line] = await Promise.race([
      once(lines, 'line'),
      finished.then(([code]) => { throw Error('Fixture server exited before startup: ' + code); })
    ]);
    assert.match(line, /^[1-9]\d*$/);
    const origin = 'http://127.0.0.1:' + line;
    browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
    const page = await browser.newPage({viewport: {width: 1280, height: 900}, locale: 'ko-KR'});
    await page.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (new URL(req.url()).pathname.startsWith('/api/')) requests.push(req);
    });
    await page.goto(origin);
    await page.locator('#issue-url').fill('https://github.com/example/bookshelf/issues/12');
    const importOptions = page.locator('#import-form details > summary');
    await importOptions.click();
    await page.locator('#paths').fill('shelf.py');
    await page.locator('#github-token').fill(githubToken);
    await page.locator('#fetch-button').click();
    await page.locator('#issue-title').filter({hasText: '빈 책장에서 남은 책이 음수로 표시됩니다'}).waitFor();
    assert.match(await page.locator('#issue-body').innerText(), /shelf\.py/);
    assert.match(await page.locator('#commit').innerText(), /7d803b6/);
    assert.equal(await page.locator('#github-token').inputValue(), '');
    await importOptions.click();
    const file = page.locator('#files details').filter({hasText: 'shelf.py'});
    if (!await file.evaluate(el => el.open)) await file.locator('summary').click();
    assert.match(await file.innerText(), /len\(books\) if books else -1/);

    const localRule = page.locator('#analysis details > summary');
    await localRule.click();
    await page.locator('#local-button').click();
    await page.locator('#status').filter({hasText: /Replace/}).waitFor();
    await localRule.click();
    await page.locator('#model').fill('browser-test-model');
    await page.locator('#openai-key').fill(personalKey);
    await page.locator('#model-button').click();
    await page.locator('#patch').filter({hasText: '+    return len(books)'}).waitFor();
    assert.equal(await page.locator('#openai-key').inputValue(), '');
    assert.deepEqual(requests.map(r => new URL(r.url()).pathname), [
      '/api/github-issue', '/api/analyze', '/api/analyze'
    ]);
    const [fetch, local, model] = requests;
    assert.equal(await fetch.headerValue('x-github-token'), githubToken);
    assert.equal(await fetch.headerValue('x-openai-key'), null);
    assert.equal(await local.headerValue('x-openai-key'), null);
    assert.equal(await model.headerValue('x-openai-key'), personalKey);
    assert.equal(await model.headerValue('x-github-token'), null);
    assert.equal(model.postDataJSON().allowModel, true);
    for (const request of requests) {
      assert.ok(![personalKey, githubToken].some(s => (request.postData() || '').includes(s)));
    }
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    if (process.env.ISSUE_AGENT_CAPTURE === '1') {
      await page.screenshot({path: capture, fullPage: true, animations: 'disabled'});
    }
    await page.reload();
    assert.equal(await page.locator('#openai-key').inputValue(), '');
    assert.equal(await page.locator('#github-token').inputValue(), '');
    assert.deepEqual(errors, []);
  } finally {
    lines.close();
    if (browser) await browser.close();
    if (server.exitCode === null) server.kill();
    await finished;
  }
});

test('generated importer reads a public GitHub Issue and two files from its pinned commit',
  {skip: process.env.ISSUE_AGENT_LIVE_GITHUB !== '1', timeout: 60000}, async t => {
  const cwd = await generatedApp(t);
  const script = `
import base64, hashlib, json, os, re, sys
from urllib.request import Request, urlopen
sys.path.insert(0, os.getcwd())
from backend.github_source import fetch_issue_snapshot
url = "https://github.com/pypa/sampleproject/issues/180"
paths = ["tests/test_simple.py", "src/sample/simple.py"]
snapshot = fetch_issue_snapshot(url, paths)
source, issue, files = snapshot["source"], snapshot["issue"], snapshot["files"]
assert source["issueUrl"] == url and source["repository"] == "pypa/sampleproject"
assert re.fullmatch("[0-9a-f]{40}", source["commit"]) and set(files) == set(paths)
assert "tests/test_simple.py" in issue["body"] and "add_one" in files["src/sample/simple.py"]
def read(route):
    request = Request("https://api.github.com/repos/pypa/sampleproject" + route,
                      headers={"User-Agent": "MO-read-only-integration-test"})
    with urlopen(request, timeout=8) as reply:
        return json.load(reply)
remote = read("/issues/180")
assert issue == {"title": remote["title"], "body": remote["body"]}
for path in paths:
    pinned = read("/contents/" + path + "?ref=" + source["commit"])
    assert files[path].encode() == base64.b64decode(pinned["content"])
print(json.dumps({"url": url, "title": issue["title"], "commit": source["commit"],
                  "sha256": {p: hashlib.sha256(text.encode()).hexdigest() for p, text in files.items()}}))
`;
  const {stdout} = await run(python, ['-I', '-B', '-X', 'utf8', '-c', script], {cwd, env: pythonEnv, windowsHide: true});
  t.diagnostic(stdout.trim());
});
