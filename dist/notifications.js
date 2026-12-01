(() => {
  'use strict';

  const validSubject = s => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s);
  const validId = s => typeof s === 'string' && /^(?:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/.test(s);
  const pref = subject => 'mo.notifications.v1.' + subject;
  const tag = (subject, id) => 'mo-finished:' + subject + ':' + id;
  const current = subject => validSubject(subject) && window.OfficeConnection?.workspace?.subject === subject;
  const supported = () => window.isSecureContext && 'Notification' in window &&
    'serviceWorker' in navigator && 'indexedDB' in window && typeof Notification.requestPermission === 'function';
  function optedIn(subject) {
    try { return current(subject) && localStorage.getItem(pref(subject)) === 'on'; }
    catch { return false; }
  }

  async function registration() {
    const reg = await navigator.serviceWorker.register('/sw.js', {scope:'/'});
    if (reg.active?.state === 'activated') return reg;
    let timer;
    try {
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => {timer=setTimeout(() => reject(Error('알림 연결이 지연되고 있습니다. 다시 시도해 주세요.')),12000);})
      ]);
    } finally { clearTimeout(timer); }
  }

  // An IndexedDB add is atomic even when two tabs complete the same saved project.
  async function deliveryRecord(key, reserve) {
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('mo-notification-deliveries-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('projects');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('projects','readwrite'), store=tx.objectStore('projects');
        let duplicate=false;
        if(reserve){
          const request=store.add(true,key);
          request.onerror=event=>{
            if(request.error?.name==='ConstraintError'){duplicate=true;event.preventDefault();event.stopPropagation();}
          };
        } else store.delete(key);
        tx.oncomplete=()=>resolve(!duplicate);
        tx.onabort=()=>reject(tx.error || Error('알림 기록을 저장할 수 없습니다.'));
      });
    } finally { db.close(); }
  }
  async function completed({subject,id,revision,name}={}) {
    if (!supported() || !optedIn(subject) || Notification.permission !== 'granted' ||
        !validId(id) || !Number.isSafeInteger(revision) || revision<1) return false;
    const key=tag(subject,id);
    let reserved=false;
    try {
      const reg=await registration();
      if (!optedIn(subject) || Notification.permission!=='granted') return false;
      reserved=await deliveryRecord(key,true);
      if(!reserved)return false;
      if(!optedIn(subject) || Notification.permission!=='granted'){
        await deliveryRecord(key,false);
        return false;
      }
      const label=typeof name==='string' ? name.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,70) : '';
      await reg.showNotification('MO · 제작 완료',{
        body:label ? label+' 프로젝트의 출시 준비가 끝났습니다.' : '프로젝트의 출시 준비가 끝났습니다.',
        tag:key, data:{id}, icon:'/assets/mark.svg'
      });
      return true;
    } catch {
      // Ability to display a desktop notification does not determine project completion.
      if(reserved)await deliveryRecord(key,false).catch(()=>{});
      return false;
    }
  }

  // A build that stopped while the owner was looking elsewhere. Shown every time it stops; a later one replaces the earlier one for that project.
  async function stopped({subject,id,name,stage}={}) {
    if (!supported() || !optedIn(subject) || Notification.permission !== 'granted' || !validId(id)) return false;
    try {
      const reg=await registration();
      if (!optedIn(subject) || Notification.permission!=='granted') return false;
      const clean=value=>typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,70) : '';
      const label=clean(name), where=clean(stage);
      await reg.showNotification('MO · 확인 필요',{
        body:(label ? label+' 프로젝트 제작이 ' : '프로젝트 제작이 ')+(where ? where+' 단계에서 ' : '')+'멈췄습니다. 열어서 확인해 주세요.',
        tag:tag(subject,id)+':stopped', data:{id}, icon:'/assets/mark.svg'
      });
      return true;
    } catch { return false; }
  }

  function mount(host, subject) {
    host.innerHTML='<div class="title"><div><h1>컴퓨터 알림</h1><p>프로젝트의 출시 준비가 끝나거나 제작이 중간에 멈추면 이 컴퓨터에 프로젝트 이름을 표시합니다.</p></div></div>'+
      '<section class="member-panel"><h2>제작 완료·멈춤 알림</h2><p class="notification-info">제작이 진행되는 동안 작업실 탭과 개인 실행기를 열어 두세요. 알림을 누르면 해당 프로젝트로 이동합니다.</p>'+
      '<div class="actions"><button type="button" class="quiet"></button><span role="status" aria-live="polite"></span></div></section>';
    const button=host.querySelector('button'), status=host.querySelector('[role="status"]');
    function render(message='') {
      const active=optedIn(subject), available=supported() && current(subject);
      const permission=available ? Notification.permission : '';
      button.textContent=active?'완료 알림 끄기':'완료 알림 켜기';
      button.setAttribute('aria-pressed',String(active&&permission==='granted'));
      button.disabled=!available || (!active && permission==='denied');
      status.textContent=message || (!available?'이 브라우저에서 컴퓨터 알림을 사용할 수 없습니다.' :
        permission==='denied'?'알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 알림을 허용해 주세요.' :
        active && permission==='granted'?'이 브라우저에서 활성화되어 있습니다.' : '현재 꺼져 있습니다.');
    }
    button.onclick=async()=>{
      if(!current(subject))return render('계정이 바뀌었습니다. 작업실을 다시 열어 주세요.');
      const turningOff=optedIn(subject);
      button.disabled=true;
      try {
        if(turningOff){
          localStorage.removeItem(pref(subject));
          const reg=await navigator.serviceWorker.getRegistration('/');
          const open=await reg?.getNotifications();
          open?.filter(note=>note.tag.startsWith('mo-finished:'+subject+':')).forEach(note=>note.close());
        } else {
          // Browsers require requestPermission() in a direct user gesture.
          const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
          if(permission!=='granted')return render(permission==='default'?'알림을 켜려면 브라우저 요청에서 허용을 선택해 주세요.':'');
          await registration();
          if(!current(subject))return render('계정이 바뀌었습니다. 작업실을 다시 열어 주세요.');
          localStorage.setItem(pref(subject),'on');
        }
        render();
      } catch { render('이 브라우저의 알림 또는 저장 공간 설정을 확인한 후 다시 시도해 주세요.'); }
    };
    render();
  }
  window.OfficeNotifications=Object.freeze({mount,completed,stopped});
})();
