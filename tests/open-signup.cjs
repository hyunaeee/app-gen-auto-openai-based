// The owner's invitation page: open sign-up is on by default, can be closed and reopened, and shows how many places are taken.
// Set OPEN_SIGNUP_SCREENSHOT to a .png path to save the page with example members.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright');
const root = path.join(__dirname,'..');

function fixtures() {
  class Vault extends window.OfficeProjectVault {
    async sync(){}
  }
  window.OfficeProjectVault=Vault;
  window.OfficeConnection={
    workspace:{subject:'A'.repeat(43),isOwner:true},
    async ensure(){return {...this.workspace,vaultKey:btoa('0'.repeat(32))};},
    async api(name){throw Error(name);}
  };
}
(async()=>{
  const view=(await fs.readFile(path.join(root,'views','studio.html'),'utf8'))
    .replace('<script defer src="/connection.js"></script>','')
    .replace('<script defer src="/studio.js">','<script defer src="/fixtures.js"></script><script defer src="/studio.js">');
  const person=(label,i)=>({subject:String(i).padStart(43,'m'),label,createdAt:1});
  const state={openJoin:true,joinCode:null,members:['reader@example.invalid','책방지기'].map(person),calls:[]};
  const status=()=>({authenticated:true,subject:'A'.repeat(43),role:'owner',isOwner:true,cloudAvailable:true,backupEnabled:true,
    members:state.members,joinCode:state.joinCode,openJoin:state.openJoin,memberLimit:64});
  const server=http.createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(view);}
      if(pathname==='/fixtures.js'){res.setHeader('Content-Type','text/javascript');return res.end('('+fixtures.toString()+')()');}
      const action=/^\/api\/account\/([a-z]+)$/.exec(pathname)?.[1];
      if(action&&req.method==='POST'){
        let raw='';for await(const chunk of req)raw+=chunk;
        const body=JSON.parse(raw);state.calls.push([action,body.enabled]);
        if(action==='open')state.openJoin=body.enabled;
        res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(status()));
      }
      const dir=path.join(root,'dist'), file=path.resolve(dir,'.'+pathname);
      if(!file.startsWith(dir+path.sep))throw Error();
      const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fs.readFile(file));
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge',headless:true});
    const origin='http://127.0.0.1:'+server.address().port;
    const context=await browser.newContext({viewport:{width:1280,height:900},colorScheme:'dark'});
    await context.grantPermissions(['clipboard-read','clipboard-write'],{origin});
    const page=await context.newPage();page.setDefaultTimeout(8000);
    page.on('pageerror',e=>console.error('Browser:',e.message));
    const asked=[];page.on('dialog',dialog=>{asked.push(dialog.message());void dialog.accept();});
    await page.goto(origin+'/#members');
    const panel=page.locator('.invite-link').filter({has:page.getByRole('heading',{name:'초대 없이 가입'})});
    const toggle=panel.getByRole('button');

    // A studio starts open: the address alone is enough, and the list says how many places are taken.
    await panel.getByText('열려 있습니다.',{exact:false}).waitFor();
    assert.equal(await toggle.textContent(),'초대 없이 가입 닫기');
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    await page.getByText('사용 인원 2명 / 최대 64명',{exact:true}).waitFor();
    assert.deepEqual(await page.locator('.member-list li strong').allTextContents(),['reader@example.invalid','책방지기']);
    // With no invitation link yet, its empty field and the button that turns it off stay out of sight.
    assert.equal(await page.getByRole('button',{name:'링크 끄기'}).count(),0);
    assert.equal(await page.getByRole('textbox',{name:'초대 링크'}).count(),0);
    if(process.env.OPEN_SIGNUP_SCREENSHOT){
      await panel.evaluate(el=>el.scrollIntoView({block:'start'}));
      await page.screenshot({path:process.env.OPEN_SIGNUP_SCREENSHOT,animations:'disabled'});
    }
    await page.getByRole('button',{name:'상대방용 안내 복사'}).click();
    await page.getByRole('button',{name:'안내를 복사했습니다'}).waitFor();
    const guide=await page.evaluate(()=>navigator.clipboard.readText());
    assert.match(guide,/3\. 아래 주소를 열고 ‘내 PC 계정으로 작업실 열기’를 누르세요/);
    assert.ok(guide.trimEnd().endsWith('https://me-owner.vercel.app'),'The guide ends with the studio address, not an invitation link');

    // Closing needs no confirmation and tells the owner who can still get in.
    await toggle.click();
    await panel.getByText('닫혀 있습니다. 초대 링크나 공개키로 초대한 사람만 가입합니다.',{exact:false}).waitFor();
    assert.equal(await toggle.textContent(),'초대 없이 가입 열기');
    assert.equal(await toggle.getAttribute('aria-pressed'),'false');
    assert.deepEqual(state.calls.at(-1),['open',false]);assert.equal(asked.length,0);

    // Opening again asks first.
    await toggle.click();
    await panel.getByText('열려 있습니다.',{exact:false}).waitFor();
    assert.deepEqual(state.calls.at(-1),['open',true]);
    assert.match(asked[0],/누구나 가입합니다/);

    // A full studio is called out to the owner.
    state.members=Array.from({length:64},(_,i)=>person('사용자 '+(i+1),i));
    await page.reload();
    await page.getByText('사용 인원 64명 / 최대 64명 · 가득 찼습니다.',{exact:false}).waitFor();
    console.log('Passed open sign-up shown as on by default, closed and reopened by the owner, and a full studio called out.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
