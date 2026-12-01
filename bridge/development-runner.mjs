import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { StudioError } from './codex.mjs';
import { validateDevelopmentFiles } from './development-workspace.mjs';
import checkerHashes from './development-checks/tools.json' with {type:'json'};

// A reproducible ZIP (stored entries, UTF-8 filenames, 1980-01-01) is both
// the download and the sole source of files for both clean environments.
const crcTable = Array.from({length: 256}, (_, index) => {
  let crc = index;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

export function createDevelopmentArchive(files) {
  validateDevelopmentFiles(files);
  const body = [], directory = [];
  let offset = 0, centralSize = 0;
  for (const path of Object.keys(files).sort()) {
    const name = Buffer.from(path), content = Buffer.from(files[path]);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(0x800, 2);
    fields.writeUInt16LE(33, 8);
    fields.writeUInt32LE(crc32(content), 10);
    fields.writeUInt32LE(content.length, 14);
    fields.writeUInt32LE(content.length, 18);
    fields.writeUInt16LE(name.length, 22);
    const header = Buffer.alloc(4);
    header.writeUInt32LE(0x04034b50);
    body.push(header, fields, name, content);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    fields.copy(central, 6);
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    centralSize += central.length + name.length;
    offset += header.length + fields.length + name.length + content.length;
  }
  const end = Buffer.alloc(22), count = directory.length / 2;
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, ...directory, end]);
}

const imageTag = 'python:3.12-slim-bookworm';
const evidence = new Map([
  ['pdf-rag', ['pdf-upload', 'pdf-citation', 'pdf-missing', 'pdf-access']],
  ['issue-agent', ['issue-input', 'issue-patch', 'issue-regression', 'issue-readonly']],
  ['python-web', ['health']], ['python-agent', ['health']]
]);
const healthProbe = [
  'import json,time,urllib.request',
  'for attempt in range(40):',
  ' try:',
  '  with urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=1) as r:',
  '   assert r.status==200 and json.loads(r.read(1000)).get("ok") is True',
  '  break',
  ' except (OSError, AssertionError, ValueError):',
  '  if attempt==39: raise',
  '  time.sleep(.15)',
  'print(json.dumps({"passed":["health"]}))'
].join('\n');
const extractZip = [
  'import io,sys,zipfile',
  'with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read(5*1024*1024))) as z:',
  ' assert len(z.infolist())<=256 and sum(i.file_size for i in z.infolist())<=4*1024*1024',
  ' assert all(i.compress_type==zipfile.ZIP_STORED for i in z.infolist())',
  ' z.extractall("/project")'
].join('\n');
const extractTools = [
  'import io,sys,zipfile',
  'while header:=sys.stdin.buffer.read(4):',
  ' size=int.from_bytes(header, "big"); data=sys.stdin.buffer.read(size)',
  ' assert len(data)==size',
  ' with zipfile.ZipFile(io.BytesIO(data)) as wheel: wheel.extractall("/tmp/mo-checkers")'
].join('\n');
async function checkerInput() {
  const chunks = [];
  for (const [filename, digest] of Object.entries(checkerHashes)) {
    const wheel = await readFile(new URL('./development-checks/'+filename, import.meta.url));
    if (createHash('sha256').update(wheel).digest('hex') !== digest) throw new StudioError(503, 'checker_integrity', '정적 검사 파일이 손상되었습니다. 개인 실행기를 다시 받아 주세요.');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(wheel.length);
    chunks.push(length, wheel);
  }
  return Buffer.concat(chunks);
}
const limits = [
  '--pull=never', '--rm', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
  '--user=65534:65534', '--cpus=0.75', '--memory=256m', '--memory-swap=256m', '--pids-limit=64',
  '--ulimit=nofile=256:256', '--ipc=none', '--log-driver=none', '--init',
  '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=32m,uid=65534,gid=65534,mode=0700',
  '--env=HOME=/tmp', '--env=PYTHONNOUSERSITE=1', '--env=PIP_CONFIG_FILE=/dev/null',
  '--env=PIP_NO_INDEX=1', '--env=PIP_DISABLE_PIP_VERSION_CHECK=1'
];
// Docker clients may set proxy variables from their local config.
for (const key of ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','FTP_PROXY']) {
  limits.push('--env='+key+'=', '--env='+key.toLowerCase()+'=');
}

function docker(args, {input, signal, endpoint, timeout = 25_000} = {}) {
  const started = Date.now();
  if (signal?.aborted) return Promise.resolve({exitCode: null, log: '', durationMs: 0, stopped: 'cancelled'});
  return new Promise(resolve => {
    const env = {...process.env};
    // The initial context lookup is metadata-only. Pin all later operations,
    // including cleanup, to its local pipe/socket even if the context changes.
    if (endpoint) {
      for (const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) delete env[key];
      args = ['--host', endpoint, ...args];
    }
    const child = spawn('docker', args, {env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    let stdout = Buffer.alloc(0), stderr = Buffer.alloc(0), stopped;
    const tail = (previous, next) => Buffer.concat([previous, next]).subarray(-12_000);
    child.stdout.on('data', data => { stdout = tail(stdout, data); });
    child.stderr.on('data', data => { stderr = tail(stderr, data); });
    const stop = reason => { stopped = reason; child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop('timeout'), timeout);
    const abort = () => stop('cancelled');
    signal?.addEventListener('abort', abort, {once: true});
    child.stdin.on('error', () => {}); // A rejected exec can close stdin early.
    child.stdin.end(input);
    let spawnError;
    child.once('error', error => { spawnError = error; });
    child.once('close', code => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      const raw = [stdout.toString(), stderr.toString(), spawnError?.code].filter(Boolean).join('\n');
      const log = globalThis.OfficeArtifactSecurity.redact(raw).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(-12_000);
      resolve({exitCode: code, log, durationMs: Date.now() - started, ...(stopped ? {stopped} : {})});
    });
  });
}

export async function runDevelopmentArchive(archive, {adapterId, signal} = {}) {
  const expected = evidence.get(adapterId);
  if (!expected || !Buffer.isBuffer(archive) || archive.length > 5 * 1024 * 1024) {
    throw new StudioError(400, 'development_profile', '이 실행기에서 검증할 수 있는 프로젝트 유형과 ZIP 파일을 확인해 주세요.');
  }
  const verifier = expected.length === 1 ? healthProbe :
    await readFile(new URL('./development-checks/'+adapterId+'.py', import.meta.url), 'utf8');
  const results = [], startedAt = new Date().toISOString();
  const archiveSha256 = createHash('sha256').update(archive).digest('hex');
  const name = 'naoner-'+randomUUID();
  const sourceLabel = '--label=io.naoner.source-sha256='+archiveSha256;
  const cleanup = new Set();
  const deadline = AbortSignal.timeout(150_000);
  const stopSignal = signal ? AbortSignal.any([deadline, signal]) : deadline;
  let status = 'passed', image, endpoint;

  async function step(stage, command, args, options, verify) {
    const run = await docker(args, {endpoint, signal: stopSignal, ...options});
    const passed = run.exitCode === 0 && !run.stopped && (!verify || verify(run.log));
    const item = {stage, command, passed, ...run};
    if (!passed) {
      status = signal?.aborted ? 'cancelled' : ['sandbox', 'image'].includes(stage) && !deadline.aborted ? 'unavailable' : 'failed';
      item.reason = signal?.aborted ? 'cancelled' : deadline.aborted || run.stopped === 'timeout' ? 'timeout' :
        run.exitCode === 0 ? 'unexpected_output' : 'command_failed';
    }
    results.push(item);
    return passed;
  }
  async function workspace(container, stage) {
    cleanup.add(container);
    if (!await step(stage, 'docker run (isolated tmpfs)', [
      'run', '-d', ...limits, sourceLabel, '--name', container, '--network=none',
      '--tmpfs=/project:rw,noexec,nosuid,nodev,size=96m,uid=65534,gid=65534,mode=0700',
      '--workdir=/project', '--entrypoint=python', image, '-I', '-c', 'import time; time.sleep(160)'
    ])) return false;
    return step('extract', 'extract delivery ZIP', ['exec', '-i', container, 'python', '-I', '-c', extractZip], {input: archive});
  }
  const install = (container, stage) => step(stage, 'python -m backend.install', ['exec', container, 'python', '-m', 'backend.install']);
  async function probe(container, stage, script, criteria) {
    const observer = name+'-'+stage;
    cleanup.add(observer);
    const passed = await step(stage, 'isolated HTTP verifier', [
      'run', '-i', ...limits, sourceLabel, '--name', observer, '--network=container:'+container, '--entrypoint=python', image, '-I', '-'
    ], {input: script}, log => {
      try {
        const receipt = JSON.parse(log.trim().split('\n').at(-1)).passed;
        return Array.isArray(receipt) && receipt.length === criteria.length && criteria.every(id => receipt.includes(id));
      } catch { return false; }
    });
    if (passed) results.at(-1).evidenceIds = [...criteria];
    return passed;
  }
  try {
    const local = process.env.DOCKER_HOST
      ? {exitCode: 0, durationMs: 0, log: process.env.DOCKER_HOST}
      : await docker(['context','inspect','--format','{{(index .Endpoints "docker").Host}}'], {signal:stopSignal});
    const candidate = local.log;
    const localPipe = /^npipe:\/\/\/\/\.\/pipe\/[A-Za-z0-9_.-]+$/;
    const localSocket = /^unix:\/\/\/(?!\/)[^\r\n\x00]+$/;
    const ok = !stopSignal.aborted && (localPipe.test(candidate) || localSocket.test(candidate)) && !local.stopped;
    // Never persist a remote endpoint URL (it could contain credentials).
    results.push({stage:'engine',command:'docker context inspect',passed:ok,exitCode:local.exitCode,
      durationMs:local.durationMs,log:ok?'Local Docker engine':'로컬 Docker 소켓이나 Windows 파이프를 확인해 주세요.',
      ...(!ok?{reason:signal?.aborted?'cancelled':'local_engine_required'}:{})});
    if (ok) endpoint = candidate;
    else status = signal?.aborted ? 'cancelled' : 'unavailable';
    // Resolve once so every process uses the identical local image even if
    // the user updates the tag mid-run. Packages and images never auto-pull.
    const format = '{{.Id}} {{.Os}} {{json (index .Config "Volumes")}} {{json .RepoDigests}}';
    const official = /^sha256:[a-f0-9]{64} linux (?:null|\{\}) \[.*"(?:docker\.io\/library\/)?python@sha256:[a-f0-9]{64}".*\]$/;
    if (ok && await step('image', 'docker image inspect '+imageTag, ['image','inspect','--format',format,imageTag], {}, log => official.test(log))) {
      image = results.at(-1).log.split(' ')[0];
      const test = name+'-test', release = name+'-release';
      const staticCheck = await readFile(new URL('./development-checks/static-check.py',import.meta.url),'utf8');
      if (await workspace(test, 'sandbox') &&
          await step('check-tools','verify and extract offline checker wheels', ['exec','-i',test,'python','-I','-c',extractTools],{input:await checkerInput()}) &&
          await step('lint','pyflakes', ['exec','-i',test,'python','-I','-','lint'],{input:staticCheck}) &&
          await step('typecheck','mypy --check-untyped-defs', ['exec','-i',test,'python','-I','-','typecheck'],{input:staticCheck}) &&
          await install(test, 'dependency') &&
          await step('build', 'python -m compileall -q .', ['exec', test, 'python', '-m', 'compileall', '-q', '.']) &&
          await step('functional', 'python -m unittest discover -s tests', ['exec', test, 'python', '-m', 'unittest', 'discover', '-s', 'tests'], {}, log => /Ran [1-9]\d* tests? in /.test(log)) &&
          await workspace(release, 'release-sandbox') &&
          await install(release, 'clean-install') &&
          await step('start', 'python -m backend.server', ['exec', '-d', release, 'sh', '-c',
            'python -m backend.server >/tmp/mo-server.log 2>&1; echo "$?" > /tmp/mo-server.exit'])) {
        if (await probe(release, 'runtime', healthProbe, ['health'])) await probe(release, 'acceptance', verifier, expected);
        if (status === 'failed' && !stopSignal.aborted) {
          // Guest-reported diagnostics are for repair only, never evidence.
          const diagnostics = await docker(['exec', release, 'tail', '-c', '6000', '/tmp/mo-server.log'], {endpoint, signal: stopSignal, timeout: 2000});
          const code = await docker(['exec', release, 'cat', '/tmp/mo-server.exit'], {endpoint, signal: stopSignal, timeout: 2000});
          results.at(-1).serverLog = diagnostics.exitCode === 0 ? diagnostics.log : '';
          results.at(-1).serverExitCode = code.exitCode === 0 && /^\d{1,3}$/.test(code.log) ? Number(code.log) : null;
          results.at(-1).log = [results.at(-1).log, results.at(-1).serverLog].filter(Boolean).join('\n').slice(-12_000);
        }
      }
    }
  } finally {
    if (cleanup.size) {
      // Observers normally disappear at exit (--rm). Force-stop detached
      // containers on timeout, cancellation or errors, even after an aborted CLI.
      const leftovers = await docker(['ps','-a','--format','{{.Names}}','--filter','name='+name], {endpoint, timeout: 6000});
      const ownedNames = leftovers.log.split(/\s+/).filter(id => cleanup.has(id));
      const cleared = ownedNames.length ? await docker(['rm', '-f', ...ownedNames], {endpoint, timeout: 10_000}) : leftovers;
      if (cleared.exitCode !== 0 || cleared.stopped) {
        results.push({stage:'cleanup', command:'docker rm', passed:false, ...cleared});
        if (status === 'passed') status = 'failed';
      }
    }
  }
  return {adapterId, archiveSha256, image: image || imageTag, status, startedAt, finishedAt: new Date().toISOString(), results};
}
