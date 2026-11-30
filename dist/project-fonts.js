(() => {
  'use strict';
  const catalog=[
    {id:'gowundodum',ko:'고운돋움',family:'Gowun Dodum',fallback:'sans-serif'},
    {id:'gowunbatang',ko:'고운바탕',family:'Gowun Batang',fallback:'serif'},
    {id:'jua',ko:'주아',family:'Jua',fallback:'sans-serif'}
  ];
  const get=id=>catalog.find(font=>font.id===id);
  const stack=font=>'"'+font.family+'", '+font.fallback;
  const assets=new Map(),ready=new Map(),frames=new WeakMap(),controls=new WeakMap();
  async function readFile(url){
    const res=await fetch(url,{cache:'force-cache',credentials:'same-origin'});
    if(!res.ok)throw new Error(window.OfficeLocale?.t('글꼴 파일을 불러오지 못했습니다. 다시 시도해 주세요.','The font file could not be loaded. Try again.')||'Font download failed.');
    return res;
  }
  function load(id){
    if(!get(id))return Promise.resolve(null);
    if(assets.has(id))return assets.get(id);
    const stem='/assets/font-'+id;
    const task=Promise.all([readFile(stem+'.woff2').then(r=>r.arrayBuffer()),readFile(stem+'-OFL.txt').then(r=>r.text())])
      .then(([buffer,license])=>{
        const bytes=new Uint8Array(buffer);
        if(String.fromCharCode(...bytes.slice(0,4))!=='wOF2'||!license.includes('SIL OPEN FONT LICENSE'))
          throw new Error('Invalid project font package.');
        let binary='';
        for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
        const asset={data:'data:font/woff2;base64,'+btoa(binary),license};
        ready.set(id,asset);return asset;
      }).catch(error=>{assets.delete(id);throw error;});
    assets.set(id,task);return task;
  }
  // Keep the design ID in the record. Only the displayed or downloaded HTML receives the font bytes.
  function decorate(source,id,asset){
    const font=get(id);
    if(!font||!source)return source;
    const face=asset?'@font-face{font-family:"'+font.family+'";src:url("'+asset.data+'") format("woff2");font-style:normal;font-weight:400;}':'';
    const rule='html,body,body :where(div,h1,h2,h3,h4,h5,h6,p,a,button,input,textarea,select,option,label,legend,span,li,dt,dd,th,td,small,b,strong,em,summary,blockquote):not([aria-hidden=true]):not([class*="icon" i]){font-family:'+stack(font)+'!important}';
    const style='<style data-mo-project-font="'+font.id+'">'+face+rule+'</style>';
    return source.replace(/<head(?:\s[^>]*)?>(?:\s*<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>)*/i,head=>head+style);
  }
  function frame(el,source,id){
    // In-page links stay inside the framed page. A frame that runs no scripts is left as it is.
    if(!el.hasAttribute('sandbox')||el.sandbox.contains('allow-scripts'))source=window.OfficeEngine?.inFrame?.(source)??source;
    const token={};frames.set(el,token);
    if(!get(id)){el.srcdoc=source;return;}
    const show=asset=>{if(frames.get(el)===token)el.srcdoc=decorate(source,id,asset);};
    const loaded=ready.get(id);
    if(loaded){show(loaded);return;}
    load(id).then(show,()=>show(null));
  }
  function control(before,p,defaultFont,select){
    const t=window.OfficeLocale.t,host=document.createElement('fieldset');
    host.className='project-fonts';host.disabled=!select;
    const legend=document.createElement('legend'),labels=[];host.append(legend);
    for(const font of [null,...catalog]){
      const label=document.createElement('label'),radio=document.createElement('input'),name=document.createElement('span'),sample=document.createElement('b');
      const id=font?.id||'';
      radio.type='radio';radio.name='project-font';radio.value=id;radio.checked=(get(p.fontId)?.id||'')===id;
      labels.push({font,name,sample});sample.setAttribute('aria-hidden','true');
      sample.style.fontFamily=font?stack(font):defaultFont;
      radio.onchange=()=>{if(select && radio.checked)select(id||null);};
      label.append(radio,name,sample);host.append(label);
    }
    function translate(){
      legend.textContent=t('프로젝트 글꼴','Project font');
      for(const {font,name,sample} of labels){
        name.textContent=font?t(font.ko,font.family):t('시안 기본 글꼴','Design default');
        sample.textContent=t('오늘의 기록 Aa','Notes 기록');
      }
    }
    translate();controls.set(host,translate);before.before(host);
  }
  if(typeof document!=='undefined')window.addEventListener('mo-languagechange',()=>{
    for(const fieldset of document.querySelectorAll('.project-fonts'))controls.get(fieldset)?.();
  });
  window.OfficeProjectFonts=Object.freeze({get,stack,load,asset:id=>ready.get(id),decorate,frame,control});
})();
