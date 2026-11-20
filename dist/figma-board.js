(() => {
  'use strict';

  const t=(ko,en)=>window.OfficeLocale?.lang==='en'?en:ko;
  // Keep an unfinished edit across stage renders. Login changes clear every draft.
  let owner;
  const sessions=new Map();

  function figmaLink(value) {
    if(typeof value!=='string'||value.length>2048)return null;
    let source;
    try {source=new URL(value.trim());}catch{return null;}
    if(source.protocol!=='https:'||!['figma.com','www.figma.com'].includes(source.hostname)||source.port||source.username||source.password)return null;
    const path=/^\/(design|file|proto)\/([a-zA-Z0-9]{1,128})(?:\/[^/]+)?\/?$/.exec(source.pathname);
    if(!path)return null;
    const url=new URL('https://www.figma.com/'+(path[1]==='file'?'design':path[1])+'/'+path[2]);
    // File names and sharing/tracking parameters aren't needed to locate the frame.
    const nodeParams=path[1]==='proto'?['node-id','starting-point-node-id']:['node-id'];
    for(const name of nodeParams){
      const id=source.searchParams.get(name);
      if(id&&/^\d{1,16}[:-]\d{1,16}$/.test(id))url.searchParams.set(name,id);
    }
    if(path[1]==='proto'){
      const scaling=source.searchParams.get('scaling');
      if(['contain','scale-down','min-zoom','scale-down-width','fit-width','free'].includes(scaling))url.searchParams.set('scaling',scaling);
      const contentScaling=source.searchParams.get('content-scaling');
      if(['fixed','responsive'].includes(contentScaling))url.searchParams.set('content-scaling',contentScaling);
    }
    const embed=new URL(url);embed.hostname='embed.figma.com';embed.searchParams.set('embed-host','me-owner');
    return {url:url.href,embed:embed.href};
  }

  function mount(canvas,project,save) {
    const account=window.OfficeConnection?.workspace?.subject;
    if(owner!==account){sessions.clear();owner=account;}
    const initial=figmaLink(project.figmaUrl);
    let state=sessions.get(project.id);
    if(!state){
      state={view:initial?'figma':'native',draft:null,editing:false,saving:false,error:'',status:''};
      sessions.set(project.id,state);
    }
    const prefix=canvas.closest('.board-embedded')?'dock':'board';
    const tabs=document.createElement('div');
    tabs.className='board-view-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label',t('보드 보기','Board view'));
    const figma=document.createElement('section');figma.className='board-figma';
    const panels={native:canvas,figma};
    const buttons={};
    for(const [key,label] of [['native',t('화면 보드','Screen board')],['figma','Figma']]){
      const button=document.createElement('button');
      button.type='button';button.setAttribute('role','tab');button.textContent=label;button.dataset.boardView=key;
      button.id=prefix+'-'+key+'-tab';const panel=panels[key];panel.id=prefix+'-'+key+'-panel';
      button.setAttribute('aria-controls',panel.id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);
      tabs.append(button);buttons[key]=button;
    }
    canvas.before(tabs);canvas.after(figma);
    figma.innerHTML=`<div class="board-figma-tools">
      <a data-original target="_blank" rel="noopener noreferrer">${t('Figma에서 열기','Open in Figma')} ↗</a>
      <button type="button" data-edit>${t('링크 변경','Edit link')}</button></div>
      <form novalidate><label>${t('Figma 공유 링크','Figma share link')}
        <input type="text" inputmode="url" autocomplete="off" spellcheck="false" maxlength="2048" placeholder="https://www.figma.com/design/…" data-figma-url></label>
        <div class="board-figma-actions"><button type="submit">${t('링크 연결','Connect link')}</button>
        <button type="button" data-cancel>${t('취소','Cancel')}</button>
        <button type="button" data-clear>${t('연결 해제','Disconnect')}</button></div>
      </form>
      <p class="board-figma-status" role="status" aria-live="polite"></p>
      <div class="board-figma-screen"></div>
      <div class="board-figma-help"><p>${t('Figma의 공유 권한이 적용됩니다. 비공개 파일은 권한이 있는 Figma 계정으로 로그인해 주세요.','Figma sharing permissions apply. For a private file, sign in to a Figma account that has access.')}</p>
      <a href="/samples/bookshop/compare.html" target="_blank" rel="noopener noreferrer">${t('동네책방 예시','Bookshop example')} ↗</a></div>`;
    const form=figma.querySelector('form'), input=form.querySelector('input'), tools=figma.querySelector('.board-figma-tools');
    const original=figma.querySelector('[data-original]'),edit=figma.querySelector('[data-edit]');
    const cancel=form.querySelector('[data-cancel]'),clear=form.querySelector('[data-clear]');
    const status=figma.querySelector('[role=status]'),screen=figma.querySelector('.board-figma-screen');
    status.id=prefix+'-figma-status';input.setAttribute('aria-describedby',status.id);
    let frame;
    function draw(){
      const link=figmaLink(project.figmaUrl);
      for(const [key,panel] of Object.entries(panels)){
        const selected=state.view===key;
        panel.hidden=!selected;buttons[key].setAttribute('aria-selected',String(selected));buttons[key].tabIndex=selected?0:-1;
      }
      tools.hidden=!link;edit.hidden=state.editing;form.hidden=!!link&&!state.editing;
      if(link)original.href=link.url;else original.removeAttribute('href');
      cancel.hidden=clear.hidden=!link;
      const value=state.draft??link?.url??'';
      if(input.value!==value)input.value=value;
      for(const control of form.elements)control.disabled=state.saving;
      input.setAttribute('aria-invalid',String(Boolean(state.invalid)));
      const message=state.saving?t('저장 중…','Saving…'):state.error||state.status;
      if(status.textContent!==message)status.textContent=message;
      if(!link){screen.replaceChildren();frame=null;}
      else if(state.view==='figma'&&frame?.src!==link.embed){
        frame=document.createElement('iframe');frame.title=t('프로젝트 Figma 시안','Project Figma design');
        frame.referrerPolicy='no-referrer';frame.allowFullscreen=true;frame.src=link.embed;screen.replaceChildren(frame);
      }
    }
    state.refresh=draw;
    state.focusResult=()=>{
      if(state.view==='figma' && (document.activeElement===document.body || form.contains(document.activeElement))){
        (state.editing||!project.figmaUrl?input:edit).focus({preventScroll:true});
      }
    };
    function switchTo(key){state.view=key;draw();}
    for(const [key,button] of Object.entries(buttons)){
      button.onclick=()=>switchTo(key);
      button.onkeydown=e=>{
        const next=e.key==='Home'?'native':e.key==='End'?'figma':['ArrowLeft','ArrowRight'].includes(e.key)?(key==='native'?'figma':'native'):null;
        if(next){e.preventDefault();switchTo(next);buttons[next].focus();}
      };
    }
    input.oninput=()=>{state.draft=input.value;state.invalid=false;state.error=state.status='';draw();};
    edit.onclick=()=>{state.editing=true;state.status='';draw();input.focus();};
    cancel.onclick=()=>{state.editing=false;state.draft=null;state.invalid=false;state.error=state.status='';draw();edit.focus();};
    async function persist(url){
      if(state.saving)return;
      state.saving=true;state.invalid=false;state.error=state.status='';draw();
      try{
        const result=await save(url);
        state.editing=false;state.draft=null;
        state.status=result?.backupPending?t('이 브라우저에 저장했습니다. 백업 동기화 대기 중입니다.','Saved in this browser. Backup sync is pending.'):
          url?t('링크를 저장했습니다.','Link saved.'):t('연결을 해제했습니다.','Link disconnected.');
      }catch(error){
        state.error=error?.message||t('링크를 저장하지 못했습니다. 다시 시도해 주세요.','Could not save the link. Please try again.');
      }finally{
        state.saving=false;state.refresh?.();state.focusResult?.();
      }
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const link=figmaLink(input.value);
      if(!link){state.invalid=true;state.error=t('Figma 디자인 또는 프로토타입의 공유 링크를 입력해 주세요.','Enter a Figma design or prototype share link.');draw();input.focus();return;}
      void persist(link.url);
    };
    clear.onclick=()=>{void persist('');};
    draw();
    const restore=state.restoreFocus;
    delete state.restoreFocus;
    if(restore && document.activeElement===document.body){
      if(restore.input && !figma.hidden && !form.hidden && !input.disabled){
        input.focus({preventScroll:true});input.setSelectionRange(restore.start,restore.end);
      }else if(restore.tab){buttons[restore.tab].focus({preventScroll:true});}
    }
    return ()=>{
      if(state.refresh!==draw)return;
      const active=document.activeElement;
      if(active===input)state.restoreFocus={input:true,start:input.selectionStart,end:input.selectionEnd};
      else if(tabs.contains(active))state.restoreFocus={tab:active.dataset.boardView};
      // Only a synchronous re-render should reclaim focus. A later visit starts at the page heading.
      const queued=state.restoreFocus;
      queueMicrotask(()=>{if(state.restoreFocus===queued)delete state.restoreFocus;});
      delete state.refresh;delete state.focusResult;
    };
  }

  window.OfficeFigmaBoard=Object.freeze({mount});
})();
