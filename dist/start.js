(() => {
  'use strict';
  const locale=window.OfficeLocale;
  const texts=[...document.querySelectorAll('[data-en]')].map(el=>[el,el.textContent,el.dataset.en]);
  const attributes=[...document.querySelectorAll('[data-en-label],[data-en-alt]')].map(el=>{
    const name=el.hasAttribute('data-en-label')?'aria-label':'alt';
    return [el,name,el.getAttribute(name),el.dataset.enLabel||el.dataset.enAlt];
  });
  document.querySelector('[data-language-slot]').innerHTML=locale.switcher();
  function render(){
    for(const [el,ko,en] of texts)el.textContent=locale.t(ko,en);
    for(const [el,name,ko,en] of attributes)el.setAttribute(name,locale.t(ko,en));
    document.title=locale.t('사용법 · 나오너','How to use · MO');
    locale.bind(document);
  }
  window.addEventListener('mo-languagechange',render);
  render();
})();
