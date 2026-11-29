// The usage guide opens from the sign-in page without a launcher, fits narrow screens and switches language.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const root=path.join(__dirname,'..'), origin='http://127.0.0.1:41942';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.zip':'application/zip'};

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:900}});
    const outside=[];
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin){outside.push(url.href);return route.fulfill({status:404,body:''});}
      if(url.pathname==='/api/session')return route.fulfill({contentType:'application/json',body:JSON.stringify({authenticated:false,nonce:'n'})});
      if(url.pathname==='/')return route.fulfill({contentType:mime['.html'],body:await fs.readFile(path.join(root,'views','gate.html'))});
      try{return await route.fulfill({contentType:mime[path.extname(url.pathname)]||'application/octet-stream',body:await fs.readFile(path.join(root,'dist',url.pathname.slice(1)))});}
      catch{return route.fulfill({status:404,body:''});}
    });
    const page=await context.newPage();
    await page.goto(origin+'/');
    await page.getByRole('link',{name:'사용법 보기'}).click();
    await page.getByRole('heading',{name:'나오너 사용법'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/start.html');
    for(const title of ['한 번만 준비하기','처음 들어가기','매일 쓰기','다른 컴퓨터에서 쓰기','안 될 때','운영자라면'])
      await page.getByRole('heading',{name:title}).waitFor();
    const picture=page.getByRole('img',{name:/작업실 암호 입력란/});
    await picture.scrollIntoViewIfNeeded();
    assert.ok(await picture.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}),'The screenshot loads');
    for(const name of ['Windows 실행기 받기','macOS 실행기 받기']){
      const href=await page.getByRole('link',{name}).getAttribute('href');
      await fs.access(path.join(root,'dist',href.slice(1)));
    }
    for(const width of [1280,768,390,320]){
      await page.setViewportSize({width,height:width>700?900:800});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'The guide overflows at '+width);
    }
    await page.setViewportSize({width:1280,height:900});
    await page.getByRole('link',{name:'4. 다른 컴퓨터'}).click();
    assert.equal(new URL(page.url()).hash,'#device');
    await page.getByRole('button',{name:'English'}).click();
    await page.getByRole('heading',{name:'How to use MO'}).waitFor();
    assert.equal(await page.title(),'How to use · MO');
    assert.match(await page.locator('figure img').getAttribute('alt'),/^Sign-in page/);
    await page.getByRole('button',{name:'한국어'}).click();
    await page.getByRole('heading',{name:'나오너 사용법'}).waitFor();
    if(process.env.OFFICE_HOME_SCREENSHOTS){
      await fs.mkdir(process.env.OFFICE_HOME_SCREENSHOTS,{recursive:true});
      await page.goto(origin+'/start.html');
      await page.screenshot({path:path.join(process.env.OFFICE_HOME_SCREENSHOTS,'onboarding.png'),fullPage:true});
      await page.goto(origin+'/');
      await page.getByRole('link',{name:'사용법 보기'}).waitFor();
      await page.screenshot({path:path.join(process.env.OFFICE_HOME_SCREENSHOTS,'gate-guide-link.png')});
    }
    await page.goto(origin+'/start.html');
    await page.getByRole('link',{name:'나오너로 가기'}).click();
    await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).waitFor();
    assert.deepEqual(outside,[],'The guide loads nothing from other sites');
    console.log('onboarding guide passed');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
