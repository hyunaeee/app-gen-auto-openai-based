(() => {
  const file='Iq4oX52J1SFuo4VchBV6TS';
  const iframe=document.querySelector('iframe'), original=document.querySelector('#original');
  const switcher=document.querySelector('.switch'), labels=[...document.querySelectorAll('[data-en]')];
  const korean=labels.map(el=>el.textContent);
  document.querySelector('#language').innerHTML=OfficeLocale.switcher();
  function localize(){
    labels.forEach((el,index)=>{el.textContent=OfficeLocale.t(korean[index],el.dataset.en);});
    document.title=OfficeLocale.t('동네책방 · 나오너','Neighborhood Bookshop · me owner');
    const design=switcher.querySelector('[aria-pressed="true"]').dataset.view==='design';
    iframe.title=design?OfficeLocale.t('동네책방 Figma 시안','Bookshop Figma design'):OfficeLocale.t('동네책방 프로토타입','Bookshop prototype');
  }
  switcher.addEventListener('click',event=>{
    const selected=event.target.closest('button[data-view]');
    if(!selected || selected.getAttribute('aria-pressed')==='true')return;
    for(const button of switcher.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===selected));
    const view=selected.dataset.view, url=new URL('https://www.figma.com/'+view+'/'+file);
    url.searchParams.set('node-id','4-7');
    if(view==='proto')url.searchParams.set('starting-point-node-id','4:7');
    original.href=url.href;url.hostname='embed.figma.com';url.searchParams.set('embed-host','me-owner');
    iframe.src=url.href;localize();
  });
  window.addEventListener('mo-languagechange',localize);localize();
})();
