(() => {
  'use strict';

  const t=(ko,en)=>window.OfficeLocale?.lang==='en'?en:ko;
  // Keep an unfinished edit across stage renders. Login changes clear every draft.
  let owner;
  const sessions=new Map();
  async function sendDraftCapture(result){
    const frame=document.createElement('iframe');frame.title=t('Figma로 화면 전송','Transfer screens to Figma');
    frame.setAttribute('sandbox','allow-scripts');frame.tabIndex=-1;
    // Chromium suspends animation frames in offscreen cross-origin frames. Keep the
    // transfer preview visible until Figma has taken its layout measurements.
    const preview=document.createElement('aside');preview.className='figma-transfer-preview';
    const heading=document.createElement('strong');heading.textContent=t('Figma로 보내는 화면','Sending screens to Figma');preview.append(heading,frame);
    const channel=new MessageChannel();let timer,ready;
    try{
      await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error(t('Figma 전송 시간이 지났습니다. 시안 만들기를 다시 눌러 주세요.','The transfer timed out. Create the prototype again to resume.'))),90000);
        ready=event=>{
          if(event.source!==frame.contentWindow||event.data?.moFigmaCapture!=='ready')return;
          window.removeEventListener('message',ready);
          frame.contentWindow.postMessage({captureId:result.captureId,promptId:result.promptId,layout:result.layout},'*',[channel.port2]);
        };
        channel.port1.onmessage=event=>event.data==='submitted'?resolve():reject(Error(t('Figma로 화면을 보내지 못했습니다. 다시 시도해 주세요.','Could not transfer screens to Figma. Please retry.')));
        window.addEventListener('message',ready);frame.src='/api/figma/capture';document.body.append(preview);
      });
    }finally{clearTimeout(timer);window.removeEventListener('message',ready);channel.port1.close();preview.remove();}
  }

  function figmaLink(value) {
    if(typeof value!=='string'||value.length>2048)return null;
    let source;
    try {source=new URL(value.trim());}catch{return null;}
    if(source.protocol!=='https:'||!['figma.com','www.figma.com'].includes(source.hostname)||source.port||source.username||source.password)return null;
    const path=/^\/(design|file|proto)\/([a-zA-Z0-9]{1,128})(?:\/branch\/([a-zA-Z0-9]{1,128}))?(?:\/[^/]+)?\/?$/.exec(source.pathname);
    if(!path)return null;
    const url=new URL('https://www.figma.com/'+(path[1]==='file'?'design':path[1])+'/'+(path[3]||path[2]));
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

  function mount(canvas,project,save,saveReference) {
    const account=window.OfficeConnection?.workspace?.subject;
    if(owner!==account){sessions.clear();owner=account;}
    let state=sessions.get(project.id);
    if(!state){
      state={view:'native',draft:null,editing:false,saving:false,error:'',status:''};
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
    figma.innerHTML=`<div class="figma-create-panel">
      <strong>${t('기획으로 Figma 시안 만들기','Create a Figma prototype from your plan')}</strong>
      <p>${t('프로젝트의 화면과 버튼을 편집 가능한 Figma 파일로 만듭니다.','Create editable screens and link their buttons in your Figma workspace.')}</p>
      <label data-team-label hidden>${t('저장할 Figma 팀','Figma team')} <select data-figma-team></select></label>
      <button type="button" data-create-figma>${t('Figma 시안 만들기','Create Figma prototype')}</button>
      <a href="https://chatgpt.com/#settings/Connectors" target="_blank" rel="noopener noreferrer" data-connect-figma hidden>${t('ChatGPT에서 Figma 연결','Connect Figma in ChatGPT')} ↗</a>
      </div><div class="board-figma-tools">
      <a data-original target="_blank" rel="noopener noreferrer">${t('Figma에서 열기','Open in Figma')} ↗</a>
      <a data-prototype target="_blank" rel="noopener noreferrer">${t('프로토타입 재생','Play prototype')} ↗</a>
      <button type="button" data-edit>${t('링크 변경','Edit link')}</button></div>
      <form novalidate><label>${t('Figma 공유 링크','Figma share link')}
        <input type="text" inputmode="url" autocomplete="off" spellcheck="false" maxlength="2048" placeholder="https://www.figma.com/design/…" data-figma-url></label>
        <div class="board-figma-actions"><button type="submit">${t('링크 연결','Connect link')}</button>
        <button type="button" data-cancel>${t('취소','Cancel')}</button>
        <button type="button" data-clear>${t('연결 해제','Disconnect')}</button></div>
      </form>
      <div class="board-figma-reference" data-figma-reference hidden>
        <span data-reference-summary></span>
        <button type="button" data-use-frame>${t('제작에 사용','Use in build')}</button>
        <button type="button" data-remove-frame>${t('제작 참고에서 제외','Remove from build')}</button>
      </div>
      <p class="board-figma-status" role="status" aria-live="polite"></p>
      <div class="board-figma-screen"></div>
      <div class="board-figma-help"><p>${t('Figma의 공유 권한이 적용됩니다. 비공개 파일은 권한이 있는 Figma 계정으로 로그인해 주세요.','Figma sharing permissions apply. For a private file, sign in to a Figma account that has access.')}</p>
      <a href="#connections">${t('외부 프레임을 참고할 계정 연결','Connect an account for frame references')}</a> · <a href="/samples/bookshop/compare.html" target="_blank" rel="noopener noreferrer">${t('동네책방 예시','Bookshop example')} ↗</a></div>`;
    const form=figma.querySelector('form'), input=form.querySelector('input'), tools=figma.querySelector('.board-figma-tools');
    const original=figma.querySelector('[data-original]'),edit=figma.querySelector('[data-edit]'),play=figma.querySelector('[data-prototype]');
    const create=figma.querySelector('[data-create-figma]'),team=figma.querySelector('[data-figma-team]');
    const cancel=form.querySelector('[data-cancel]'),clear=form.querySelector('[data-clear]');
    const status=figma.querySelector('[role=status]'),screen=figma.querySelector('.board-figma-screen');
    const refGroup=figma.querySelector('[data-figma-reference]'),use=refGroup.querySelector('[data-use-frame]'),remove=refGroup.querySelector('[data-remove-frame]');
    status.id=prefix+'-figma-status';input.setAttribute('aria-describedby',status.id);
    let frame;
    function draw(){
      const link=figmaLink(project.figmaUrl);
      for(const [key,panel] of Object.entries(panels)){
        const selected=state.view===key;
        panel.hidden=!selected;buttons[key].setAttribute('aria-selected',String(selected));buttons[key].tabIndex=selected?0:-1;
      }
      tools.hidden=false;edit.hidden=state.editing;form.hidden=!state.editing;
      edit.textContent=link?t('링크 변경','Edit link'):t('이미 있는 Figma 파일 연결','Use an existing Figma file');
      original.hidden=!link;play.hidden=!link||project.figmaDraftKind==='screens';
      if(link){original.href=link.url;const u=new URL(link.url);u.pathname=u.pathname.replace('/design/','/proto/');play.href=u.href;}else{original.removeAttribute('href');play.removeAttribute('href');}
      cancel.hidden=false;clear.hidden=!link;
      create.disabled=Boolean(state.generating||state.saving||state.reading);
      create.textContent=state.generating?t('Figma에 연결 중…','Working in Figma…'):state.identity?t('이 팀에 시안 만들기','Create in this team'):t('Figma 시안 만들기','Create Figma prototype');
      figma.querySelector('[data-team-label]').hidden=!state.identity;
      if(state.identity&&team.dataset.user!==state.identity.userId){
        team.replaceChildren(...state.identity.plans.map(p=>new Option(p.name,p.key)));
        team.dataset.user=state.identity.userId;team.value=state.selectedTeam||state.identity.plans[0]?.key||'';
      }
      team.disabled=Boolean(state.generating);
      figma.querySelector('[data-connect-figma]').hidden=!state.needsFigma;
      const ref=project.figmaReference?.url===project.figmaUrl?project.figmaReference:null;
      const isFrame=link&&new URL(link.url).pathname.startsWith('/design/')&&new URL(link.url).searchParams.has('node-id');
      refGroup.hidden=!link||!saveReference||state.editing;use.hidden=!isFrame;remove.hidden=!ref;
      edit.disabled=use.disabled=remove.disabled=Boolean(state.reading||state.saving||state.generating);
      use.textContent=ref?t('프레임 새로 가져오기','Refresh frame'):t('제작에 사용','Use in build');
      refGroup.querySelector('[data-reference-summary]').textContent=ref
        ?[t('제작 참고','Build reference'),ref.name,ref.width&&ref.height?ref.width+' × '+ref.height:null,...(ref.fonts||[]).slice(0,2)].filter(Boolean).join(' · ')
        :isFrame?t('프레임의 색상·폰트·간격·그리드를 다음 제작에 전달합니다.','Pass this frame’s colors, fonts, spacing and grids to the next build.'):t('제작에 사용하려면 Figma에서 프레임을 선택하고 선택 항목 링크를 복사하세요.','To use a frame in a build, select it in Figma and copy the link to the selection.');
      const value=state.draft??link?.url??'';
      if(input.value!==value)input.value=value;
      for(const control of form.elements)control.disabled=state.saving;
      input.setAttribute('aria-invalid',String(Boolean(state.invalid)));
      const message=state.reading?t('제작 참고 자료를 갱신하고 있습니다…','Updating the build reference…'):state.saving?t('저장 중…','Saving…'):state.error||state.status||(link&&project.figmaDraftKind==='screens'?t('Figma에서 화면 요소를 편집할 수 있습니다. 버튼 동선은 화면 보드에서 실행하세요.','Edit the screens in Figma. Try interactions in the screen board.'):'');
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
        (state.editing?input:project.figmaUrl?edit:create).focus({preventScroll:true});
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
    team.onchange=()=>{state.selectedTeam=team.value;};
    create.onclick=async()=>{
      if(state.generating||state.saving)return;
      state.error=state.status='';state.needsFigma=false;state.generating=true;draw();
      const connection=window.OfficeConnection,subject=connection.workspace?.subject;
      try{
        if(connection.workspace?.figmaDraftVersion!==1)throw Error(t('최신 나오너 실행기로 연결한 뒤 다시 열어 주세요.','Reconnect with the latest MO launcher.'));
        if(!state.identity){
          state.status=t('내 Figma 팀을 확인하고 있습니다.','Checking your Figma teams.');draw();
          const identity=await connection.api('figma-draft',{action:'plans'});
          if(!identity.plans?.length)throw Error(t('시안을 저장할 수 있는 Figma 팀을 찾지 못했습니다.','No writable Figma team was found.'));
          state.identity=identity;state.selectedTeam=identity.plans[0].key;
          if(identity.plans.length>1){state.status=t('시안을 저장할 팀을 선택해 주세요.','Choose where to save this prototype.');return;}
        }
        state.status=t('화면을 그리고 버튼을 연결하고 있습니다.','Building editable screens and linking their buttons.');draw();
        const spec=window.OfficeEngine.spec(project),design=window.OfficeEngine.chosenDesign(project);
        const input={userId:state.identity.userId,planKey:state.selectedTeam,projectId:project.id,target:project.target,
          spec:{name:spec.name,screens:spec.screens,userFlow:spec.userFlow,sampleData:spec.sampleData},colors:design.colors};
        let result=await connection.api('figma-draft',{...input,action:'create'});
        if(result.captureId){
          state.status=t('Figma 편집 도구의 호출 한도에 도달했습니다. 화면을 편집 가능한 레이어로 가져오고 있습니다.','The Figma editing allowance was reached. Importing editable screens.');state.refresh?.();
          await sendDraftCapture(result);
          result=await connection.api('figma-draft',{...input,action:'finish'});
        }
        if(connection.workspace?.subject!==subject)throw Error(t('작업실 계정이 바뀌었습니다.','The workspace account changed.'));
        const link=figmaLink(result.url);if(!link)throw Error(t('생성된 파일 주소를 확인할 수 없습니다.','Could not verify the generated file address.'));
        const kind=result.kind==='screens'?'screens':'prototype';
        const saved=project.figmaUrl===link.url&&project.figmaDraftKind===kind?null:await save(link.url,kind);
        state.identity=null;delete team.dataset.user;state.editing=false;state.draft=null;
        state.status=saved?.backupPending?t('시안을 만들었습니다. 백업 동기화 대기 중입니다.','Design created. Backup sync is pending.'):
          kind==='screens'?t('Figma에 편집 가능한 화면을 저장했습니다. 버튼 동선은 화면 보드에서 실행하세요.','Editable screens saved in Figma. Try the flow in the screen board.'):t('시안을 만들었습니다. 프로토타입 재생을 눌러 동선을 확인하세요.','Prototype created. Play it to try the flow.');
      }catch(error){
        if(error.code==='figma_plan_changed'||error.code==='figma_app_required'){state.identity=null;delete team.dataset.user;}
        state.needsFigma=error.code==='figma_app_required';state.error=error.message;
      }finally{state.generating=false;state.refresh?.();}
    };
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
    async function updateReference(read){
      if(state.saving||state.reading||!saveReference)return;
      const url=project.figmaUrl;
      state.reading=true;state.error=state.status='';draw();
      try{
        const ref=read?(await window.OfficeConnection.figma('frame',{url})).reference:null;
        if(read&&(!ref||typeof ref.nodeId!=='string'))throw new Error(t('프레임 정보를 읽지 못했습니다.','Could not read the selected frame.'));
        const result=await saveReference(url,ref);
        state.status=result?.backupPending?t('이 브라우저에 저장했습니다. 백업 동기화 대기 중입니다.','Saved in this browser. Backup sync is pending.'):
          read?t('다음 제작에 이 프레임을 참고합니다.','This frame will be used in the next build.'):t('제작 참고 자료에서 제외했습니다.','Removed from the build references.');
      }catch(error){state.error=error.message;}
      finally{state.reading=false;state.refresh?.();}
    }
    use.onclick=()=>{void updateReference(true);};
    remove.onclick=()=>{void updateReference(false);};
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
