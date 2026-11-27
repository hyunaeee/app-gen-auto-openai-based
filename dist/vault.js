(() => {
  'use strict';
  const binary = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
  function base64(value) {
    const bytes = new Uint8Array(value);
    let result = '';
    for (let i = 0; i < bytes.length; i += 16384) result += String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(result);
  }
  const same = (left,right) => !left || !right ? left === right :
    left.revision === right.revision && base64(left.iv) === base64(right.iv);
  async function digest(row) {
    const iv = new Uint8Array(row.iv), data = new Uint8Array(row.data);
    const combined = new Uint8Array(iv.length + data.length);
    combined.set(iv);
    combined.set(data, iv.length);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',combined)),b=>b.toString(16).padStart(2,'0')).join('');
  }
  class ProjectVault {
    constructor(api, warn, changed, onReceipt) {
      this.pc = {field:'base',name:'개인 PC',api};
      this.cloud = null;
      this.notices = new Map();
      this.warn = warn;
      this.changed = changed;
      this.onReceipt = onReceipt;
      this.receipts = new Map();
      this.retryIds = new Set();
      this.versions = new WeakMap();
      this.needsMerge = new Set();
      this.queue = Promise.resolve();
    }
    sequence(fn) {
      const result = this.queue.catch(()=>{}).then(fn);
      this.queue = result;
      return result;
    }
    get notice(){return [...this.notices.values()].join(' · ');}
    status(id){
      const receipt=this.receipts.get(id);
      return {browser:receipt?'saved':'pending',pc:receipt?.pc?'saved':'pending',
        cloud:this.cloud?(receipt?.cloud?'saved':'pending'):this.deletionCloud?'off':'unavailable'};
    }
    track(row){
      if(!row)return;
      const previous=this.receipts.get(row.id);
      if(row.deleted){this.receipts.delete(row.id);return;}
      const receipt={pc:!!row.tag&&row.base===row.tag,cloud:!!row.tag&&row.cloudBase===row.tag};
      this.receipts.set(row.id,receipt);
      if(!previous||previous.pc!==receipt.pc||previous.cloud!==receipt.cloud)this.onReceipt?.(row.id);
    }
    setCloud(api,deletionApi){
      this.cloud=api?{field:'cloudBase',name:'계정 클라우드',api}:null;
      this.deletionCloud=!api&&deletionApi?{field:'cloudBase',name:'계정 클라우드',api:deletionApi}:null;
      this.notices.delete('cloudBase');
    }
    async open(key,guestId) {
      if(guestId!==undefined&&!/^[A-Za-z0-9_-]{43}$/.test(guestId))throw new Error('계정의 작업 공간을 확인할 수 없습니다.');
      this.subject=window.OfficeConnection?.workspace?.subject;
      const raw = binary(key.replace(/-/g,'+').replace(/_/g,'/'));
      this.key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
      this.db = await new Promise((resolve,reject)=>{
        const req = indexedDB.open(guestId?'naoner-workspace-'+guestId:'little-office-v1',1);
        req.onupgradeneeded = () => req.result.createObjectStore('projects',{keyPath:'id'});
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    read(id) {
      return new Promise((resolve,reject)=>{
        const store = this.db.transaction('projects').objectStore('projects');
        const request = id ? store.get(id) : store.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    // No crypto/network awaits inside an IndexedDB transaction. Match the exact observed row.
    compareAndPut(id, expected, next, copy) {
      return new Promise((resolve,reject)=>{
        let applied = false;
        const tx = this.db.transaction('projects','readwrite'), store = tx.objectStore('projects');
        const get = store.get(id);
        get.onsuccess = () => {
          if (!same(get.result,expected) || get.result?.base !== expected?.base || get.result?.cloudBase !== expected?.cloudBase) return;
          if (copy) store.add(copy);
          store.put(next);
          applied = true;
        };
        tx.oncomplete = () => {
          if(applied){this.track(next);if(copy)this.track(copy);}
          resolve(applied);
        };
        tx.onabort = tx.onerror = () => reject(tx.error || new Error('브라우저에 저장하지 못했습니다.'));
      });
    }
    async decode(row) {
      const data = await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv},this.key,row.data);
      const p = JSON.parse(new TextDecoder().decode(data));
      if (p.id !== row.id || p.revision !== row.revision || typeof p.brief !== 'string') throw new Error('저장 기록의 식별 정보가 일치하지 않습니다.');
      this.versions.set(p,{revision:row.revision,iv:row.iv});
      return p;
    }
    async encode(project, base) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({name:'AES-GCM',iv},this.key,new TextEncoder().encode(JSON.stringify(project)));
      const row = {id:project.id,revision:project.revision,iv,data,base};
      if(project.deleted===true)row.deleted=true;
      row.tag = await digest(row);
      return row;
    }
    async load(previous = [], skip = ()=>false) {
      const projects = [];
      for (const row of await this.read()) {
        this.track(row);
        if(row.deleted)continue;
        const p = previous.find(item=>item.id===row.id);
        if (p && (skip(row.id) || same(row,this.versions.get(p)))) projects.push(p);
        else {
          try { const restored=await this.decode(row);if(!restored.deleted)projects.push(restored); }
          catch { this.warn('열 수 없는 암호화 기록을 보존했습니다. 이 프로젝트를 만든 설치 키를 확인하세요.'); }
        }
      }
      return projects;
    }
    async push(backend,row,tag,base=row[backend.field] ?? null) {
      const {record} = await backend.api('vault/put',{id:row.id,revision:row.revision,iv:base64(row.iv),data:base64(row.data),base,...(row.deleted?{deleted:true}:{})});
      const alreadyDeleted=row.deleted && record?.deleted===true;
      if(row.deleted&&!alreadyDeleted)throw new Error('새 실행기를 연결하면 이전 백업 파일의 삭제까지 마칩니다.');
      if (record?.id !== row.id || (!alreadyDeleted && (record.tag!==tag || record.revision!==row.revision))) throw new Error('실행기가 백업 완료를 확인하지 못했습니다.');
      await this.compareAndPut(row.id,row,{...row,tag,[backend.field]:tag});
    }
    retryLater(id,error){
      if(!error?.transport&&error?.code!=='storage_unavailable')return;
      this.retryIds.add(id);
      if(this.retryTimer)return;
      this.retryDelay=Math.min((this.retryDelay||2500)*2,60000);
      this.retryTimer=setTimeout(()=>{
        this.retryTimer=null;
        void this.retryBackups().catch(error=>this.warn(error.message));
      },this.retryDelay);
    }
    async retryBackups(){
      // A transmission retry only publishes the last encrypted local revision.
      // Remote divergence is resolved by the usual sync, outside active generation.
      const ids=[...this.retryIds];
      this.retryIds.clear();
      if(this.subject&&window.OfficeConnection?.workspace?.subject!==this.subject)return;
      await this.sequence(async()=>{
        const confirmed=new Set();
        for(const id of ids){
          for(const backend of [this.pc,this.cloud||this.deletionCloud].filter(Boolean)){
            const row=await this.read(id);
            if(!row||backend!==this.pc&&backend!==(this.cloud||this.deletionCloud)||
              (!row.deleted&&backend===this.deletionCloud)||row.tag&&row[backend.field]===row.tag)continue;
            if(this.subject&&window.OfficeConnection?.workspace?.subject!==this.subject)return;
            try{await this.push(backend,row,row.tag||await digest(row));confirmed.add(backend);}
            catch(error){
              if(error.code==='vault_conflict'){this.needsMerge.add(id);this.changed(id);}
              else this.retryLater(id,error);
            }
          }
        }
        if(confirmed.size){
          const rows=await this.read();
          for(const backend of confirmed){
            const scope=backend===this.deletionCloud?rows.filter(row=>row.deleted):rows;
            if(scope.every(row=>row.tag&&row[backend.field]===row.tag))this.notices.delete(backend.field);
          }
        }
      });
      if(!this.retryIds.size)this.retryDelay=0;
    }
    save(p, requestChange) {
      return this.write(p,requestChange && (project=>{project.stageRequests=requestChange(project.stageRequests || []);}));
    }
    saveFigmaUrl(p, url, kind) {
      return this.write(p,project=>{
        if(project.figmaUrl!==url)delete project.figmaReference;
        project.figmaUrl=url;
        if(kind==='screens'||kind==='prototype')project.figmaDraftKind=kind;else delete project.figmaDraftKind;
      });
    }
    saveFigmaReference(p, url, reference) {
      return this.write(p,project=>{
        if(project.figmaUrl!==url)throw new Error('Figma 링크가 변경되었습니다. 현재 프레임을 다시 선택해 주세요.');
        if(reference)project.figmaReference={...reference,url};
        else delete project.figmaReference;
      });
    }
    remove(p){
      return this.sequence(async()=>{
        const old=await this.read(p.id);
        if(!old||old.deleted)return {backupPending:false};
        if(!same(old,this.versions.get(p)))throw new Error('다른 탭이 이 프로젝트를 변경했습니다. 최신 목록에서 다시 확인해 주세요.');
        const marker=await this.encode({id:p.id,revision:old.revision+1,brief:'',deleted:true},old.base??null);
        marker.cloudBase=old.cloudBase??null;
        if(!await this.compareAndPut(p.id,old,marker))throw new Error('다른 탭이 먼저 저장했습니다. 최신 목록에서 다시 확인해 주세요.');
        this.changed(p.id);
        let backupPending=false;
        for(const backend of [this.pc,this.cloud||this.deletionCloud].filter(Boolean)){
          try{await this.push(backend,await this.read(p.id),marker.tag);}
          catch(error){backupPending=true;this.needsMerge.add(p.id);this.backupWarning(backend,error,true);this.retryLater(p.id,error);}
        }
        return {backupPending};
      });
    }
    async write(p, change) {
      return this.sequence(async()=>{
        const old = await this.read(p.id), seen = this.versions.get(p);
        if(old?.deleted)throw new Error('삭제한 프로젝트는 다시 저장할 수 없습니다.');
        if (!same(old,seen)) throw new Error('다른 탭이 이 기록을 갱신했습니다. 내 프로젝트에서 최신 작업을 열어 주세요.');
        const revision = (old?.revision || 0) + 1, updated = Date.now();
        let snapshot = p;
        if (change) {
          // Independently edited fields use the durable record while generation can have unfinished changes on p.
          snapshot = await this.decode(old);
          change(snapshot);
        }
        const row = await this.encode({...snapshot,revision,updated},old?.base ?? null);
        row.cloudBase = old?.cloudBase ?? null;
        if (!await this.compareAndPut(p.id,old,row)) throw new Error('다른 탭이 먼저 저장했습니다. 내 프로젝트에서 최신 작업을 열어 주세요.');
        Object.assign(p,{revision,updated});
        if (change) change(p);
        this.versions.set(p,{iv:row.iv,revision});
        let backupPending=false;
        for(const backend of [this.pc,this.cloud].filter(Boolean)){
          try {
            const current=await this.read(p.id);
            if(same(current,row))await this.push(backend,current,row.tag);
          }catch(e){backupPending=true;this.backupWarning(backend,e);this.retryLater(p.id,e);if(e.code==='vault_conflict')this.needsMerge.add(p.id);}
        }
        this.changed(p.id);
        return {backupPending};
      });
    }
    backupWarning(backend,error,deletion=false) {
      const detail = backend===this.pc && error.code === 'not_found' ? '실행기를 업데이트한 뒤 다시 여세요.' :
        error.code === 'vault_conflict' ? (deletion?'다음 연결에서 삭제를 동기화합니다.':'다음 동기화에서 두 버전을 보존합니다.') : error.message;
      this.notices.set(backend.field,backend.name+(deletion?' 삭제 동기화 대기 · ':' 백업 동기화 대기 · ')+detail);
      this.warn(this.notice);
    }
    async reconcile(backend,id, local, remote) {
      const field=backend.field;
      const tag = local && (local.tag || await digest(local));
      if (local && remote?.tag === tag && (!local.deleted||remote.deleted)) {
        if (local[field] !== tag) await this.compareAndPut(id,local,{...local,tag,[field]:tag});
        return;
      }
      if(local?.deleted){
        if(remote?.deleted){
          if(local[field]!==tag)await this.compareAndPut(id,local,{...local,[field]:tag});
        }else{
          let marker=local;
          if(remote&&remote.tag!==tag&&remote.revision>=local.revision){
            const renewed=await this.encode({id,brief:'',deleted:true,revision:remote.revision+1},local.base??null);
            marker={...renewed,cloudBase:local.cloudBase??null};
            if(!await this.compareAndPut(id,local,marker))return;
          }
          await this.push(backend,marker,marker.tag,remote?.tag??null);
        }
        return;
      }
      let canAdvance=local&&remote&&local[field]===remote.tag&&local.revision>remote.revision;
      const peer=backend===this.pc?this.cloud:this.pc;
      if(!canAdvance && local && remote && !remote.deleted && local.revision>remote.revision && peer && local[peer.field]===tag){
        const proof=await peer.api('vault/get',{id,known:remote.tag});
        canAdvance=proof.record?.tag===tag && proof.containsKnown===true;
      }
      if (local && (!remote || canAdvance&&!remote.deleted)) {
        await this.decode(local);
        await this.push(backend,local,tag,remote?.tag ?? null);
        return;
      }
      if (!remote) return;
      const {record,containsKnown} = await backend.api('vault/get',{id,known:tag});
      let next = {id:record.id,revision:record.revision,iv:binary(record.iv),data:binary(record.data).buffer,tag:record.tag,base:local?.base??null,cloudBase:local?.cloudBase??null,[field]:record.tag};
      if (id !== next.id || next.tag !== await digest(next)) throw new Error('암호화 백업 검증에 실패했습니다.');
      const incoming=await this.decode(next);
      if(Boolean(record.deleted)&&incoming.deleted!==true)throw new Error('삭제 기록을 확인할 수 없습니다.');
      if(incoming.deleted===true){
        next.deleted=true;
        if(await this.compareAndPut(id,local,next)){this.changed(id);return true;}
        return;
      }
      if (local && next.tag === tag) {
        await this.compareAndPut(id,local,{...local,[field]:tag,tag});
        return;
      }
      let copy;
      if (local && (!containsKnown || next.revision <= local.revision)) {
        const p = await this.decode(local);
        const recovered = {...p,id:crypto.randomUUID(),name:(p.name || p.brief)+' (복구 사본)',revision:1,paused:true};
        copy = await this.encode(recovered,null);
        // Give the resolved head a successor revision both replicas can accept.
        if(this.cloud){
          const merged=await this.encode({...incoming,revision:Math.max(next.revision,local.revision)+1},next.base);
          next={...merged,cloudBase:next.cloudBase};
        }
      }
      if (!await this.compareAndPut(id,local,next,copy)) return;
      this.changed(id);
      if (copy) {
        this.warn('다른 브라우저의 작업과 겹쳐 이 브라우저의 작업을 복구 사본으로 보관했습니다.');
        await this.push(backend,copy,copy.tag);
        if(this.cloud)await this.push(backend,next,next.tag);
      }
      return true;
    }
    async syncBackend(backend,skip,knownRecords){
        this.notices.delete(backend.field);
        let imported=false;
        let records;
        try {
          records=knownRecords??(await backend.api('vault/list',{})).records;
          if(!Array.isArray(records))throw new Error('저장된 프로젝트 목록을 확인할 수 없습니다.');
        }
        catch (e) { this.backupWarning(backend,e); return; }
        const local = new Map((await this.read()).map(r=>[r.id,r]));
        const remote = new Map(records.map(r=>[r.id,r]));
        for (const id of new Set([...local.keys(),...remote.keys()])) {
          if (skip(id)) continue;
          try { if(await this.reconcile(backend,id,local.get(id),remote.get(id)))imported=true; this.needsMerge.delete(id); }
          catch (e) { this.backupWarning(backend,e,Boolean(local.get(id)?.deleted||remote.get(id)?.deleted)); }
        }
        return imported;
    }
    sync(skip = ()=>false) {
      return this.sequence(async()=>{
        let cloudRecords;
        if(this.pc&&this.cloud){
          try{
            ({records:cloudRecords}=await this.cloud.api('vault/list',{}));
            // A divergent PC must see remote deletions before it creates conflict copies.
            for(const record of cloudRecords)if(record.deleted&&!skip(record.id))await this.reconcile(this.cloud,record.id,await this.read(record.id),record);
          }catch(error){this.backupWarning(this.cloud,error);}
        }
        if(this.pc)await this.syncBackend(this.pc,skip);
        if(this.cloud && await this.syncBackend(this.cloud,skip,cloudRecords) && this.pc)await this.syncBackend(this.pc,skip);
        if(this.deletionCloud){
          for(const row of await this.read())if(row.deleted&&row.cloudBase!==row.tag){
            try{await this.push(this.deletionCloud,row,row.tag);}
            catch(error){this.backupWarning(this.deletionCloud,error,true);}
          }
        }
      });
    }
  }
  window.OfficeProjectVault = ProjectVault;
})();
