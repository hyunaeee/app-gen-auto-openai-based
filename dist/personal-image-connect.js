(() => {
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  let current;
  function official(raw){
    try{
      const url=new URL(raw),p=url.searchParams,callback=new URL(p.get('redirect_uri'));
      if(url.origin==='https://clerk.higgsfield.ai'&&url.pathname==='/oauth/authorize'&&!url.username&&!url.password&&!url.hash&&
        p.get('response_type')==='code'&&p.get('code_challenge_method')==='S256'&&p.get('code_challenge')&&p.get('state')&&p.get('client_id')&&
        ![...p.keys()].some(k=>/^(?:token|code|access_token|refresh_token|id_token|client_secret|code_verifier)$/i.test(k))&&
        callback.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(callback.hostname)&&callback.port&&callback.pathname==='/callback'&&!callback.search&&!callback.hash&&!callback.username&&!callback.password)return url.href;
    }catch{}
  }
  function open(button){
    const connection=window.OfficeConnection,subject=connection.workspace?.subject;
    if(current?.subject===subject&&current?.dialog){if(!current.dialog.open)current.dialog.showModal();return;}
    const dialog=document.createElement('dialog');dialog.dataset.hfLogin='';dialog.className='hf-login';
    dialog.setAttribute('aria-labelledby','hf-login-title');
    dialog.innerHTML='<h2 id="hf-login-title"></h2><p role="status"></p><div class="hf-login-actions"></div><button type="button" class="quiet" data-hf-dismiss></button>';
    const status=dialog.querySelector('p'),actions=dialog.querySelector('.hf-login-actions'),dismiss=dialog.querySelector('[data-hf-dismiss]');
    dialog.querySelector('h2').textContent=t('Higgsfield 개인 계정 연결','Connect personal Higgsfield');
    dismiss.textContent=t('닫기','Close');dismiss.onclick=()=>dialog.close();
    document.body.append(dialog);dialog.showModal();
    const item={dialog,subject,pending:false};current=item;
    function dispose(){if(current===item)current=null;dialog.remove();}
    dialog.addEventListener('close',()=>{if(!item.pending)dispose();if(button.isConnected)button.focus();});
    function link(label,url,key){
      const el=document.createElement('a');el.textContent=label;el.href=url;el.target='_blank';el.rel='noopener noreferrer';
      if(key)el.dataset.hfAuthorize='';actions.append(el);
    }
    async function start(id){
      if(item.pending)return;
      item.pending=true;actions.replaceChildren();status.textContent=t('개인 실행기에서 로그인 주소를 준비하고 있어요.','Getting a sign-in link from your launcher.');
      const help=setTimeout(()=>{
        if(actions.childElementCount||current!==item)return;
        status.textContent=t('Higgsfield 로그인 창이 열렸다면 이 컴퓨터에서 승인을 마쳐 주세요.','If the Higgsfield window opened, finish signing in on this computer.');
        if(!connection.workspace?.personalOAuthLinkVersion){
          const mac=/Mac/i.test(navigator.platform);
          link(t('로그인 창이 안 열리면 실행기 업데이트','Update launcher if the sign-in window is missing'),'/assets/naoner-'+(mac?'macos':'windows')+'.zip');
        }
      },9000);
      try{
        await connection.connectPersonalImage(raw=>{
          if(current!==item||connection.workspace?.subject!==subject)return;
          const url=official(raw);if(!url||actions.querySelector('[data-hf-authorize]'))return;
          actions.replaceChildren();status.textContent=t('아래 버튼에서 로그인하세요. 승인하면 이 작업실에 자동으로 연결됩니다.','Open the sign-in page below. Your studio will connect after approval.');
          link(t('Higgsfield에서 로그인 ↗','Sign in to Higgsfield ↗'),url,true);
        },id);
        actions.replaceChildren();status.textContent=t('개인 공간이 연결됐습니다. 디자인 제작을 이어갈 수 있어요.','Your personal workspace is connected. You can continue with the design.');
      }catch(e){
        actions.replaceChildren();status.textContent=e.message;
        if(e.code==='higgsfield_personal_id_needed'){
          const form=document.createElement('form'),input=document.createElement('input'),label=document.createElement('label'),submit=document.createElement('button');
          label.textContent=t('개인 워크스페이스 ID','Personal workspace ID');input.required=true;input.autocomplete='off';input.maxLength=36;
          input.pattern='[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}';label.append(input);submit.textContent=t('개인 공간 확인','Verify personal workspace');
          form.append(label,submit);form.onsubmit=ev=>{ev.preventDefault();start(input.value.trim().toLowerCase());};actions.append(form);
        }else{
          if(e.code==='higgsfield_cli_missing')link(t('공식 CLI 설치 안내','Install the official CLI'),'https://github.com/higgsfield-ai/cli#quickstart');
          const retry=document.createElement('button');retry.type='button';retry.textContent=t('다시 연결','Try again');retry.onclick=()=>start();actions.append(retry);
        }
      }finally{clearTimeout(help);item.pending=false;if(!dialog.open)dispose();}
    }
    start();
  }
  document.addEventListener('click',event=>{const b=event.target.closest?.('button[data-personal-image-connect]');if(b)open(b);});
  window.addEventListener('mo-accountchange',()=>{
    if(current&&window.OfficeConnection.workspace?.subject!==current.subject){current.dialog.remove();current=null;}
  });
})();
