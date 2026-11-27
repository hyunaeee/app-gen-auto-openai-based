// Browser persistence and native archive share only this temporary installation and random key.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {mkdtemp,readFile,readdir,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');

(async()=>{
  const {vaultRequest}=await import('../bridge/vault.mjs');
  const key=randomBytes(32).toString('base64url'), id=randomUUID();
  const folder=await mkdtemp(join(tmpdir(),'naoner-vault-browser-'));
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const source=await readFile(join(__dirname,'../dist/vault.js'),'utf8');
    async function profile(context,options={}) {
      context ||= await browser.newContext();
      await context.route('http://127.0.0.1:4099/**',route=>route.fulfill({contentType:'text/html',body:'<title>Private storage test</title>'}));
      const page=await context.newPage();
      const profileKey=options.key||key;
      await page.exposeFunction('nativeRequest',async(name,body,cloud=false)=>{
        const workspace=cloud?join(folder,'cloud',options.subject):options.local?join(folder,options.local):folder;
        try{return await vaultRequest(workspace,profileKey,name.replace('vault/',''),body);}
        catch(e){return {error:e.message,code:e.code};}
      });
      await page.goto('http://127.0.0.1:4099/');
      await page.addScriptTag({content:source});
      await page.evaluate(async({profileKey,options})=>{
        window.warnings=[];
        window.store=new OfficeProjectVault(async(name,body)=>{
          const response=await nativeRequest(name,body);
          if(response.error)throw Object.assign(new Error(response.error),{code:response.code});
          return response;
        },msg=>warnings.push(msg),()=>{});
        if(options.cloud)store.setCloud(async(name,body)=>{
          const r=await nativeRequest(name,body,true);
          if(r.error)throw Object.assign(new Error(r.error),{code:r.code});return r;
        });
        await store.open(profileKey,options.subject);
      },{profileKey,options});
      return page;
    }
    const a=await profile();
    const legacy=await a.evaluate(async id=>{
      const p={id,revision:5,brief:'legacy source',name:'Original',paused:true,stage:2,updated:1};
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},store.key,new TextEncoder().encode(JSON.stringify(p)));
      const tx=store.db.transaction('projects','readwrite');
      tx.objectStore('projects').add({id,revision:5,iv,data});
      await new Promise((r,j)=>{tx.oncomplete=r;tx.onerror=j;});
      await store.sync();
      [window.original]=await store.load();
      return {iv:btoa(String.fromCharCode(...iv)),data:btoa(String.fromCharCode(...new Uint8Array(data)))};
    },id);
    const backed=(await vaultRequest(folder,key,'get',{id})).record;
    assert.equal(backed.iv,legacy.iv);
    assert.equal(backed.data,legacy.data);
    const b=await profile();
    const restored=await b.evaluate(async()=>{await store.sync();[window.original]=await store.load();return original;});
    assert.equal(restored.revision,5);assert.equal(restored.paused,true);assert.equal(restored.stage,2);
    await a.evaluate(async()=>{original.name='Browser A';await store.save(original);});
    await b.evaluate(async()=>{original.name='Browser B';await store.save(original);await store.sync();await store.sync();});
    const merged=await b.evaluate(()=>store.load());
    assert.equal(merged.length,2);assert.ok(merged.find(p=>p.id===id&&p.name==='Browser A'));
    assert.ok(merged.find(p=>p.id!==id&&p.name==='Browser B (복구 사본)'&&p.paused));
    await a.evaluate(()=>store.sync());
    assert.equal((await a.evaluate(()=>store.load())).length,2);
    const c=await profile(a.context());
    await c.evaluate(async id=>{const p=(await store.load()).find(row=>row.id===id);p.name='Newer tab';await store.save(p);},id);
    await assert.rejects(a.evaluate(async()=>{original.name='Stale tab';await store.save(original);}),/다른 탭/);
    const last=(await vaultRequest(folder,key,'get',{id})).record;
    assert.equal(last.revision,7);
    const subject=randomBytes(32).toString('base64url'), otherSubject=randomBytes(32).toString('base64url');
    const member=await profile(null,{subject,cloud:true,local:'alice-pc'}), memberId=randomUUID();
    await member.evaluate(async id=>{const p={id,name:'Guest One',brief:'Guest One record',paused:true};await store.save(p);},memberId);
    const another=await profile(member.context(),{subject:otherSubject,key:randomBytes(32).toString('base64url'),cloud:true,local:'bob-pc'});
    assert.deepEqual(await another.evaluate(async()=>{await store.sync();return store.load();}),[]);
    assert.equal((await a.evaluate(()=>store.load())).some(p=>p.id===memberId),false);
    const restoredMember=await profile(null,{subject,cloud:true,local:'alice-new-pc'});
    const restoredByCloud=await restoredMember.evaluate(async()=>{await store.sync();return store.load();});
    assert.equal(restoredByCloud.length,1);assert.equal(restoredByCloud[0].id,memberId);
    assert.deepEqual(await restoredMember.evaluate(id=>store.status(id),memberId),{browser:'saved',pc:'saved',cloud:'saved'});
    assert.equal((await vaultRequest(join(folder,'alice-new-pc'),key,'get',{id:memberId})).record.revision,1);
    await member.evaluate(async()=>{const [p]=await store.load();p.name='First device edit';await store.save(p);});
    await restoredMember.evaluate(async()=>{const [p]=await store.load();p.name='Second device edit';await store.save(p);await store.sync();});
    await member.evaluate(()=>store.sync());
    const mergedDevices=await member.evaluate(()=>store.load());
    assert.equal(mergedDevices.length,2);
    assert.ok(mergedDevices.some(p=>p.id===memberId&&p.name==='First device edit'));
    assert.ok(mergedDevices.some(p=>p.name==='Second device edit (복구 사본)'));
    await restoredMember.evaluate(()=>store.sync());
    assert.deepEqual((await restoredMember.evaluate(()=>store.load())).map(p=>p.name).sort(),mergedDevices.map(p=>p.name).sort());
    const localOnly=await profile(null,{subject:randomBytes(32).toString('base64url'),local:'local-only'});
    assert.deepEqual(await localOnly.evaluate(async()=>{await store.sync();return store.load();}),[]);
    const obsolete=randomUUID();
    await member.evaluate(async id=>{const p={id,brief:'폐기할 내용',name:'삭제 후보'};await store.save(p);p.stage=2;await store.save(p);},obsolete);
    await restoredMember.evaluate(async id=>{await store.sync();window.stale=(await store.load()).find(p=>p.id===id);},obsolete);
    const erased=await member.evaluate(async id=>{
      const p=(await store.load()).find(p=>p.id===id);
      const pc=store.pc,cloud=store.cloud;store.pc={...pc,api:async()=>{throw Error('offline')}};store.cloud={...cloud,api:async()=>{throw Error('offline')}};
      const result=await store.remove(p);store.pc=pc;store.cloud=cloud;
      const marker=await store.decode(await store.read(id));
      return {result,marker,visible:(await store.load()).some(x=>x.id===id)};
    },obsolete);
    assert.equal(erased.visible,false);assert.equal(erased.result.backupPending,true);
    assert.deepEqual(Object.keys(erased.marker).sort(),['brief','deleted','id','revision']);assert.equal(erased.marker.brief,'');
    await restoredMember.evaluate(async()=>{stale.name='Concurrent offline branch';await store.save(stale);stale.stage=4;await store.save(stale);});
    await member.evaluate(()=>store.sync());await restoredMember.evaluate(()=>store.sync());
    const newlySignedIn=await profile(null,{subject,cloud:true,local:'alice-after-delete'});
    for(const page of [member,restoredMember,newlySignedIn]){
      const names=await page.evaluate(async()=>{await store.sync();return (await store.load()).map(p=>p.name).sort();});
      assert.deepEqual(names,mergedDevices.map(p=>p.name).sort(),'A deleted record or conflict copy must not reappear after login');
    }
    await assert.rejects(restoredMember.evaluate(()=>store.save(stale)),/삭제한 프로젝트/);
    for(const directory of [join(folder,'alice-pc'),join(folder,'cloud',subject),join(folder,'alice-new-pc')]){
      assert.equal((await vaultRequest(directory,key,'get',{id:obsolete})).record.deleted,true);
      assert.equal((await readdir(join(directory,'.private','project-vault',obsolete))).filter(f=>f.endsWith('.json')).length,1);
    }
    const retrySubject=randomBytes(32).toString('base64url'), retryId=randomUUID();
    const interrupted=await profile(null,{subject:retrySubject,cloud:true,local:'retry-PC'});
    const receipts=await interrupted.evaluate(async id=>{
      const cloud=store.cloud.api;let disconnected=true;
      store.setCloud((...args)=>{
        if(disconnected)throw Object.assign(new Error('offline'),{transport:true});
        return cloud(...args);
      },cloud);
      const project={id,brief:'타임라인 복원',log:[{title:'기획 완료'}]};
      await store.save(project);
      const pending=store.status(id);
      disconnected=false;await store.retryBackups();
      const confirmed=store.status(id);
      store.setCloud(null,cloud);const disabled=store.status(id);
      store.setCloud(null,null);const unavailable=store.status(id);
      return {pending,confirmed,disabled,unavailable,notice:store.notice};
    },retryId);
    assert.deepEqual(receipts.pending,{browser:'saved',pc:'saved',cloud:'pending'});
    assert.deepEqual(receipts.confirmed,{browser:'saved',pc:'saved',cloud:'saved'});
    assert.equal(receipts.disabled.cloud,'off');assert.equal(receipts.unavailable.cloud,'unavailable');assert.equal(receipts.notice,'');
    const revisit=await profile(null,{subject:retrySubject,cloud:true,local:'retry-new-PC'});
    const recovered=await revisit.evaluate(async()=>{await store.sync();return (await store.load())[0];});
    assert.equal(recovered.log[0].title,'기획 완료');assert.equal(recovered.revision,1);
    console.log('Passed encrypted backups, account isolation, conflict recovery, permanent offline deletion, stale device protection and fresh login.');
  } finally {
    await browser.close();
    await rm(folder,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
