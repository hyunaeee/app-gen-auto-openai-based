(() => {
  'use strict';
  const L=globalThis.OfficeDesignLibrary;
  const locale=window.OfficeLocale, t=(ko,en)=>locale.t(ko,en);
  const sampleStyles={
    material:['cards','#60458b','#fcf8ff','#e2d4fa'],
    ionic:['mobile','#225bc7','#f6f8fc','#c4d9fd'],
    framework7:['mobile','#235c9c','#f3f4f8','#c1def8'],
    fluent:['panel','#155a93','#f3f6fa','#c0ddef'],
    carbon:['panel','#1748c3','#f0f0f0','#b4cdfd'],
    spectrum:['panel','#5732a3','#f4f2f8','#decbff'],
    radix:['cards','#463c78','#f7f6fb','#d6d1f0'],
    'open-props':['cards','#84472c','#faf5ee','#efcfac'],
    bootstrap:['panel','#5836ab','#f6f4fa','#dfd3fa'],
    mantine:['cards','#195f8b','#f2f7f9','#b7e1f4'],
    'antd-mobile':['mobile','#2356ae','#f5f6f8','#c2deff'],
    primer:['panel','#2b5944','#f4f7f6','#c4e7d3']
  };
  const choices=new WeakMap();
  const projectViews=new WeakMap();
  const kitDescriptions={
    material:'Buttons, text fields, checkboxes, chips, lists, dialogs and focus rings.',
    ionic:'iOS and Material controls, bottom tabs, mobile toolbars and high-contrast themes.',
    framework7:'iOS and Material navigation bars, buttons, lists, cards and bottom sheets.',
    fluent:'Button states, light and dark themes, focus indicators, typography and motion curves.',
    carbon:'Buttons, inputs, tabs, notifications and themes for data-heavy workspaces.',
    spectrum:'Medium and large controls, light and dark themes, and tokens for tool interfaces.',
    radix:'Twelve-step color scales, density, radii, buttons, cards, dialogs and tabs.',
    'open-props':'CSS tokens for sizing, type, shadows, borders, aspect ratios and motion.',
    bootstrap:'Responsive grids, navigation bars, forms, dialogs, buttons and cards.',
    mantine:'App shells, forms, tabs, modals, notifications and elevated cards.',
    'antd-mobile':'Mobile navigation, tab bars, lists, forms, action sheets and pop-ups.',
    primer:'Control sizes, spacing, typography and motion for touch and pointer input.'
  };
  const references={
    'design-gallery':['Web and app design','Browse a collection of original layouts and interactions for websites and mobile apps.'],
    lapa:['Landing pages','Put the product and its main action together in the first screen, then show examples of how people use it.'],
    'one-page':['Single-page websites','Choose the introduction, features, pricing and contact sections your page needs. Add section links for longer pages.'],
    curated:['Website layout and typography','Use contrasting heading sizes, readable line lengths and a single lead image to set the tone.'],
    'component-gallery':['Component comparisons','Pick search, filters or tabs to suit the task, and use consistent states for selection, errors and empty results.'],
    layout:['Responsive layouts','Set breakpoints around the minimum useful content width. Preserve the reading order and key actions on smaller screens.'],
    govuk:['Sign-up, form and review flows','Ask for one decision at a time. Show field-level errors and let people review their answers before submission.'],
    shadcn:['Dashboards and sidebars','Group frequent destinations together and keep list search, sorting and details close to the items they control.'],
    'ios-tabs':['iOS tab navigation','Use a tab bar to switch between peer top-level screens. Give each tab a short label and indicate the current destination.'],
    'android-nav':['Android navigation bars','Consider a navigation bar for three to five peer destinations. Mark the selected destination and label its icon.'],
    'ionic-list':['Mobile lists','Arrange repeated items in rows. Group related rows in a list and give the list a descriptive name.'],
    'ionic-search':['Mobile search','Place search near the results it filters. Let people clear their query and return to the full list.']
  };
  function displayReference(ref,lang=locale.lang){
    const copy=references[ref.id];
    if(lang!=='en')return ref;
    return {...ref,name:ref.id==='design-gallery'?'Design Gallery':ref.name,
      topic:copy?.[0]||ref.topic,pattern:copy?.[1]||ref.pattern};
  }
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function source(url, label) {
    try {if(new URL(url).protocol==='https:')return '<a class="kit-source" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';} catch {}
    return '';
  }
  function paletteFor(kit){
    return sampleStyles[kit.id].slice(1);
  }
  function preview(kit,colors) {
    const style=sampleStyles[kit.id], paper=/^#[0-9a-f]{6}$/i.test(colors[1])?colors[1]:style[2];
    const ink=window.OfficeEngine.contrastInk(paper);
    const sample=`<!doctype html><html lang="${locale.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; form-action 'none'"><style>
      :root{--paper:${paper};--ink:${ink};--line:color-mix(in srgb,var(--ink) 24%,var(--paper));--surface:color-mix(in srgb,var(--paper) 92%,var(--ink));color-scheme:${ink==='#ffffff'?'dark':'light'}}
      body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.4 system-ui,sans-serif}
      .page{max-width:45rem;min-height:100vh;margin:auto;padding:clamp(12px,4vw,24px)}
      header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:14px}
      h2,h3,p{margin:0}h2{display:flex;align-items:center;gap:7px;font-size:clamp(17px,4.8vw,22px);letter-spacing:-.035em}h2 svg{width:19px;height:19px}
      .mo-button{min-height:var(--mo-touch);font-size:13px;font-weight:650;line-height:1.2}.mo-button svg{width:15px;height:15px}
      .contents{display:grid;gap:var(--mo-space)}.name{display:grid;gap:4px;font-size:12px;font-weight:650}
      .mo-field{min-width:0;background:var(--paper);color:var(--ink);border-color:var(--line)}
      .tasks{padding:0;overflow:hidden;border-color:var(--line)}.tasks h3{padding:8px 12px;font-size:12px}
      .mo-list{gap:0}.mo-list li{border-top:1px solid var(--line)}
      .mo-list label{display:flex;align-items:center;gap:8px;min-height:38px;padding:5px 12px;cursor:pointer}
      .mo-switch{flex:none;margin:0;width:16px;height:16px}.mo-switch:checked+span{text-decoration:line-through;opacity:.75}
      .cards .tasks{background:var(--surface);box-shadow:0 2px 4px #0001}
      .mobile .page{padding-top:0}.mobile header{padding:12px 0 8px;border-bottom:1px solid var(--line)}.mobile .tasks{background:var(--surface)}
      h2 .mo-chip{display:inline-grid;place-items:center;width:30px;height:30px;padding:0;flex:none}
      .panel .page{border-top:4px solid var(--mo-action)}.panel .tasks h3{background:var(--surface)}
      [popover]{color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:var(--mo-radius);width:min(320px,calc(100% - 24px));padding:14px}
      [popover]::backdrop{background:#09091077}[popover] textarea{margin:6px 0 10px;resize:vertical}
    </style></head><body class="${style[0]}"><main class="page">
      <header><h2><span class="mo-chip" data-mo-icon="bookmark" aria-hidden="true"></span>${t('프로젝트 메모','Project notes')}</h2><button class="mo-button" type="button" popovertarget="scratch"><span data-mo-icon="edit" aria-hidden="true"></span>${t('메모 쓰기','Write a note')}</button></header>
      <div class="contents"><label class="name">${t('노트 이름','Notebook name')}<input class="mo-field" value="${t('출시 체크리스트','Launch checklist')}"></label>
      <section class="tasks mo-card"><h3>${t('할 일','Tasks')}</h3><ul class="mo-list">
        <li><label><input class="mo-switch" type="checkbox" checked><span>${t('첫 화면 검토','Review the first screen')}</span></label></li>
        <li><label><input class="mo-switch" type="checkbox"><span>${t('휴대폰에서 테스트','Test on a phone')}</span></label></li>
      </ul></section></div>
      <div id="scratch" popover><label class="name">${t('메모','Note')}<textarea class="mo-field" rows="2" placeholder="${t('생각을 적어 보세요','Write down an idea')}"></textarea></label>
      <button class="mo-button" type="button" popovertarget="scratch" popovertargetaction="hide">${t('닫기','Close')}</button></div>
    </main></body></html>`;
    return L.apply(sample,kit.id,{colors});
  }
  function sampleMarkup(kit,allowPalette){
    const metrics=kit.runtimeTokens;
    return '<div class="kit-example"><div class="kit-example-head"><strong>'+t('앱 화면 예시','Example app screen')+'</strong>'+
      (allowPalette?'<button type="button" class="quiet kit-palette" data-kit-palette>'+t('색 조합 미리보기','Preview color palette')+'</button>':'')+'</div>'+
      '<iframe class="kit-preview" title="'+esc(kit.name)+' · '+t('프로젝트 메모 예시','Project notes example')+'" sandbox></iframe>'+
      '<div class="kit-metrics"><span>'+t('모서리','Corner radius')+' <b>'+esc(metrics.radius)+'</b></span><span>'+t('요소 간격','Spacing')+' <b>'+esc(metrics.space)+'</b></span><span>'+esc(L.icons(kit.id).name)+'</span></div></div>';
  }
  function mount(host) {
    const systems=L.list(), icons=L.iconFamilies(), web=globalThis.OfficeWebReferences.list().map(ref=>displayReference(ref));
    const tabs=[['systems',t('디자인 시스템','Design systems'),systems.length],['icons',t('아이콘','Icons'),icons.length],['web',t('웹 참고처','Web references'),web.length]];
    const state=choices.get(host)||{kit:systems[0].id,palette:'',keyColor:''};
    choices.set(host,state);
    host.innerHTML='<div class="title"><div><h1>'+t('디자인 라이브러리','Design library')+'</h1><p>'+t('새 프로젝트를 만들 때 제작팀이 화면 구성과 UI 요소를 고르는 곳입니다.','Browse the layout patterns and UI components your team uses to build projects.')+'</p></div></div>'+
      '<nav class="kit-tabs" aria-label="'+t('자료 종류','Resource type')+'">'+tabs.map(([id,name,count])=>'<button type="button" data-kit-tab="'+id+'" aria-pressed="false">'+esc(name)+' <small>'+count+'</small></button>').join('')+'</nav><div class="kit-content"></div>';
    const content=host.querySelector('.kit-content');
    function systemsPanel(){
      const kit=L.get(state.kit);
      content.innerHTML='<div class="kit-systems"><div class="kit-list" role="group" aria-label="'+t('디자인 시스템','Design systems')+'">'+systems.map(k=>'<button type="button" data-kit="'+esc(k.id)+'" aria-pressed="'+(k.id===state.kit)+'"><i class="kit-swatch" aria-hidden="true" style="--swatch:'+paletteFor(k)[0]+'"></i>'+esc(k.name)+'</button>').join('')+'</div><article class="kit-detail"><div class="kit-meta">'+esc(kit.publisher)+'</div><h2>'+esc(kit.name)+'</h2>'+sampleMarkup(kit,true)+'<p>'+esc(t(kit.description,kitDescriptions[kit.id]||kit.description))+'</p><div class="kit-foot"><span>v'+esc(kit.version)+' · '+esc(kit.license)+'</span>'+source(kit.homepage,t('공식 문서','Documentation'))+'</div></article></div>'+
        '<a class="quiet kit-download" href="/assets/mo-design-library.zip" download>'+t('UI 스타터 ZIP 다운로드','Download UI starter ZIP')+'</a>';
      const colors=window.OfficeEngine.resolvePalette(state.palette,paletteFor(kit),state.keyColor);
      content.querySelector('iframe').srcdoc=preview(kit,colors);
    }
    function iconPanel(){
      content.innerHTML='<div class="kit-cards">'+icons.map(f=>{
        const originals=globalThis.OfficeDesignData.families[f.id].icons;
        const strip=['home','search','calendar','check','plus'].filter(k=>Object.hasOwn(originals,k)).map(k=>originals[k]).join('');
        return '<article class="kit-tile"><h2>'+esc(f.name)+'</h2><div class="kit-glyphs" aria-hidden="true">'+strip+'</div><div class="kit-meta">'+esc(f.license)+'</div>'+source(f.source,t('원본 출처','Original source'))+'</article>';
      }).join('')+'</div><a class="quiet kit-download" href="/assets/mo-icons-originals.zip" download>'+t('아이콘 원본 8종 ZIP 다운로드 · 31 MiB','Download all eight icon packs · ZIP, 31 MiB')+'</a>';
    }
    function webPanel(){
      content.innerHTML='<p class="kit-intro">'+t('제작팀이 기획·구현에 사용하는 패턴을 원문과 함께 모았습니다. 웹 프로젝트는 요청에 맞는 두 가지를, 앱은 해당 OS의 탐색 지침과 작업에 맞는 패턴을 사용합니다.','These saved patterns guide planning and implementation. Web projects use two patterns matched to the brief. Apps use platform navigation guidance and one task-specific pattern.')+'</p><div class="kit-cards">'+web.map(r=>{
        const label=r.id==='design-gallery'?t('디자인 갤러리 열기','Open Design Gallery'):t('참고처 열기','Open reference');
        return '<article class="kit-tile"><div class="kit-meta">'+esc(r.topic)+'</div><h2>'+esc(r.name)+'</h2><p>'+esc(r.pattern)+'</p>'+source(r.url,label)+'</article>';
      }).join('')+'</div>';
    }
    function open(tab){
      for(const button of host.querySelectorAll('[data-kit-tab]'))button.setAttribute('aria-pressed',String(button.dataset.kitTab===tab));
      ({systems:systemsPanel,icons:iconPanel,web:webPanel})[tab]();
    }
    host.onclick=e=>{
      const b=e.target.closest('button');if(!b||!host.contains(b))return;
      if(b.dataset.kitTab){
        history.replaceState(null,'','#kits/'+b.dataset.kitTab);
        open(b.dataset.kitTab);
      }
      else if(b.hasAttribute('data-kit-palette')){
        const defaults=paletteFor(L.get(state.kit));
        window.OfficeTheme.pick({palette:state.palette,keyColor:state.keyColor,defaultColors:defaults},selection=>{
          Object.assign(state,{palette:selection.palette,keyColor:selection.keyColor});
          const frame=content.querySelector('.kit-preview');
          if(frame)frame.srcdoc=preview(L.get(state.kit),window.OfficeEngine.resolvePalette(state.palette,defaults,state.keyColor));
        });
      }
      else if(b.dataset.kit&&L.get(b.dataset.kit)){state.kit=b.dataset.kit;systemsPanel();content.querySelector('[data-kit][aria-pressed=true]')?.focus();}
    };
    let initial=location.hash.split('/')[1];
    if(initial==='gallery'){
      initial='web';
      history.replaceState(history.state,'','#kits/web');
    }
    open(tabs.some(([id])=>id===initial)?initial:'systems');
  }
  function projectControl(host,p,design,onSelect){
    const section=document.createElement('div');section.className='stage-kit';
    const kit=L.get(design.kitId);
    section.innerHTML='<div><strong>'+t('UI 기본 시스템','Base UI system')+'</strong><small>'+esc(kit?.name||t('현재 프로젝트 디자인','Current project design'))+'</small></div>';
    if(onSelect){
      const picker=document.createElement('select');picker.id='project-kit';picker.setAttribute('aria-label',t('프로젝트 UI 기본 시스템','Project base UI system'));
      if(!p.designKit)picker.add(new Option(t('기존 디자인 유지','Keep existing design'),''));
      picker.add(new Option(t('프로젝트 대상에 맞춰 자동 선택','Choose for the target platform'),'auto'));
      for(const k of L.list())picker.add(new Option(k.name,k.id));
      picker.value=p.designKit||'';
      picker.onchange=async()=>{picker.disabled=true;try{await onSelect(picker.value);}finally{picker.disabled=false;}};
      section.append(picker);
    }
    if(kit){
      section.insertAdjacentHTML('beforeend',sampleMarkup(kit,false));
      const frame=section.querySelector('iframe'),sample=preview(kit,design.colors||paletteFor(kit));
      if(window.OfficeProjectFonts)window.OfficeProjectFonts.frame(frame,sample,p.fontId);
      else frame.srcdoc=sample;
      section.insertAdjacentHTML('beforeend',window.OfficeDesignEvidence.render(p,design,locale.lang));
    }
    host.before(section);
    projectViews.set(section,()=>{section.remove();projectControl(host,p,design,onSelect);});
  }
  window.addEventListener('mo-languagechange',()=>{
    for(const section of document.querySelectorAll('.stage-kit'))projectViews.get(section)?.();
  });
  window.OfficeKitCatalog=Object.freeze({mount,projectControl,displayReference});
})();
