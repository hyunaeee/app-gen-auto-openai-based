// Opt in with node --test tests/development-pdf-e2e.mjs.
// The browser's requests reach the real server over its container's loopback.
// Nothing listens on a host port, and Docker has no network or host mounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {createDevelopmentScaffold} from '../bridge/development-adapters.mjs';
import {createDevelopmentArchive} from '../bridge/development-runner.mjs';

const bridgeRequest = `
import base64, http.client, json, sys
r = json.load(sys.stdin)
c = http.client.HTTPConnection("127.0.0.1", 8000, timeout=10)
c.request(r["method"], r["path"], base64.b64decode(r["body"]), r["headers"])
reply = c.getresponse()
print(json.dumps({"status":reply.status, "headers":dict(reply.getheaders()),
                  "body":base64.b64encode(reply.read(1024*1024)).decode()}))
`;
function localDocker() {
  const options={windowsHide:true,timeout:30000,maxBuffer:2*1024*1024,stdio:['pipe','pipe','pipe']};
  const endpoint=process.env.DOCKER_HOST || execFileSync('docker',['context','inspect','--format','{{(index .Endpoints "docker").Host}}'],options).toString().trim();
  assert.ok(/^npipe:\/\/\/\/\.\/pipe\/[A-Za-z0-9_.-]+$|^unix:\/\/\/(?!\/)[^\r\n\0]+$/.test(endpoint),'This test needs a local Docker socket or pipe');
  const env={...process.env};
  for(const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) delete env[key];
  return (args,input)=>execFileSync('docker',['--host',endpoint,...args],{...options,env,input});
}

test('a reader uploads a two-page PDF, finds a cited passage and gets an unsupported answer', {timeout:90000}, async t=>{
  const docker=localDocker();
  const {files} = await createDevelopmentScaffold({projectType:'fullstack',brief:'PDF 문서 업로드와 근거 페이지 질의응답'});
  const zip = createDevelopmentArchive(files);
  const container = 'mo-pdf-browser-'+randomUUID();
  const emptyProxy = ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','FTP_PROXY']
    .flatMap(key=>['--env='+key+'=', '--env='+key.toLowerCase()+'=']);
  docker(['run','-d','--name',container,'--rm','--pull=never','--network=none','--read-only',
    '--cap-drop=ALL','--security-opt=no-new-privileges','--user=65534:65534','--pids-limit=64','--memory=256m',
    '--memory-swap=256m','--cpus=0.75','--log-driver=none','--ipc=none',...emptyProxy,
    '--tmpfs=/project:rw,noexec,nosuid,nodev,size=96m,uid=65534,gid=65534,mode=0700',
    '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=32m,uid=65534,gid=65534,mode=0700',
    '--env=HOME=/tmp','--env=PIP_NO_INDEX=1','--workdir=/project','python:3.12-slim-bookworm','sleep','100']);
  t.after(()=>docker(['rm','-f',container]));
  docker(['exec','-i',container,'python','-I','-c','import io,sys,zipfile; zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())).extractall("/project")'],zip);
  docker(['exec',container,'python','-m','backend.install']);
  docker(['exec','-d',container,'python','-m','backend.server']);

  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
  t.after(()=>browser.close());
  const printer=await browser.newPage();
  const phrase='marigold-'+randomUUID().slice(0,8);
  await printer.setContent('<p>The gallery closes on Sunday.</p><p style="break-before:page">The orchard access phrase is '+phrase+'.</p>');
  const pdf=await printer.pdf({format:'A4'});
  await printer.close();

  const page=await browser.newPage({locale:'ko-KR'});
  const origin='http://127.0.0.1:8000', responses=[], errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if (url.origin!==origin) return route.abort();
    const allowed=['/','/style.css','/app.js','/api/documents','/api/questions'];
    if (!allowed.includes(url.pathname)) return route.fulfill({status:404,body:''});
    const headers=Object.fromEntries(Object.entries(req.headers()).filter(([name])=>['origin','content-type','authorization'].includes(name)));
    const data={method:req.method(),path:url.pathname,headers,body:req.postDataBuffer()?.toString('base64')||''};
    const reply=JSON.parse(docker(['exec','-i',container,'python','-I','-c',bridgeRequest],JSON.stringify(data)));
    responses.push([url.pathname,reply.status]);
    await route.fulfill({...reply,body:Buffer.from(reply.body,'base64')});
  });
  await page.goto(origin);
  await page.getByLabel('PDF 문서').setInputFiles({name:'public-orchard.pdf',mimeType:'application/pdf',buffer:pdf});
  await page.getByRole('button',{name:'문서 올리기'}).click();
  await page.getByRole('status').filter({hasText:'public-orchard.pdf · 2쪽을 읽었습니다.'}).waitFor();
  const field=page.getByLabel('질문',{exact:true}),ask=page.getByRole('button',{name:'근거 찾기'});
  await field.fill('What is the orchard access phrase?');
  await ask.click();
  await page.locator('output').filter({hasText:phrase}).waitFor();
  assert.match(await page.locator('output').innerText(),/\[2쪽\]/);
  await field.fill('quasar velocity?');
  await ask.click();
  await page.getByText('문서에서 답의 근거를 찾지 못했습니다.',{exact:true}).waitFor();
  assert.deepEqual(responses.filter(([name])=>name.startsWith('/api/')),
    [['/api/documents',201],['/api/questions',200],['/api/questions',200]]);
  assert.deepEqual(errors,[]);
});
