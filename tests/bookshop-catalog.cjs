const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const gallery = path.join(__dirname, '../dist/samples/design-methods');
const live = process.argv.includes('--live');
const capture = process.argv.indexOf('--capture');
const output = capture >= 0 ? process.argv[capture + 1] : null;
const origin = live ? 'https://me-owner.vercel.app' : 'https://catalog.test';
const base = origin + '/samples/design-methods/';
const parentKey = 'mo.public-demo.bookshop.v1.f';
const appKey = 'dongne-bookshop:shelf:pro-assets:v1';
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.txt':'text/plain; charset=utf-8'};

async function visibleBooks(container) {
  const rows = container.locator('[data-book-id]');
  await rows.first().waitFor();
  return rows.evaluateAll(items => items.map(row => {
    const heading = row.querySelector('[data-book-title], h2, h3, h4');
    return {id:row.dataset.bookId,title:heading?.textContent.trim()};
  }));
}

async function assertFits(surface) {
  const dimensions = await surface.locator('html').evaluate(root => [root.scrollWidth, root.clientWidth]);
  assert.ok(dimensions[0] <= dimensions[1], 'Horizontal overflow at ' + dimensions.join('/'));
}

async function checkEmpty(surface) {
  const panel = surface.locator('#shelf-empty');
  await panel.waitFor();
  const img = panel.locator('img').first();
  await img.evaluate(node => node.decode());
  const frames = await panel.evaluate(root => {
    const icon = root.querySelector('img'), elements = [root, root.querySelector('h2, h3')];
    for(let node=icon; node && node!==root; node=node.parentElement) elements.push(node);
    return elements.filter(Boolean).flatMap(node => {
      const style = getComputedStyle(node);
      return [style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth].some(w=>parseFloat(w)>0) ||
        style.boxShadow!=='none' ? [node.id || node.className || node.tagName] : [];
    });
  });
  assert.deepEqual(frames, [], 'The empty-state message and artwork should be unframed');
  const box=await panel.boundingBox(),art=await img.boundingBox();
  const screenshot=await panel.screenshot();
  const edgeDifference=await img.evaluate(async(node,{url,box,art})=>{
    const image=new Image();image.src=url;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
    const left=art.x-box.x,top=art.y-box.y;
    const pixel=(x,y)=>ctx.getImageData(Math.round(x),Math.round(y),1,1).data;
    const outside=pixel(Math.max(1,left-3),top+art.height*.5);
    return Math.max(...[[.04,.04],[.96,.04],[.04,.96],[.96,.96]].map(([x,y])=>{
      const actual=pixel(left+art.width*x,top+art.height*y);
      return Math.max(...[0,1,2].map(i=>Math.abs(actual[i]-outside[i])));
    }));
  },{url:'data:image/png;base64,'+screenshot.toString('base64'),box,art});
  assert.ok(edgeDifference<=6, 'The image corners must blend with the shelf surface. Pixel channel difference: '+edgeDifference);
}

async function checkCatalog(page, snap) {
  const shops = await page.locator('[data-open-store]').evaluateAll(elements => elements.map(el=>el.dataset.openStore));
  const catalog = new Map(), titles = new Set(), ids = new Set();
  assert.ok(new Set(shops).size >= 3);
  assert.equal(shops.length, new Set(shops).size);
  await assertFits(page);await snap('home');
  for (const [index, shop] of shops.entries()) {
    await page.locator('[data-open-store="'+shop+'"]').click();
    const books = await visibleBooks(page.locator('#new-list'));
    assert.ok(books.length >= 3, 'Not enough books for ' + shop);
    assert.ok(books.every(b=>b.id && b.title));
    for(const {id,title} of books){assert.ok(!ids.has(id));assert.ok(!titles.has(title));ids.add(id);titles.add(title);}
    catalog.set(shop,books);
    if(index===0)await snap('release');
    await page.locator('#back-home').click();
  }
  const first = catalog.get(shops[0])[0], next = catalog.get(shops[1])[0];
  await page.locator('[data-open-store="'+shops[0]+'"]').click();
  await page.locator('[data-save-book="'+first.id+'"]').click();
  assert.ok(await page.locator('[data-save-book="'+first.id+'"]').isDisabled());
  await page.locator('#back-home').click();
  await page.locator('[data-open-store="'+shops[1]+'"]').click();
  await page.locator('[data-save-book="'+next.id+'"]').click();
  await page.locator('#tab-shelf').click();
  const entries=()=>visibleBooks(page.locator('#shelf-list'));
  assert.deepEqual((await entries()).sort((a,b)=>a.id.localeCompare(b.id)), [first,next].sort((a,b)=>a.id.localeCompare(b.id)));
  await snap('shelf');
  await page.reload();await page.locator('#tab-shelf').click();
  assert.equal((await entries()).length,2);
  await page.locator('[data-remove-book="'+first.id+'"]').click();
  assert.deepEqual(await entries(),[next]);
  await page.locator('[data-remove-book="'+next.id+'"]').click();
  await checkEmpty(page);await snap('empty');
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    await page.locator('#tab-home').click();await assertFits(page);
    await page.locator('[data-open-store="'+shops[2]+'"]').click();await assertFits(page);
    await page.locator('#tab-shelf').click();await assertFits(page);
  }
  return {first,next,shops:shops.length,books:ids.size};
}

(async()=>{
  // Playwright cannot place clicks inside an out-of-process frame that sits in a scaled phone frame.
  // Keep the sandboxed app in the page's process so each click lands where a person would click.
  const browser=await chromium.launch({channel:'msedge',args:['--disable-features=IsolateSandboxedIframes']});
  try {
    const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',reducedMotion:'reduce',deviceScaleFactor:1});
    const errors=[];ctx.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
    if(!live)await ctx.route(base+'**',async route=>{
      const name=new URL(route.request().url()).pathname.slice('/samples/design-methods/'.length);
      if(!/^[\w-]+\.(html|js|css|webp|txt)$/.test(name))return route.abort();
      await route.fulfill({path:path.join(gallery,name),contentType:mime[path.extname(name)],headers:{'Content-Disposition':'inline; filename="'+name+'"','X-Content-Type-Options':'nosniff'}});
    });
    const demo=await ctx.newPage();await demo.goto(base+'demo.html?app=f');
    const downloadEvent=demo.waitForEvent('download');
    await demo.locator('#download').click();const download=await downloadEvent;
    assert.match(download.suggestedFilename(),/\.html$/);
    const html=await fs.readFile(await download.path());assert.deepEqual(html,await fs.readFile(path.join(gallery,'app-f.txt')));
    const standalone=await ctx.newPage(),external=[];
    await standalone.route('**/*',route=>{
      if(route.request().url()==='https://bookshop.test/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      external.push(route.request().url());return route.abort();
    });
    await standalone.goto('https://bookshop.test/');
    const snap=async state=>{
      if(!output)return;
      await standalone.locator('img:visible').evaluateAll(list=>Promise.all(list.map(img=>img.decode())));
      await standalone.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready;});
      await standalone.screenshot({path:path.join(output,(live?'live-':'')+'catalog-'+state+'.png')});
    };
    const {first,next,shops,books}=await checkCatalog(standalone,snap);
    await standalone.evaluate(key=>localStorage.setItem(key,'saved'),appKey);
    await standalone.reload();await standalone.locator('#tab-shelf').click();
    assert.deepEqual(await visibleBooks(standalone.locator('#shelf-list')),[first]);
    assert.deepEqual(external,[]);
    // The public site hosts an opaque sandbox; its persisted value lives in the parent origin.
    await demo.bringToFront();
    const app=demo.frameLocator('#app');
    async function reopenShelf(){
      await demo.reload();
      await demo.locator('#download:not([hidden])').waitFor();
      await app.locator('[data-open-store]').first().waitFor();
      const tab=app.locator('#tab-shelf');
      await tab.scrollIntoViewIfNeeded();
      await tab.click();
    }
    await demo.evaluate(key=>localStorage.setItem(key,'saved'),parentKey);
    await reopenShelf();
    assert.equal(await demo.locator('#app').getAttribute('sandbox'),'allow-scripts');
    assert.deepEqual(await visibleBooks(app.locator('#shelf-list')),[first]);
    await app.locator('#tab-home').click();await app.locator('[data-open-store]').nth(1).click();
    await app.locator('[data-save-book="'+next.id+'"]').click();
    await demo.waitForFunction(([key,id])=>localStorage.getItem(key+'/'+id)==='saved',[parentKey,next.id]);
    await reopenShelf();
    assert.equal((await visibleBooks(app.locator('#shelf-list'))).length,2);
    await app.locator('[data-remove-book="'+first.id+'"]').click();
    assert.deepEqual(await visibleBooks(app.locator('#shelf-list')),[next]);
    await app.locator('[data-remove-book="'+next.id+'"]').click();
    await checkEmpty(app);
    await reopenShelf();await checkEmpty(app);
    await demo.goto(base+'index.html');
    for(const state of ['release','home','shelf','empty']){
      await demo.locator('label[for="asset-'+state+'"]').click();
      const photos=demo.locator('section[aria-labelledby="assets"] .scene:visible img');
      assert.equal(await photos.count(),2);
      await photos.evaluateAll(list=>Promise.all(list.map(photo=>photo.decode())));
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({site:live?'production':'local',shops,books,offlineDownload:'verified',legacyShelf:'restored',widths:[320,390,768,1280]}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
