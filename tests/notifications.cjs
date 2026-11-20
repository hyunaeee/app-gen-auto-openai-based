// Run with Playwright available via NODE_PATH. The OS permission and delivery APIs are fakes.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const vm=require('node:vm');
const {chromium}=require('playwright');

async function verifyClick(source) {
  let click, focused=0;
  const opened=[], pages=[];
  vm.runInNewContext(source,{URL,self:{
    location:{origin:'https://mo.example'},
    addEventListener(event,callback){assert.equal(event,'notificationclick');click=callback;},
    clients:{matchAll:async()=>pages,openWindow:async url=>opened.push(url)}
  }});
  const id='76c38512-613d-491e-8e9a-65354a221352', url='https://mo.example/#project/'+id;
  let closed=0;
  const fire=id=>new Promise((resolve,reject)=>{
    let task;click({notification:{data:{id},close(){closed++;}},waitUntil(value){task=value;}});
    Promise.resolve(task).then(resolve,reject);
  });
  await fire('https://external.invalid');
  assert.deepEqual(opened,[]);
  await fire(id);assert.deepEqual(opened,[url]);
  pages.push({url,focus:()=>focused++});
  await fire(id);assert.equal(focused,1);assert.equal(closed,3);assert.deepEqual(opened,[url]);
}
(async()=>{
  const dir=path.join(__dirname,'..','dist');
  const code=await fs.readFile(path.join(dir,'notifications.js'),'utf8');
  await verifyClick(await fs.readFile(path.join(dir,'sw.js'),'utf8'));
  const server=http.createServer((req,res)=>{
    if(req.url==='/notifications.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(code);}
    res.end('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><main></main><script src="/notifications.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge',headless:true});
    const context=await browser.newContext();
    const subject='A'.repeat(43), other='B'.repeat(43), id='76c38512-613d-491e-8e9a-65354a221352';
    const record={subject,id,revision:7,name:'예시'};
    await context.addInitScript(subject=>{
      window.OfficeConnection={workspace:{subject}};
      window.fixture={permission:'default',grants:0,sent:0,closed:0,registered:0,fail:false};
      Object.defineProperty(window,'Notification',{configurable:true,value:{
        get permission(){return fixture.permission;},
        async requestPermission(){fixture.grants++;return fixture.permission='granted';}
      }});
      const reg={active:{state:'activated'},
        async showNotification(title,opt){if(fixture.fail)throw Error('simulated failure');fixture.sent++;fixture.last=opt;},
        async getNotifications(){return fixture.last?[{tag:fixture.last.tag,close(){fixture.closed++;}}]:[];}
      };
      Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(reg),
        async register(){fixture.registered++;return reg;},async getRegistration(){return reg;}}});
    },subject);
    const url='http://127.0.0.1:'+server.address().port+'/';
    const a=await context.newPage(), b=await context.newPage();
    await Promise.all([a.goto(url),b.goto(url)]);
    const mount=p=>p.evaluate(()=>OfficeNotifications.mount(document.querySelector('main'),OfficeConnection.workspace.subject));
    const done=(p,r=record)=>p.evaluate(args=>OfficeNotifications.completed(args),r);
    await mount(a);
    assert.equal(await a.evaluate(()=>fixture.grants+fixture.registered+fixture.sent),0);
    assert.equal(await done(a),false);
    await a.getByRole('button',{name:'완료 알림 켜기'}).click();
    assert.equal(await a.evaluate(()=>fixture.grants),1);
    await b.evaluate(()=>fixture.permission='granted');
    assert.deepEqual((await Promise.all([done(a),done(b)])).sort(),[false,true]);
    assert.equal(await a.evaluate(()=>fixture.sent)+await b.evaluate(()=>fixture.sent),1);
    await a.reload();await a.evaluate(()=>fixture.permission='granted');
    assert.equal(await done(a,{...record,revision:8}),false);
    assert.equal(await a.evaluate(()=>fixture.sent+fixture.grants),0);
    await a.evaluate(other=>OfficeConnection.workspace.subject=other,other);
    assert.equal(await done(a,record),false);
    assert.equal(await done(a,{...record,subject:other}),false);
    await a.evaluate(subject=>OfficeConnection.workspace.subject=subject,subject);
    const retry={...record,id:'p-test-xyz'};
    await a.evaluate(()=>fixture.fail=true);assert.equal(await done(a,retry),false);
    await a.evaluate(()=>fixture.fail=false);assert.equal(await done(a,retry),true);
    await mount(a);await a.getByRole('button',{name:'완료 알림 끄기'}).click();
    assert.equal(await a.evaluate(()=>fixture.closed),1);
    assert.equal(await done(b,{...record,id:'p-test-abc'}),false);
    await a.evaluate(()=>fixture.permission='denied');await mount(a);
    assert.ok(await a.getByRole('button',{name:'완료 알림 켜기'}).isDisabled());
    await a.evaluate(()=>delete window.Notification);await mount(a);
    assert.match(await a.getByRole('status').innerText(),/사용할 수 없습니다/);
    console.log('Passed: opt-in, disabled/denied/unsupported, two-tab deduplication, user isolation, retried delivery and safe click destination.');
  } finally { if(browser)await browser.close();await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});
