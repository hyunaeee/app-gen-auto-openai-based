(() => {
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  let pending=false;
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('button[data-personal-image-connect]');
    if(!button||pending)return;
    pending=true;button.disabled=true;
    const status=button.nextElementSibling?.matches('[data-personal-image-status]')?button.nextElementSibling:document.createElement('span');
    status.dataset.personalImageStatus='';status.setAttribute('role','status');
    status.textContent=t('공식 Higgsfield 창에서 개인 계정으로 로그인하세요.','Sign in with your personal account in the official Higgsfield window.');
    button.after(status);
    try{
      await window.OfficeConnection.connectPersonalImage(raw=>{
        if(!raw||status.querySelector('a'))return;
        let url;try{url=new URL(raw);}catch{return;}
        if(url.protocol!=='https:'||!(url.hostname==='higgsfield.ai'||url.hostname.endsWith('.higgsfield.ai'))||url.username||url.password)return;
        const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
        link.textContent=t('로그인 창 열기','Open sign-in');status.append(' ',link);
      });
      status.textContent=t('개인 워크스페이스에 연결했습니다.','Your personal workspace is connected.');
    }catch(error){status.textContent=error.message;}
    finally{pending=false;button.disabled=false;}
  });
})();
