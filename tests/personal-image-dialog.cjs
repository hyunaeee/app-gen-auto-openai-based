const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

// Use synthetic public authorization URLs and a local page; every network request
// is intercepted, including the new tab opened by the official sign-in link.
async function main() {
  const browser = await chromium.launch({channel:'msedge'});
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}});
    const source = await readFile(path.join(__dirname,'../dist/personal-image-connect.js'),'utf8');
    const authorize = new URL('https://clerk.higgsfield.ai/oauth/authorize');
    authorize.search = new URLSearchParams({client_id:'fixture-client',response_type:'code',state:'fixture-state',
      code_challenge:'fixture-public-challenge',code_challenge_method:'S256',redirect_uri:'http://localhost:8766/callback'});
    const opened = [], errors = [];
    await context.route('**/*',async route=>{
      const url=route.request().url();
      if(url==='https://studio.test/')return route.fulfill({contentType:'text/html',body:
        '<!doctype html><html lang="ko"><meta charset="utf-8"><button type="button" data-personal-image-connect>개인 계정 연결</button><script src="/personal-image-connect.js"></script></html>'});
      if(url==='https://studio.test/personal-image-connect.js')return route.fulfill({contentType:'application/javascript',body:source});
      if(url===authorize.href){opened.push(url);return route.fulfill({contentType:'text/html',body:'<p>Fixture sign-in page</p>'});}
      return route.abort();
    });
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.fixture={calls:0};
      window.OfficeConnection={
        workspace:{subject:'fixture-owner',personalImageLoginVersion:1,personalOAuthLinkVersion:2,higgsfieldImageAvailable:false},
        connectPersonalImage(update,id){
          fixture.calls++;fixture.update=update;fixture.confirmedId=id;
          return new Promise((resolve,reject)=>{fixture.finish=resolve;fixture.fail=code=>reject(Object.assign(Error('Fixture connection interrupted'),{code}));});
        }
      };
    });
    await page.goto('https://studio.test/');
    const start=page.locator('[data-personal-image-connect]'),dialog=page.locator('dialog[data-hf-login]');
    const authorizeLink=dialog.locator('a[data-hf-authorize]'),dismiss=dialog.locator('[data-hf-dismiss]');
    await start.click();await dialog.waitFor();
    await page.waitForFunction(()=>fixture.calls===1);
    const bad=new URL(authorize);bad.searchParams.set('redirect_uri','https://example.invalid/callback');
    await page.evaluate(url=>fixture.update(url),bad.href);
    assert.equal(await authorizeLink.isVisible(),false,'Invalid callback must not show a clickable link');
    assert.equal(await authorizeLink.count(),0);
    bad.searchParams.set('redirect_uri','http://localhost:49201/callback');
    await page.evaluate(url=>fixture.update(url),bad.href);
    assert.equal(await authorizeLink.count(),0,'The provider rejects arbitrary callback ports');
    await page.evaluate(url=>fixture.update(url),authorize.href);
    await authorizeLink.waitFor();
    assert.equal(await authorizeLink.getAttribute('href'),authorize.href);
    const popupPromise=context.waitForEvent('page');
    await authorizeLink.click();
    const popup=await popupPromise;await popup.waitForLoadState();
    assert.deepEqual(opened,[authorize.href]);
    assert.equal(await popup.evaluate(()=>window.opener===null),true);
    await popup.close();
    await dismiss.click();await dialog.waitFor({state:'hidden'});
    await start.click();await dialog.waitFor();
    assert.equal(await page.evaluate(()=>fixture.calls),1,'Reopening must reuse the active login attempt');
    assert.equal(await authorizeLink.getAttribute('href'),authorize.href);
    await page.evaluate(()=>fixture.fail());
    await dialog.getByText('Fixture connection interrupted',{exact:false}).waitFor();
    await dialog.getByRole('button',{name:'다시 연결'}).click();
    await page.waitForFunction(()=>fixture.calls===2);
    assert.equal(await authorizeLink.isVisible(),false,'A retry should not show the previous request URL');
    await page.evaluate(()=>fixture.fail('higgsfield_personal_id_needed'));
    const field=dialog.getByLabel('개인 워크스페이스 ID'),verify=dialog.getByRole('button',{name:'개인 공간 확인'});
    await field.fill('invalid');await verify.click();assert.equal(await page.evaluate(()=>fixture.calls),2);
    const personalId='00000000-0000-4000-8000-0000000000ab';
    await field.fill(personalId.toUpperCase());await verify.click();
    await page.waitForFunction(()=>fixture.calls===3);
    assert.equal(await page.evaluate(()=>fixture.confirmedId),personalId);
    await page.evaluate(()=>fixture.finish());await dialog.getByText('개인 공간이 연결됐습니다.',{exact:false}).waitFor();
    await dismiss.click();await dialog.waitFor({state:'detached'});
    await start.click();await dialog.waitFor();
    await page.evaluate(()=>fixture.fail('higgsfield_launcher_update'));
    await dialog.getByRole('link',{name:/실행기 받기/}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Verified local sign-in fixture, guarded link, popup isolation, reopen, failure and retry.');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
