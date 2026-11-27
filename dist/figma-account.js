(() => {
  'use strict';
  const t=(ko,en)=>window.OfficeLocale.t(ko,en);

  function callbackResult(){
    const url=new URL(location.href);
    const result=url.searchParams.get('figma');
    if(result!=='connected'&&result!=='error')return null;
    url.searchParams.delete('figma');
    url.searchParams.delete('reason');
    url.hash='connections';
    history.replaceState(history.state,'',url);
    return result;
  }

  function mount(host,{beforeConnect,callback,building}){
    host.innerHTML=`<div class="title"><div><h1>${t('Figma 계정 연결','Figma account')}</h1>
      <p>${t('내 프로젝트의 화면 보드에서 Figma 시안 만들기를 누르면 기획한 화면을 내 팀에 저장합니다.','Open a project’s screen board and choose Create Figma prototype to save its planned screens to your team.')}</p>
      <a href="#library">${t('내 프로젝트 열기','Open my projects')}</a></div></div>
      <section class="figma-account-card" aria-labelledby="figma-account-title">
        <div class="figma-account-heading"><span class="figma-glyph" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
          <div><h2 id="figma-account-title">${t('기존 Figma 프레임을 참고할 계정','Account for importing existing frames')}</h2><p data-figma-summary></p></div></div>
        <p data-figma-message role="status" aria-live="polite"></p><div class="actions" data-figma-actions></div>
        <details data-figma-setup hidden><summary>${t('운영자 연결 설정','Set up this integration')}</summary>
          <p>${t('Figma에서 나오너용 OAuth 앱을 등록하고 아래 콜백 주소를 추가하세요. 계정과 파일 내용의 읽기 권한을 선택하세요.','Register an OAuth app for me owner with the callback below and read access to the current user and file content.')}</p>
          <code data-figma-callback-url></code>
          <p>${t('발급받은 Client ID와 Client Secret을 Vercel Production의 FIGMA_CLIENT_ID와 FIGMA_CLIENT_SECRET에 저장하고 다시 배포하세요. 같은 팀은 Private 게시로, 다른 팀은 Public 심사 승인 후 연결할 수 있습니다.','Save the issued Client ID and Client Secret as FIGMA_CLIENT_ID and FIGMA_CLIENT_SECRET in Vercel Production, then redeploy. Publish privately for your team, or submit for public review to support other teams.')}</p>
          <a href="https://www.figma.com/developers/apps" target="_blank" rel="noopener noreferrer">${t('Figma 앱 관리 열기','Open Figma app settings')} ↗</a></details>
      </section>
      <p class="figma-next">${t('프레임을 적용하려면 프로젝트의 디자인 보드에서 Figma 탭을 열고, 프레임 링크를 붙여 넣은 뒤 ‘제작에 사용’을 선택하세요.','To apply a frame, open the Figma tab on a project’s design board, paste a frame link and choose “Use in build”.')}</p>`;
    const summary=host.querySelector('[data-figma-summary]'),message=host.querySelector('[data-figma-message]');
    const actions=host.querySelector('[data-figma-actions]'),setup=host.querySelector('[data-figma-setup]');
    setup.querySelector('[data-figma-callback-url]').textContent=location.origin+'/api/figma/callback';
    let working=false;
    const button=(action,label,primary=false)=>{
      const el=document.createElement('button');
      el.type='button';el.className=primary?'primary':'quiet';el.dataset.figmaAction=action;el.textContent=label;
      actions.append(el);return el;
    };
    function show(state){
      actions.replaceChildren();setup.hidden=true;
      if(state.connected){
        summary.textContent=t('연결된 계정','Connected account')+' · '+state.accountName;
        button('disconnect',t('계정 연결 해제','Disconnect account'));
      }else if(state.configured){
        summary.textContent=t('연결된 계정 없음','No account connected');
        button('connect',t('Figma로 로그인','Sign in with Figma'),true);
      }else{
        summary.textContent=t('운영자 설정 대기 중','Awaiting operator setup');
        message.textContent=t('외부 파일의 색상과 그리드를 가져오려면 운영자의 Figma OAuth 설정이 필요합니다. 새 시안은 화면 보드에서 만들 수 있습니다.','Importing colors and grids from an external file requires a configured OAuth app. New designs can be created from the screen board.');
        setup.hidden=!window.OfficeConnection.workspace?.isOwner;
        button('refresh',t('상태 다시 확인','Check again'));
      }
    }
    async function act(action){
      if(working)return;
      working=true;
      for(const el of actions.children)el.disabled=true;
      message.textContent=t('연결 상태를 확인하고 있습니다…','Checking the connection…');
      try{
        if(action==='connect'){
          if(building())throw new Error(t('현재 제작이 끝나면 Figma에 로그인할 수 있습니다.','Sign in when the current build finishes.'));
          await beforeConnect();
          const {authorizationUrl}=await window.OfficeConnection.figma('connect');
          const url=new URL(authorizationUrl);
          if(url.origin!=='https://www.figma.com'||url.pathname!=='/oauth')throw new Error(t('Figma 로그인 주소를 확인하지 못했습니다.','Could not verify the Figma sign-in address.'));
          if(host.isConnected)location.assign(url.href);
          return;
        }
        const state=await window.OfficeConnection.figma(action==='disconnect'?action:'status');
        if(!host.isConnected)return;
        message.textContent=callback==='error'?t('계정 연결을 마치지 못했습니다. 다시 로그인해 주세요.','The connection could not be completed. Please sign in again.'):
          action==='disconnect'?t('이 작업실의 Figma 계정 연결을 해제했습니다.','Figma disconnected from this workspace.'):'';
        callback=null;show(state);
      }catch(error){
        if(!host.isConnected)return;
        message.textContent=error.message;
        if(!actions.childElementCount)button('refresh',t('다시 시도','Try again'));
      }finally{
        working=false;
        for(const el of actions.children)el.disabled=false;
      }
    }
    actions.onclick=e=>{const el=e.target.closest('button');if(el)void act(el.dataset.figmaAction);};
    void act('status');
  }
  window.OfficeFigmaAccount=Object.freeze({mount,callbackResult});
})();
