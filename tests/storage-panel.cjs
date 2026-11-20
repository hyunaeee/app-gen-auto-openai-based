// Real studio library, IndexedDB, file encryption, browser download and file picker input.
// Both backup backends are isolated fixtures in this test origin.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist'),origin='https://storage-test.example';

function fixtures(){
  const subject=(window.otherFixture?'B':'A').repeat(43);
  const workspace={subject,isOwner:true,cloudAvailable:true,backupEnabled:true};
  const bytes=s=>Uint8Array.from(atob(s),b=>b.charCodeAt(0));
  function backend(kind){
    const key='fixture-backup-'+kind;
    return async(action,data={})=>{
      const records=JSON.parse(localStorage.getItem(key)||'{}');
      if(action==='vault/list')return {records:Object.values(records).map(x=>x.record)};
      if(action==='vault/get')return {record:records[data.id]?.record,containsKnown:true};
      if(action==='vault/usage'){
        if(window.usageUnavailable)throw Error('usage not available');
        const rows=Object.values(records).map(x=>({id:x.record.id,bytes:kind==='pc'?x.versions:x.byteSize}));
        return {records:rows,bytes:rows.reduce((s,r)=>s+r.bytes,0),...(kind==='pc'?{directory:'C:/MO-file-fixture/project-vault'}:{limit:33554432,perProjectLimit:3145728})};
      }
      if(action==='vault/put'){
        const iv=bytes(data.iv),encrypted=bytes(data.data),packed=new Uint8Array(iv.length+encrypted.length);
        packed.set(iv);packed.set(encrypted,iv.length);
        const tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',packed)),b=>b.toString(16).padStart(2,'0')).join('');
        const record={id:data.id,revision:data.revision,tag,iv:data.iv,data:data.data};
        records[data.id]={record,byteSize:encrypted.length,versions:(records[data.id]?.versions||0)+JSON.stringify(record).length};
        localStorage.setItem(key,JSON.stringify(records));return {record};
      }
      throw Error('unexpected fixture operation');
    };
  }
  window.OfficeConnection={workspace,ensure:async()=>({...workspace,vaultKey:btoa((window.otherFixture?'b':'a').repeat(32))}),api:backend('pc'),cloud:backend('cloud')};
  window.showSaveFilePicker=undefined;
  const Parent=window.OfficeProjectVault;
  window.OfficeProjectVault=class extends Parent{
    async open(...args){
      await super.open(...args);window.fixtureVault=this;
      this.setCloud(window.OfficeConnection.cloud);
      if(await this.read('p-store-ui'))return;
      const seed=OfficeEngine.createProject('도서 기록','guided','web');
      Object.assign(seed,{id:'p-store-ui',stage:5,name:'서재',generatedHtml:'<main>도서 기록</main>'});
      await this.save(seed);
    }
  };
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const view=(await fs.readFile(path.join(root,'views','studio.html'),'utf8')).replace('<script defer src="/connection.js"></script>','').replace('<script defer src="/studio.js">','<script defer src="/fixture.js"></script><script defer src="/studio.js">');
    async function start(other=false){
      const context=await browser.newContext({acceptDownloads:true,viewport:{width:390,height:850}});
      await context.addInitScript(v=>window.otherFixture=v,other);
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:view});
        if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:'('+fixtures.toString()+')()'});
        const file=path.resolve(dist,'.'+url.pathname);
        if(!file.startsWith(dist+path.sep))return route.abort();
        const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
        try{return await route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:await fs.readFile(file)});}catch{return route.abort();}
      });
      const page=await context.newPage();page.setDefaultTimeout(6000);
      await page.goto(origin+'/#library');
      await page.locator('.storage-usage').waitFor();
      return {context,page};
    }
    const {page}=await start(),panel=page.locator('[data-storage-panel]');
    await panel.locator('summary').click();
    assert.ok((await panel.locator('.storage-details').innerText()).includes('작업실 키를 복구'));
    assert.ok((await panel.locator('.storage-details').innerText()).includes('C:/MO-file-fixture/project-vault'));
    assert.ok((await panel.locator('.storage-details').innerText()).includes('IndexedDB → little-office-v1 → projects'));
    assert.match(await panel.locator('.storage-usage').innerText(),/32\.0 MiB/);
    assert.equal((await panel.locator('tbody tr').innerText()).match(/최신/g).length,2);
    for(const width of [320,390,768]){
      await page.setViewportSize({width,height:850});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows at '+width);
      if(width===320){
        const scrolled=await panel.locator('.storage-table').evaluate(el=>{el.scrollLeft=1000;return el.scrollWidth<=el.clientWidth||el.scrollLeft>0;});
        assert.ok(scrolled);
      }
    }
    const downloading=page.waitForEvent('download');await panel.locator('[data-project-file]').click();const download=await downloading;
    assert.ok(download.suggestedFilename().endsWith('.mo-project'));assert.equal(await download.failure(),null);
    const chunks=[];for await(const piece of await download.createReadStream())chunks.push(piece);
    const file={name:download.suggestedFilename(),mimeType:'application/octet-stream',buffer:Buffer.concat(chunks)};
    await page.evaluate(()=>{window.showSaveFilePicker=async({suggestedName})=>{
      const dir=await navigator.storage.getDirectory();window.fixtureFile=await dir.getFileHandle(suggestedName,{create:true});return window.fixtureFile;
    };});
    await panel.locator('[data-project-file]').click();await panel.getByText('선택한 파일에 저장했습니다.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(async()=>new TextDecoder().decode(await (await window.fixtureFile.getFile()).slice(0,10).arrayBuffer())),'MO-PROJECT');
    await page.evaluate(()=>{window.showSaveFilePicker=async()=>{throw new DOMException('Disabled in this window','SecurityError');};});
    const blockedPicker=page.waitForEvent('download');await panel.locator('[data-project-file]').click();assert.equal(await (await blockedPicker).failure(),null);
    async function choose(p){
      const pick=p.waitForEvent('filechooser');await p.locator('[data-import-project]').click();await (await pick).setFiles(file);
    }
    await choose(page);await page.waitForFunction(()=>document.querySelector('.storage-table tbody')?.rows.length===2);
    assert.ok((await page.locator('.storage-table tbody').textContent()).includes('서재 (복원 사본)'));
    await page.reload();await page.waitForFunction(()=>document.querySelector('.storage-table tbody')?.rows.length===2);
    const same=await page.evaluate(async()=>{const records=await window.fixtureVault.load(),source=records.find(r=>r.id==='p-store-ui'),copy=records.find(r=>r.id!==source.id);return copy.paused&&source.generatedHtml===copy.generatedHtml;});
    assert.ok(same);
    const other=await start(true);await choose(other.page);
    await other.page.waitForFunction(()=>document.querySelector('.storage-feedback')?.textContent.includes('작업실의 키'));
    assert.equal(await other.page.locator('.storage-table tbody tr').count(),1);
    console.log('Passed real project library metrics, mobile scrolling, encrypted file download/import, reloaded independent copy and cross-workspace rejection.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
