(() => {
  'use strict';
  const key='mo.ui-language.v1';
  const supported=value=>value==='ko'||value==='en';
  const query=new URL(location.href).searchParams.get('lang');
  let lang='ko';
  try {const saved=localStorage.getItem(key);if(supported(saved))lang=saved;}catch{}
  if(supported(query)){
    lang=query;
    try {localStorage.setItem(key,lang);}catch{}
  }
  document.documentElement.lang=lang;
  const t=(ko,en)=>lang==='en'?en:ko;
  function switcher(){
    return '<div class="mo-language" role="group" aria-label="'+t('화면 언어','Interface language')+'">'+
      '<button type="button" lang="ko" data-mo-lang="ko" aria-label="한국어" aria-pressed="'+(lang==='ko')+'">한국어</button>'+
      '<button type="button" lang="en" data-mo-lang="en" aria-label="English" aria-pressed="'+(lang==='en')+'">EN</button></div>';
  }
  function bind(host){
    for(const button of host.querySelectorAll('[data-mo-lang]')){
      button.setAttribute('aria-pressed',String(button.dataset.moLang===lang));
      button.closest('.mo-language')?.setAttribute('aria-label',t('화면 언어','Interface language'));
    }
  }
  function setLang(value){
    if(!supported(value)||lang===value)return;
    lang=value;document.documentElement.lang=value;
    try{localStorage.setItem(key,value);}catch{}
    const url=new URL(location.href);
    if(url.searchParams.has('lang')){url.searchParams.set('lang',value);history.replaceState(history.state,'',url);}
    bind(document);
    window.dispatchEvent(new Event('mo-languagechange'));
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('button[data-mo-lang]');
    if(!button)return;
    const next=button.dataset.moLang;
    setLang(next);
    if(!button.isConnected)document.querySelector('button[data-mo-lang="'+next+'"]')?.focus({preventScroll:true});
  });
  window.OfficeLocale=Object.freeze({get lang(){return lang;},t,setLang,bind,switcher});
})();
