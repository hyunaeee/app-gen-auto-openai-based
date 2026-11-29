// Sign-in page scenario: an invitation link is kept for sign-in, and a new device of an existing
// account is asked for the workspace password. All requests, including the launcher, stay in this fixture.
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root=path.join(__dirname,'..'), origin='http://127.0.0.1:41941', bridge='http://127.0.0.1:4317';
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const b64=n=>randomBytes(n).toString('base64url');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:900}});
    const invite=b64(32),accountId=b64(32),salt=b64(16),password='example workspace password';
    const fresh={id:b64(32),token:b64(32)},restored={id:b64(32),token:b64(32)};
    const sealed={iv:b64(12),data:b64(120)};
    const state={installation:fresh,signedIn:false,calls:[],sessions:[]};
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
      const json=(body,status=200,headers={})=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(body)});
      const body=()=>JSON.parse(request.postData()||'{}');
      if(url.origin===bridge){
        if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors,body:''});
        if(url.pathname==='/connect')return json({assertion:'signed.'+state.installation.id,publicKey:'key-'+state.installation.id,installationId:state.installation.id,token:state.installation.token,
          accountId,workspaceKeyVersion:1,vaultKey:b64(32),profile:{email:'reader@example.invalid',nickname:''}},200,cors);
        if(url.pathname==='/api/workspace-key'){
          const sent=body();state.calls.push('launcher:'+sent.action);
          assert.equal(request.headers().authorization,'Bearer '+fresh.token);
          if(sent.action==='verifier'){assert.equal(sent.salt,salt);return json({verifier:sent.password===password?'right':'wrong'},200,cors);}
          assert.equal(sent.action,'restore');assert.deepEqual([sent.password,sent.salt,sent.iv,sent.data],[password,salt,sealed.iv,sealed.data]);
          state.installation=restored;return json({installationId:restored.id},200,cors);
        }
      }
      if(url.origin!==origin)return route.fulfill({status:404,body:''});
      if(url.pathname==='/api/session'){
        if(request.method()==='GET')return json({authenticated:false,nonce:b64(32)});
        const sent=body();state.sessions.push(sent);
        if(sent.publicKey==='key-'+restored.id){state.signedIn=true;return json({authenticated:true,subject:restored.id,role:'owner',isOwner:true});}
        return json({code:'workspace_password_required',reason:'이 계정으로 쓰던 작업실이 있습니다. 작업실 암호를 입력하면 이 기기에서 이어서 씁니다.',salt},403);
      }
      if(url.pathname==='/api/workspace-key/get'){
        const sent=body();state.calls.push('site:get');assert.equal(sent.accountId,accountId);
        return sent.verifier==='right'?json(sealed):json({code:'password_wrong',reason:'작업실 암호가 맞지 않습니다.'},403);
      }
      if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',
        body:state.signedIn?'<!doctype html><title>studio</title><p id="studio">작업실</p>':await fs.readFile(path.join(root,'views','gate.html'))});
      try{return await route.fulfill({contentType:mime[path.extname(url.pathname)]||'application/octet-stream',body:await fs.readFile(path.join(root,'dist',url.pathname.slice(1)))});}
      catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();
    await page.goto(origin+'/#join='+invite);
    const status=page.locator('#login-state');
    await status.getByText('초대 링크를 확인했습니다.',{exact:false}).waitFor();
    assert.equal(new URL(page.url()).hash,'','The invitation code leaves the address bar');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mo.join.v1')).code),invite);

    await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).click();
    const field=status.getByLabel('작업실 암호');
    await field.waitFor();
    assert.deepEqual([state.sessions[0].accountId,state.sessions[0].invite,state.sessions[0].label],[accountId,invite,'reader@example.invalid']);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

    await field.fill('a wrong password');
    await status.getByRole('button',{name:'이 기기에서 이어서 쓰기'}).click();
    await status.getByText('작업실 암호가 맞지 않습니다.').waitFor();
    assert.deepEqual(state.calls,['launcher:verifier','site:get']);
    assert.equal(state.signedIn,false);

    await status.getByLabel('작업실 암호').fill(password);
    await status.getByRole('button',{name:'이 기기에서 이어서 쓰기'}).click();
    await page.locator('#studio').waitFor();
    assert.deepEqual(state.calls.slice(2),['launcher:verifier','site:get','launcher:restore']);
    assert.equal(state.sessions.at(-1).publicKey,'key-'+restored.id);
    assert.equal(await page.evaluate(()=>localStorage.getItem('mo.join.v1')),null,'A used invitation is forgotten');
    assert.equal(state.sessions.some(sent=>JSON.stringify(sent).includes(password)),false,'The password is never sent to the site');
    if(process.env.OFFICE_HOME_SCREENSHOTS){
      state.signedIn=false;state.installation=fresh;
      await page.goto(origin+'/');await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).click();
      await status.getByLabel('작업실 암호').waitFor();
      await fs.mkdir(process.env.OFFICE_HOME_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.OFFICE_HOME_SCREENSHOTS,'workspace-password.png')});
    }
    console.log('workspace password sign-in passed');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
