(() => {
  'use strict';
  const login=document.querySelector('#login'), info=document.querySelector('#login-state'), brief=document.querySelector('#gate-brief');
  const locale=window.OfficeLocale, home=window.OfficeHome;
  const labels=[...document.querySelectorAll('[data-en]')].map(el=>[el,el.textContent,el.dataset.en]);
  const attributes=[...document.querySelectorAll('[data-en-label],[data-en-placeholder]')].map(el=>{
    const attr=el.hasAttribute('data-en-label')?'aria-label':'placeholder';
    return [el,attr,el.getAttribute(attr),el.dataset.enLabel||el.dataset.enPlaceholder];
  });
  const starters=document.querySelector('#gate-starters');
  document.querySelector('.mo-compose').insertAdjacentHTML('afterbegin',home.art());
  document.querySelector('[data-language-slot]').innerHTML=locale.switcher();
  const loginErrors={
    launcher_unreachable:'Open the launcher on your registered computer and allow local network access in your browser.',
    owner_mismatch:'The signed-in Codex account or workspace does not match this installation.',
    membership_required:'Only invited people can join right now. Ask the studio owner for an invitation link, open it, then try again.',
    invite_invalid:'This invitation link was turned off or replaced. Ask the studio owner for a new one.',
    member_limit:'The studio is full right now. Try again when a place opens.',
    join_available:'This launcher is new here. Refresh the page, then select the button again.',
    workspace_password_required:'This account already has a workspace. Enter its workspace password to continue on this device.',
    password_wrong:'The workspace password is incorrect.',
    password_locked:'Too many incorrect attempts. Try again in an hour.',
    weak_password:'Enter a workspace password of at least 8 characters.',
    plan_required:'The launcher could not verify a paid ChatGPT plan for this account.',
    account_unverifiable:'Codex could not verify the identity of the signed-in account.',
    codex_unavailable:'The launcher could not start Codex. Check the Codex installation and sign in again.',
    codex_network:'Codex could not connect. Check your network connection and sign-in status.',
    codex_failed:'Codex could not complete this request. Try signing in again.',
    invalid_nonce:'Refresh the page and start a new sign-in.',
    invalid_origin:'Check that origin.txt contains the studio’s HTTPS origin.',
    not_enrolled:'Register the owner on this computer by running node bridge/run.mjs --init.',
    invalid_session:'Try signing in again from your registered launcher.',
    login_required:'Sign in with ChatGPT, then reconnect to your studio.',
    origin_denied:'Open the studio at the address registered with your launcher.',
    bridge_error:'The launcher could not complete the request. Check that its window is open and try again.'
  };
  let state='',problem,restorable=false;
  function passwordForm(){
    const form=document.createElement('form'),input=document.createElement('input'),submit=document.createElement('button'),fresh=document.createElement('button');
    form.className='gate-password';
    input.type='password';input.required=true;input.minLength=8;input.maxLength=256;input.autocomplete='current-password';
    input.setAttribute('aria-label',locale.t('작업실 암호','Workspace password'));input.placeholder=locale.t('작업실 암호','Workspace password');
    submit.type='submit';submit.textContent=locale.t('이 기기에서 이어서 쓰기','Continue on this device');
    fresh.type='button';fresh.className='gate-fresh';fresh.textContent=locale.t('암호 없이 빈 작업실로 시작','Start an empty workspace without it');
    form.append(input,submit,fresh);
    const run=async action=>{
      login.disabled=true;state='restoring';renderStatus();
      try{await action();openStudio(false);}
      catch(error){problem=error;restorable=restorable&&error.code!=='membership_required'&&error.code!=='invite_invalid';state='error';renderStatus();login.disabled=false;}
    };
    form.onsubmit=event=>{event.preventDefault();const value=input.value;void run(()=>OfficeConnection.restoreWorkspace(value));};
    fresh.onclick=()=>{restorable=false;void run(()=>OfficeConnection.startFresh());};
    queueMicrotask(()=>input.focus());
    return form;
  }
  function renderStatus(){
    info.replaceChildren();
    if(state==='connecting')info.textContent=locale.t('실행기에서 ChatGPT 계정을 확인하고 있어요…','Checking your ChatGPT account through your launcher…');
    if(state==='draft-failed'){
      info.textContent=locale.t('아이디어를 이 탭에 보관하지 못했습니다. 입력한 글을 복사한 뒤 작업실에 붙여넣어 주세요. ','Your browser could not keep this draft. Copy your idea and paste it into the studio. ');
      const link=document.createElement('a');link.href='/#home';link.textContent=locale.t('작업실 열기','Open studio');
      link.onclick=event=>{event.preventDefault();openStudio(true);};info.append(link);
    }
    if(state==='invited')info.textContent=locale.t('초대 링크를 확인했습니다. 나오너 실행기를 켜고 위 버튼을 누르면 가입됩니다. 가입하면 운영자의 멤버 목록에 내 ChatGPT 이메일이나 닉네임이 표시됩니다.','Invitation link saved. Open the MO launcher and select the button above to join. The studio owner will see your ChatGPT email or nickname in the member list.');
    if(state==='restoring')info.textContent=locale.t('작업실 암호를 확인하고 있어요…','Checking the workspace password…');
    if(state==='error'){
      info.textContent=locale.t(problem.message,loginErrors[problem.code]||problem.message);
      if(restorable)info.append(passwordForm());
      if(problem.loginUrl){
        const link=document.createElement('a');link.href=problem.loginUrl;link.target='_blank';link.rel='noopener';
        link.textContent=locale.t('공식 ChatGPT 로그인 열기','Open ChatGPT sign-in');info.append(document.createElement('br'),link);
      }
    }
  }
  function renderLanguage(){
    const roadmap=document.querySelector('#gate-roadmap'),flow=globalThis.OfficeWorkflowGuide.capture(roadmap);
    for(const [el,ko,en] of labels)el.textContent=locale.t(ko,en);
    for(const [el,attr,ko,en] of attributes)el.setAttribute(attr,locale.t(ko,en));
    document.title=locale.t('MO · me owner | 나오너 앱·웹 제작 스튜디오','MO · me owner | App and web studio');
    document.querySelector('meta[name="description"]').content=locale.t('나오너 쓰면 나오나? 아이디어 한 줄을 기획하고, 디자인하고, 동작하는 앱과 웹으로 만드는 개인 제작 스튜디오.','A personal studio for planning, designing and building apps and websites from an idea.');
    roadmap.innerHTML=home.roadmap();
    globalThis.OfficeWorkflowGuide.restore(roadmap,flow);
    globalThis.OfficeWorkflowGuide.openLinked(roadmap);
    starters.innerHTML=home.starterShelf();
    home.applyStarter(document,text=>{brief.value=text;brief.focus();});
    locale.bind(document);
    renderStatus();
  }
  function openStudio(goHome){
    if(goHome){const url=new URL(location.href);url.hash='home';history.replaceState(null,'',url);}
    location.reload();
  }
  window.addEventListener('mo-languagechange',renderLanguage);
  renderLanguage();
  document.querySelector('#gate-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(login.disabled)return;
    login.disabled=true;state='connecting';renderStatus();
    try {
      const session=await OfficeConnection.ensure();
      try {await home.saveDraft(brief.value,session);}
      catch {state='draft-failed';renderStatus();login.disabled=false;return;}
      openStudio(Boolean(brief.value.trim()));
    }catch(error){problem=error;restorable=error.code==='workspace_password_required';state='error';renderStatus();login.disabled=false;}
  });
  const join=/^#join=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  if(join){OfficeConnection.keepInvite(join);history.replaceState(null,'',location.pathname+location.search);}
  if(OfficeConnection.invited){state='invited';renderStatus();}
})();
