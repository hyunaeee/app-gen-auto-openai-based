(() => {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const cleanColor = (value, fallback) => /^#[a-f\d]{6}$/i.test(value) ? value : fallback;
  const normalized = value => String(value || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; form-action \'none\'; base-uri \'none\'">';
  const pageHead = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' + policy + '<meta name="viewport" content="width=device-width,initial-scale=1">';
  const session = new Map();
  const en=()=>window.OfficeLocale?.lang==='en';
  const kindLabel=kind=>en()?({'흑백 설계안':'Wireframe','기획 시안':'Planning mockup','디자인 후보':'Design candidate','기능 초안':'Prototype','저장된 화면':'Saved screen','저장된 시작 화면':'Saved home screen'}[kind]||kind):kind;

  const routeTerms = [
    [/^(?:home|start|index|landing|welcome)$/, /시작|첫화면|홈|메인|home/i],
    [/^(?:profile|account)$/, /프로필|내정보|마이페이지|profile/i],
    [/^(?:admin|manage|management|moderation)$/, /관리|심사|승인|admin/i],
    [/^(?:card|cards|deck)$/, /카드|card/i],
    [/^(?:share|sharing)$/, /공유|share/i],
    [/^(?:search|lookup|find)$/, /검색|찾기|조회|search/i],
    [/^(?:status|progress|tracking)$/, /상태|현황|진행상황|status/i],
    [/^(?:list|history|archive)$/, /목록|이력|내역|보관함|list/i],
    [/^(?:settings|preferences)$/, /설정|환경설정|settings/i],
    [/^(?:edit|create|form|new)$/, /작성|만들기|편집|입력|create/i],
    [/^(?:dashboard|stats|analytics)$/, /대시보드|통계|분석|dashboard/i]
  ];

  function routeCandidates(content, scripts) {
    const elements = [...content.querySelectorAll('section[id],article[id],main[id],[role="tabpanel"],[data-page],[data-screen]')];
    const groups = new Map(), withHidden = new Set();
    for (const el of elements) {
      groups.set(el.parentNode,(groups.get(el.parentNode) || 0)+1);
      if (el.hidden) withHidden.add(el.parentNode);
    }
    const roots = elements.filter(el =>
      (el.matches('[data-page],[data-screen],[role="tabpanel"]') || (groups.get(el.parentNode)>1 && withHidden.has(el.parentNode))) &&
      (el.textContent.trim() || el.querySelector('input,select,textarea,button,img,svg,canvas')));
    const aliases = new Map(roots.filter(el=>el.id).map(el=>[el.id,new Set()]));
    // Recognize names of simple route wrappers in legacy files without running their code.
    for (const fn of scripts.matchAll(/\bfunction\s+([\w$]+)\s*\([^()]*\)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)) {
      for (const call of fn[2].matchAll(/\b(?:page|showPage|showScreen|navigate|goTo|route)\s*\(\s*([^,;){}]{1,140})/gi)) {
        for (const id of call[1].matchAll(/['"]([a-z][\w-]{0,50})['"]/gi)) aliases.get(id[1])?.add(fn[1]);
      }
    }
    return roots.map(el => {
      const names = [el.id,el.dataset.page,el.dataset.screen,...(aliases.get(el.id) || [])].filter(Boolean)
        .flatMap(name=>name.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/));
      return {el, names, headings:normalized([...el.querySelectorAll('h1,h2,h3,h4,legend')].map(node=>node.textContent).join(' ')),
        body:normalized(el.textContent), cards:el.querySelectorAll('article,.card,[role="article"]').length};
    });
  }

  function matchRoute(title, routes, used) {
    const key = normalized(title);
    const words = [...new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>1 && !['화면','페이지','보기','기능'].includes(word)))];
    const ranked = routes.filter(route=>!used.has(route.el)).map(route=>{
      const semantic = routeTerms.some(([name,meaning]) => meaning.test(key) && route.names.some(token=>name.test(token)));
      const headings = words.filter(word=>route.headings.includes(word)).length;
      const text = words.filter(word=>route.body.includes(word)).length;
      // Multiple card tiles identify a deck's overview when the same route also has a detail state.
      const deck = /카드|card/i.test(key) && route.names.some(name=>/^(?:cards?|deck)$/.test(name)) && route.cards>1;
      const score = (semantic?12:0) + Math.min(6,headings*2) + Math.min(5,text) + (deck?3:0);
      return {el:route.el,score,credible:semantic || (headings>=1 && text>=2)};
    }).filter(item=>item.credible).sort((a,b)=>b.score-a.score);
    return ranked[0] && (!ranked[1] || ranked[0].score-ranked[1].score>=2) ? ranked[0].el : null;
  }

  function shellAttributes(raw, tag) {
    // In HTML fragment parsing the browser drops the outer html and body tags.
    const attributes = "(?:[^\"'<>]|\"[^\"]*\"|'[^']*')*";
    const opening = raw.match(new RegExp('<'+tag+'\\b'+attributes+'>','i'))?.[0];
    if (!opening) return tag==='html'?' lang="ko"':'';
    const wrapper = document.createElement('template');
    wrapper.innerHTML=opening.replace(new RegExp('^<'+tag,'i'),'<div')+'</div>';
    const attrs=[...(wrapper.content.firstElementChild?.attributes || [])].filter(attr=>
      /^(?:id|class|lang|dir|style|data-[a-z0-9_-]+)$/i.test(attr.name));
    if(tag==='html'&&!attrs.some(attr=>attr.name==='lang'))attrs.push({name:'lang',value:'ko'});
    return attrs.map(attr=>' '+attr.name+'="'+escape(attr.value)+'"').join('');
  }

  function readScreenDocument(raw, includeRoutes=false, project) {
    if(project?.visualAssetsVersion===1&&raw===project.generatedHtml?.trim()&&
      (project.stage>=4||project.stage===3&&project.generatedHtml!==project.prototypeHtml))
      raw=globalThis.OfficeVisualAssets?.decorate(raw,project.generatedSpec?.visualAssets,project.visualAssetFiles)??raw;
    // Template contents stay inert throughout extraction, including their images and custom elements.
    const template = document.createElement('template');
    template.innerHTML = raw;
    const content = template.content;
    const styles = Array.from(content.querySelectorAll('style'), el =>
      '<style'+(el.media?' media="'+escape(el.media)+'"':'')+'>'+el.textContent.replace(/<\/style/gi,'<\\/style')+'</style>').join('');
    const scripts = includeRoutes?Array.from(content.querySelectorAll('script:not([src])'),el=>el.textContent).join('\n'):'';
    const nav = new Map();
    if(includeRoutes)for (const link of content.querySelectorAll('a[href^="#"],[aria-controls]')) {
      const target = link.getAttribute('aria-controls') || link.getAttribute('href')?.slice(1);
      if (target) nav.set(target, normalized(link.textContent));
    }
    for (const unsafe of content.querySelectorAll('script,style,link,base,meta,title,iframe,frame,object,embed,portal,template,noscript,audio,video,source,animate,set,animateTransform,animateMotion,discard')) unsafe.remove();
    for (const el of content.querySelectorAll('*')) {
      for (const attr of [...el.attributes]) {
        // Keep local symbols and gradients used by a saved screen's own SVG icons.
        if(el.namespaceURI==='http://www.w3.org/2000/svg' && /^(use|linearGradient|radialGradient|pattern|textPath)$/.test(el.localName) &&
           /^(href|xlink:href)$/.test(attr.name) && /^#[\w.-]+$/.test(attr.value))continue;
        if (/^on|^(href|xlink:href|action|formaction|target|srcset|ping|autofocus|srcdoc)$/i.test(attr.name) ||
            (attr.name === 'src' && !/^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(attr.value))) el.removeAttribute(attr.name);
      }
    }
    const components=window.OfficeScreenComponents;
    if(project&&components?.installed(raw))components.preview(content,components.plan(project));
    const head=pageHead.replace('<html lang="ko">',()=>'<html'+shellAttributes(raw,'html')+'>')+styles;
    const body='<body'+shellAttributes(raw,'body')+'>';
    const snapshot = inner => head+'<style>html{scrollbar-width:none}*{animation-play-state:paused!important;caret-color:transparent!important}</style></head>'+body+inner+'</body></html>';
    return {template,content,nav,scripts,snapshot};
  }

  function storedScreens(project, titles) {
    const raw = project.generatedHtml?.trim() || project.prototypeHtml?.trim();
    if (!raw) return {matches: new Map()};
    const {content,template,nav,scripts,snapshot}=readScreenDocument(raw,true,project);
    const candidates = [...content.querySelectorAll('section,article,main,[role="tabpanel"],[data-screen],[data-page],[data-office-screen],[id]')].filter(el => !el.matches('input,select,textarea,button,a,label,nav,h1,h2,h3,h4') && (el.textContent.trim() || el.querySelector('input,img,svg,button')));
    const routes = routeCandidates(content,scripts);
    const matches = new Map(), used = new Set();
    for (const title of titles) {
      const key = normalized(title);
      const node = candidates.find(el => !used.has(el) && el.dataset.officeScreen === String(titles.indexOf(title))) || candidates.find(el => !used.has(el) && [
        nav.get(el.id), normalized(el.getAttribute('aria-label')), normalized(el.dataset.screen), normalized(el.dataset.page),
        normalized(el.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > header h1,:scope > header h2')?.textContent),
        normalized(el.id)
      ].some(label => label && label === key)) || matchRoute(title,routes,used);
      if (!node) continue;
      used.add(node);
      const clone = node.cloneNode(true);
      clone.removeAttribute('hidden'); clone.removeAttribute('inert'); clone.removeAttribute('aria-hidden');
      if (clone.style.display==='none') clone.style.removeProperty('display');
      if (!node.hidden) clone.style.setProperty('display', 'revert', 'important');
      clone.style.setProperty('visibility', 'visible', 'important');
      let original = node, inner = clone.outerHTML;
      while ((original = original.parentElement)) {
        const parent = original.cloneNode(false);
        parent.removeAttribute('hidden');
        parent.innerHTML = inner;
        inner = parent.outerHTML;
      }
      matches.set(title, {html:snapshot(inner), kind:'저장된 화면', note:'저장된 HTML에서 이 화면과 연결된 영역을 발췌했습니다.'});
    }
    const hasContent = content.querySelector('main,section,article,form,h1,h2') && content.textContent.trim().length > 0;
    const start = !matches.size && hasContent ? {html:snapshot(template.innerHTML), kind:'저장된 시작 화면', note:'저장된 HTML의 첫 화면입니다. 동작 전의 화면 구성을 표시합니다.'} : null;
    return {matches, start};
  }

  const recipes = [
    ['account', /로그인|가입|인증|비밀번호|sign.?in|login|register account/i],
    ['result', /완료|성공|확인서|결과|(?:예약|신청|결제|주문)\s*확인$|success|confirmation/i],
    ['settings', /설정|프로필|마이페이지|환경|settings|profile/i],
    ['form', /등록|입력|추가|작성|편집|만들기|신청|^새\s|예약하기|create|edit|form|new/i],
    ['calendar', /캘린더|달력|일정|calendar|schedule/i],
    ['metrics', /통계|분석|대시보드|현황|달성률|dashboard|report|analytics/i],
    ['list', /목록|기록|검색|내역|리스트|모음|서재|탐색|search|list|history/i],
    ['detail', /상세|보기|소개|정보|detail|about/i]
  ];

  const wirePalette=['#222222','#f7f7f7','#e6e6e6'];
  const ui=(ko,english)=>en()?english:ko;
  function wireGridCSS(grid){
    return window.OfficeDesignLibrary.screenGridCSS+
      'header{padding-inline:var(--mo-grid-margin)}body .frame-body.mo-screen-grid{grid-template-columns:repeat(var(--mo-grid-columns),minmax(0,1fr));column-gap:var(--mo-grid-gutter)}'+
      '.frame-body.mo-screen-grid main{max-width:none;margin:0;padding:calc(4 * var(--mo-grid-unit)) 0}'+
      '.frame-body.mo-screen-grid nav{gap:var(--mo-grid-unit);padding:calc(2 * var(--mo-grid-unit)) 0;flex-direction:row;border-right:0}'+
      '.frame-body.mo-screen-grid nav span{padding:var(--mo-grid-unit) calc(2 * var(--mo-grid-unit))}'+
      '.mo-screen-grid :is(article,.search){padding:calc(4 * var(--mo-grid-unit));margin-block:calc(3 * var(--mo-grid-unit))}'+
      '.mo-screen-grid main>p{margin-block:calc(2 * var(--mo-grid-unit)) calc(4 * var(--mo-grid-unit))}'+
      '.mo-screen-grid .field-label{margin-bottom:calc(3 * var(--mo-grid-unit))}.mo-screen-grid .field{margin-top:var(--mo-grid-unit)}'+
      '@media(min-width:'+grid.desktopMinWidth+'px){body.side .frame-body.mo-screen-grid>nav{grid-column:span 3;flex-direction:column;align-self:stretch;border-right:1px solid #ccc}body.side .frame-body.mo-screen-grid>main{grid-column:4/-1}}';
  }
  function draftScreen(title,index,spec,design,wireLayout,candidate=false) {
    const wire=!candidate&&wireLayout!==undefined;
    const grid=wire&&window.OfficeDesignLibrary?.layoutGrid;
    const features=spec.features||[], actions=(spec.userFlow||[]).filter(step=>step.screen===title).map(step=>step.action).filter(Boolean);
    const words=title.split(/\s+/).filter(word=>word.length>1);
    const related=features.filter(feature=>words.some(word=>feature.includes(word)));
    const feature=related[0]||features[index%Math.max(1,features.length)]||title;
    const detect=text=>recipes.find(([,pattern])=>pattern.test(text))?.[0];
    const type=detect(title)||detect(actions.join(' '))||(index===0?'home':'detail');
    const text=escape;
    const featureLabel=text(feature),titleLabel=text(title);
    const action=label=>'<span class="action">'+text(label)+'</span>';
    const field=label=>{
      const object=label.match(/^(.{1,65}?)(?:을|를)\s*(?:작성|입력|기입|등록|수정|선택|추가)/u);
      const long=/감상|후기|본문|설명|메모|일기|review|description|notes/i.test(label);
      return '<div class="field-label">'+text(object?.[1]||label)+'<span class="field"'+(long?' style="min-height:76px"':'')+'></span></div>';
    };
    const rows=items=>items.map(item=>'<div class="row"><i aria-hidden="true"></i><span>'+text(item)+'</span><b aria-hidden="true">›</b></div>').join('');
    const context=actions[0]||spec.description||'';
    const items=[...new Set([...related,...features])].slice(0,3);
    const views={
      account:'<article>'+field(/전화|휴대폰|번호|phone/i.test(context)?ui('전화번호','Phone number'):ui('계정','Account'))+action(title)+'</article>',
      settings:'<article><div class="profile"><i></i><b>'+text(spec.audience)+'</b></div>'+rows(items)+'</article>',
      form:'<article>'+field(actions[0]||feature)+(actions[1]?field(actions[1]):'')+action(ui('저장','Save'))+'</article>',
      calendar:'<article><b>'+featureLabel+'</b><div class="calendar">'+[...ui('월화수목금토일','MTWTFSS'),...Array.from({length:28},(_,i)=>i+1)].map(day=>'<span>'+day+'</span>').join('')+'</div></article>',
      metrics:'<article><b>'+featureLabel+'</b><div class="chart" aria-hidden="true">'+[26,36,31,50,43,69,59,77].map(h=>'<i style="height:'+h+'%"></i>').join('')+'</div></article>',
      result:'<article class="result"><i aria-hidden="true">✓</i><b>'+text(actions[0]||title)+'</b></article>',
      list:'<div class="search"><i aria-hidden="true">⌕</i>'+text(title)+' · '+ui('검색','Search')+'</div><article>'+rows(items.length?items:[title])+'</article>',
      detail:'<article class="detail"><small>'+text(spec.name)+'</small><h2>'+featureLabel+'</h2>'+rows(related.slice(1))+'</article>',
      home:'<article class="hero"><small>'+text(spec.audience)+'</small><h2>'+featureLabel+'</h2></article><article>'+rows(items.slice(1))+'</article>'
    };
    const screens=[...new Set(spec.screens||[])];
    const library=window.OfficeDesignLibrary;
    const mobile=library?.mobileProfile?.(design.platform);
    const icons=library?.icons(design.kitId||'radix')?.icons||{};
    const screenIcon={account:'lock',result:'check',settings:'settings',form:'edit',calendar:'calendar',metrics:'grid',list:'list',detail:'info'};
    const destinations=mobile?screens.filter(name=>!['account','form','detail','result'].includes(detect(name))):[];
    const appNav=(wire||candidate)&&mobile&&destinations.length>=(design.platform==='android'?3:2)&&destinations.length<=5;
    const navPages=mobile?destinations:screens;
    const priorSteps=(spec.userFlow||[]).slice(0,Math.max(0,(spec.userFlow||[]).findIndex(step=>step.screen===title)));
    const navCurrent=appNav&&!destinations.includes(title)?priorSteps.reverse().find(step=>destinations.includes(step.screen))?.screen:title;
    const nav=(wire||candidate)&&navPages.length>1?'<nav'+(appNav?' class="mo-app-nav"':'')+' aria-label="'+ui('화면','Screens')+'">'+navPages.map((screen,i)=>'<span'+(screen===navCurrent?' aria-current="page"':'')+'>'+(appNav?'<i aria-hidden="true">'+(icons[screenIcon[detect(screen)]||(i===0?'home':'list')]||'')+'</i>':'')+text(screen)+'</span>').join('')+'</nav>':'';
    const layout=['top','side','cards'][Number(wireLayout)]||'top';
    const colors=wire?wirePalette:design.colors||wirePalette;
    const [brand,paper,accent]=wirePalette.map((fallback,i)=>cleanColor(colors[i],fallback));
    const onAccent=window.OfficeEngine?.contrastInk?.(accent)||'#171717';
    const radius=wire?5:Math.min(28,Math.max(0,Number(design.tokens?.radius)||0));
    const css=[
      ':root{--ink:'+brand+';--paper:'+paper+';--accent:'+accent+';--radius:'+radius+'px;color:#232323;background:var(--paper);font-family:system-ui,"Malgun Gothic",sans-serif}',
      '*{box-sizing:border-box}body{margin:0;line-height:1.5;overflow-wrap:anywhere}header{display:flex;align-items:center;gap:10px;min-height:48px;background:var(--ink);color:#fff;padding:10px clamp(15px,4vw,40px)}header i{width:15px;height:15px;border:2px solid currentColor;box-shadow:3px 3px 0 -1px var(--ink),4px 4px 0 currentColor}header b{font-size:17px}',
      'nav{display:flex;gap:5px;flex-wrap:wrap;padding:8px clamp(15px,4vw,40px);border-bottom:1px solid #ccc;background:#fff}nav span{font-size:13px;padding:5px 8px;border-radius:var(--radius);color:#484848}nav [aria-current]{background:#e8e8e8;color:#151515;font-weight:700}',
      'main{padding:clamp(18px,4vw,34px);max-width:800px;margin:auto;width:100%}h1,h2,p{margin:0}h1{font-size:clamp(23px,3.8vw,39px);line-height:1.24;letter-spacing:-.05em}h2{font-size:clamp(19px,2.8vw,30px);margin:.3em 0;line-height:1.35}main>p{margin:8px 0 18px;color:#444;font-size:16px;max-width:56ch}article,.search{border:1px solid #bbb;background:#fff;border-radius:var(--radius);padding:clamp(12px,3vw,22px);margin:12px 0}article:empty{display:none}',
      'small{font-size:13px}article.hero{background:var(--accent);color:'+onAccent+'}.row,.profile{display:flex;align-items:center;gap:12px}.row{min-height:48px;border-bottom:1px solid #ddd}.row:last-child{border:0}.row i,.profile i{width:16px;height:16px;flex:none;border:1px solid #888;background:var(--accent);border-radius:3px}.row b{margin-left:auto;color:#666}.profile{margin-bottom:16px}.profile i{width:32px;height:32px;border-radius:50%}',
      '.field-label{margin:0 0 14px;font-weight:600}.field{display:block;min-height:40px;margin-top:5px;border:1px solid #888;border-radius:var(--radius);background:#fafafa}.action{display:inline-block;padding:8px 18px;background:var(--ink);color:#fff;border-radius:var(--radius);font-weight:650}.search{padding:10px 14px;color:#555}.search i{margin-right:8px;font-style:normal}.calendar{display:grid;grid-template-columns:repeat(7,1fr);margin-top:12px;text-align:center}.calendar span{padding:5px 0;border:1px solid #eee}.chart{height:125px;display:flex;align-items:end;gap:4%;padding-top:12px}.chart i{width:9%;background:var(--accent);border-top:2px solid var(--ink)}.result{display:grid;justify-items:center;gap:12px;text-align:center;padding:28px}.result i{font-style:normal;background:#eee;border:1px solid #aaa;border-radius:100%;padding:7px 12px}',
      'body.side .frame-body{display:grid;grid-template-columns:minmax(74px,22%) minmax(0,1fr)}body.side nav{display:flex;flex-direction:column;align-items:stretch;align-content:start;padding:12px 7px;border:0;border-right:1px solid #ccc}body.cards nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(96px,100%),1fr));gap:7px;padding:12px;background:var(--paper);border:0}body.cards nav span{background:#fff;border:1px solid #bcbcbc;padding:9px;border-radius:var(--radius)}body.cards nav [aria-current]{border-color:#444;box-shadow:inset 0 -2px #444}'
    ].join('')+(grid?wireGridCSS(grid):'');
    const note=actions.length?actions.join(' '):feature;
    const paragraph=context&&type!=='result'?'<p>'+text(context)+'</p>':'';
    const mobileCSS=appNav?`@media(max-width:639px){
      body{padding-bottom:calc(64px + env(safe-area-inset-bottom,0px))}
      body .candidate-frame>nav.mo-app-nav,body .frame-body>nav.mo-app-nav{position:fixed;z-index:2;inset:auto 0 0;display:flex;flex-flow:row nowrap;align-items:stretch;gap:0;padding:3px 8px calc(3px + env(safe-area-inset-bottom,0px));border:0;border-top:1px solid color-mix(in srgb,var(--ink) 20%,var(--paper));background:var(--paper)}
      body nav.mo-app-nav>span{display:flex;flex:1 1 0;min-width:0;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:${mobile.touchTarget}px;padding:2px;color:var(--ink);background:transparent;border:0;box-shadow:none;font-size:11px;text-align:center;line-height:1.2}
      body nav.mo-app-nav i{display:grid;place-items:center;width:40px;height:22px;border-radius:20px}
      body nav.mo-app-nav svg{width:18px;height:18px}
      body nav.mo-app-nav [aria-current] i{background:${design.platform==='android'?'color-mix(in srgb,var(--accent) 25%,var(--paper))':'transparent'};color:var(--ink)}
      body nav.mo-app-nav [aria-current]{text-decoration:underline;text-underline-offset:2px;font-weight:700}
    }`:'';
    if(candidate){
      const direction=design.layout;
      const mainScreens=screens.filter(screen=>screen!==title);
      const records=mainScreens.map(screen=>({title:screen,action:(spec.userFlow||[]).find(step=>step.screen===screen)?.action||features[screens.indexOf(screen)]}));
      if(!records.length)records.push(...items.map(title=>({title})));
      const itemsHTML=records.map(({title,action})=>`<article class="candidate-item mo-card mo-ref-row">
        <span class="candidate-item-icon" aria-hidden="true">${icons[screenIcon[detect(title)]||'bookmark']||''}</span>
        <div><h2>${text(title)}</h2>${action&&action!==title?'<p>'+text(action)+'</p>':''}</div>
        <span class="candidate-item-open" aria-hidden="true">${icons.chevron||''}</span></article>`).join('');
      const special=['account','settings','form','calendar','metrics','result'].includes(type);
      const search=type==='list'?'<div class="search">'+(icons.search||'')+text(title)+' · '+ui('검색','Search')+'</div>':'';
      const lead=`<header class="candidate-lead mo-ref-summary" data-mo-region="lead"><h1 class="mo-ref-heading">${titleLabel}</h1>${paragraph.replace('<p>','<p class="mo-ref-measure">')}${search}</header>`;
      const collection=`<section data-mo-region="collection">${special?views[type]:''}${itemsHTML}</section>`;
      const composition=library.compositionCSS(direction,design.tokens?.gap);
      const font=/^["'\w\s,-]+$/.test(design.font||'')?design.font:'system-ui,sans-serif';
      const onBrand=window.OfficeEngine?.contrastInk?.(brand)||'#ffffff';
      const styles=`
        :root{--line:color-mix(in srgb,var(--ink) 24%, var(--paper));--subtle:color-mix(in srgb,var(--ink) 74%,var(--paper));color:var(--ink);font-family:${font}}
        body{background:var(--paper);color:var(--ink)}
        .candidate-mast{display:flex;align-items:center;gap:var(--mo-space,9px);min-height:42px;padding:8px clamp(16px,3vw,32px);border-bottom:1px solid var(--line);background:var(--paper);color:var(--ink)}
        .candidate-mast b{font-size:15px;letter-spacing:-.025em}.candidate-mast i{width:12px;height:12px;box-shadow:3px 3px var(--accent);background:var(--ink);border:0}
        .candidate-frame>nav{background:var(--paper);border-color:var(--line);padding:6px clamp(16px,3vw,32px);gap:6px}
        .candidate-frame>nav span{color:var(--subtle);font-size:12px}.candidate-frame>nav [aria-current]{background:var(--ink);color:${onBrand}}
        .candidate-shell{max-width:1152px;padding:clamp(16px,3vw,32px);margin:auto}
        .candidate-lead{display:block;min-height:0;padding:0;background:transparent;color:var(--ink)}
        .candidate-lead h1{font-size:clamp(30px,4.6vw,62px);font-weight:760;letter-spacing:-.055em;line-height:1.12}
        .candidate-lead p,.candidate-item p{color:var(--subtle);margin:9px 0 0;font-size:clamp(13px,1.7vw,17px);line-height:1.52;max-width:48ch}
        [data-mo-region=collection]>article{margin:0;min-width:0;padding:clamp(14px,2.5vw,28px);background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius)}
        .candidate-item h2{font-weight:680;line-height:1.25;letter-spacing:-.04em;font-size:clamp(17px,2.8vw,29px);margin:0}
        .candidate-item{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
        .candidate-item-icon,.candidate-item-open{display:inline-grid;place-items:center}
        .candidate-item-icon{width:34px;height:34px;border-radius:var(--mo-radius,9px);background:color-mix(in srgb,var(--accent) 13%,var(--paper));color:var(--ink)}
        .candidate-item-icon svg,.candidate-item-open svg,.candidate-lead .search svg{width:18px;height:18px}
        .candidate-item-open{color:var(--subtle)}.candidate-lead .search{display:flex;align-items:center;gap:8px;color:var(--subtle);background:var(--paper);margin-bottom:0}
        [data-mo-composition=grid] .candidate-lead{padding:clamp(20px,3.7vw,48px);background:var(--ink);color:${onBrand};border-radius:var(--radius)}
        [data-mo-composition=grid] .candidate-lead p,[data-mo-composition=sidebar] .candidate-lead p{color:inherit;opacity:.86}
        [data-mo-composition=grid] .candidate-item{box-shadow:inset 0 3px var(--accent)}
        [data-mo-composition=grid] .candidate-item{grid-template-columns:minmax(0,1fr) auto}
        [data-mo-composition=grid] .candidate-item-icon{grid-column:1/-1;justify-self:start}
        [data-mo-composition=editorial]{padding-top:12px;border-top:5px solid var(--ink)}
        [data-mo-composition=editorial] .candidate-lead h1{font-size:clamp(42px,6.8vw,88px);line-height:1.05;letter-spacing:-.055em}
        [data-mo-composition=editorial] .candidate-item,[data-mo-composition=index] .candidate-item{padding:13px 0;border:0;border-bottom:1px solid var(--line);border-radius:0}
        [data-mo-composition=index] .candidate-lead{border-bottom:3px solid var(--ink);padding-bottom:9px}
        [data-mo-composition=index] .candidate-lead h1{font-size:clamp(24px,3vw,38px)}
        [data-mo-composition=editorial] .candidate-item-icon{display:none}
        [data-mo-composition=editorial] .candidate-item{grid-template-columns:minmax(0,1fr) auto}
        [data-mo-composition=index] .candidate-item{grid-template-columns:auto minmax(0,1fr) auto}
        [data-mo-composition=index] .candidate-item-icon{width:24px;height:24px;background:none}
        [data-mo-composition=index] .candidate-item>div{display:flex;gap:14px;align-items:baseline;justify-content:space-between}
        [data-mo-composition=index] .candidate-item p{margin-top:0;font-size:13px}
        [data-mo-composition=index] .candidate-item h2{font-size:18px}
        [data-mo-composition=sidebar] .candidate-lead{padding:20px 16px;background:var(--ink);color:${onBrand};border-radius:var(--radius)}
        [data-mo-composition=sidebar] .candidate-lead h1{font-size:clamp(22px,3vw,40px)}
        [data-mo-composition=focus] .candidate-lead{text-align:center;padding-block:clamp(24px,4vw,56px)}
        [data-mo-composition=focus] .candidate-lead p{margin-inline:auto}
        [data-mo-composition=focus] .candidate-item{border-radius:20px}
        [data-mo-composition=focus] .candidate-item:first-child{background:var(--accent);color:${onAccent};border-color:var(--accent)}
        [data-mo-composition=focus] .candidate-item:first-child :is(.candidate-item-open,p){color:inherit}
        @media(min-width:640px){body.side .candidate-frame{display:grid;grid-template-columns:minmax(110px,15%) minmax(0,1fr)}
          body.side .candidate-frame>nav{display:flex;align-content:start;flex-direction:column;align-items:stretch;border-bottom:0;border-right:1px solid var(--line);padding:16px 8px}}
        @media(max-width:639px){body.side .candidate-frame>nav{display:flex;flex-direction:row;border-right:0}
          [data-mo-composition=index] .candidate-item>div{display:block}}
      `;
      const body=`<header class="candidate-mast"><i aria-hidden="true"></i><b>${text(spec.name)}</b></header><div class="candidate-frame">${nav}<main class="candidate-shell"><div data-mo-composition="${text(direction)}">${lead}${collection}</div></main></div>`;
      const kitCSS=library.previewCSS(design.kitId,design);
      const galleryCSS=window.OfficeGalleryReferences?.previewCSS(design.galleryId)||'';
      return {kind:'디자인 후보',note,html:pageHead+'<style>'+kitCSS+css+composition+styles+galleryCSS+mobileCSS+'</style></head><body class="'+layout+'">'+body+'</body></html>'};
    }
    return {kind:wire?'흑백 설계안':'기획 시안',note,html:pageHead+'<style>'+css+mobileCSS+'</style></head><body class="'+(nav?layout:'')+'"><header><i aria-hidden="true"></i><b>'+text(spec.name)+'</b></header><div class="frame-body'+(grid?' mo-screen-grid':'')+'">'+nav+'<main data-view="'+type+'"><h1>'+titleLabel+'</h1>'+paragraph+views[type]+'</main></div></body></html>'};
  }

  function showInitialRoute(content, raw) {
    const routes=[...content.querySelectorAll('section[id],main[id],article[id],.page[id],.view[id],.screen[id],[data-page],[data-screen],[data-office-screen],[role="tabpanel"]')]
      .filter(el=>el.textContent.trim() || el.querySelector('button,input,select,img,svg'));
    if(!routes.length)return;
    const hiddenSelector='[hidden],[inert],[aria-hidden="true"],.hidden,.is-hidden,.d-none';
    function inlineHidden(el) {
      return el.matches(hiddenSelector)||el.style.display==='none'||el.style.visibility==='hidden';
    }
    // Some routers publish their screens with a common display:none rule, then activate the
    // first screen in JavaScript. Read only that simple base rule when it has no active sibling.
    const hiddenClasses=['page','screen','view','panel'].filter(c=>
      new RegExp('\\.'+c+'\\s*\\{[^{}]*\\bdisplay\\s*:\\s*none\\b','i').test(raw));
    const hiddenByClass=el=>hiddenClasses.some(c=>el.classList.contains(c));
    const containsActive=el=>el.matches('.active,.is-active,.current,.selected,[data-active="true"],[aria-current="page"]');
    const byParent=new Map();
    for(const el of routes){
      const group=byParent.get(el.parentNode)||[];
      group.push(el);byParent.set(el.parentNode,group);
    }
    for(const [parent,siblings] of byParent){
      // An inactive tab's own nested tabs are not part of the initial screen.
      if(parent.nodeType===1 && parent.closest(hiddenSelector))continue;
      if(siblings.some(el=>!inlineHidden(el)&&(containsActive(el)||!hiddenByClass(el))))continue;
      const entry=siblings.find(containsActive)||siblings.find(el=>
        /^(?:home|start|landing|index|welcome|main|0)$/i.test(el.dataset.screen||el.dataset.page||el.dataset.officeScreen||el.id))||siblings[0];
      for(let node=entry;node;node=node.parentElement){
        if(!inlineHidden(node)&&!hiddenByClass(node))continue;
        node.removeAttribute('hidden');node.removeAttribute('inert');node.removeAttribute('aria-hidden');
        node.classList.remove('hidden','is-hidden','d-none');
        if(node.style.display==='none')node.style.removeProperty('display');
        if(hiddenByClass(node))node.style.setProperty('display','revert','important');
        if(node.style.visibility==='hidden')node.style.removeProperty('visibility');
      }
    }
  }

  function frameWithImage(frame,asset,firstScreen){
    if(!asset||!window.OfficeDesignImages||frame.title!==(asset.screen||firstScreen))return frame;
    return {...frame,html:window.OfficeDesignImages.decorate(frame.html,asset)};
  }
  function coverFor(project,spec,design,{storedOnly=false}={}) {
    const proto=project.prototypeHtml;
    const primary=project.generatedHtml;
    const sources=[[primary,primary===proto && project.stage<4?'기능 초안':'저장된 화면']];
    if(proto!==primary)sources.push([proto,'기능 초안']);
    for(const [raw,kind] of sources) {
      if(typeof raw!=='string'||!raw.trim())continue;
      const {template,content,snapshot}=readScreenDocument(raw,false,project);
      const visibleText=content.textContent.trim();
      const visual=content.querySelector('img[src],svg :is(path,rect,circle,polygon,use),button,input:not([type=hidden]),select,textarea');
      if(!visual && (!visibleText || /^(?:loading|please wait|로딩 중|불러오는 중)[\s.…!]*$/i.test(visibleText)))continue;
      showInitialRoute(content,raw);
      const title=content.querySelector('h1,h2,[role="heading"]')?.textContent.trim()||spec.name;
      const frame={html:snapshot(template.innerHTML),title,kind};
      const asset=kind==='기능 초안'?project.designImages?.wireframe:project.designImages?.design;
      return asset&&(!asset.screen||asset.screen===spec.screens?.[0]||asset.screen===title)&&window.OfficeDesignImages?
        {...frame,html:window.OfficeDesignImages.decorate(frame.html,asset)}:frame;
    }
    if(storedOnly)return null;
    const title=spec.screens?.[0] || spec.name || '시작 화면';
    return frameWithImage({title,...draftScreen(title,0,spec,design)},project.designImages?.design,title);
  }

  function framesFor(project, spec, design, wireframe=false, candidate=false) {
    const titles = [...new Set(spec.screens || [])];
    if(wireframe||candidate){
      const asset=project.designImages?.[wireframe?'wireframe':'design'];
      return titles.map((title,i)=>frameWithImage({title,...draftScreen(title,i,spec,design,project.wireLayout??0,candidate)},asset,titles[0]));
    }
    const {matches, start} = storedScreens(project, titles);
    const entry = start && titles.find(title => /^(홈|메인|대시보드|시작|첫\s*화면|홈\s*화면|home|dashboard|index)$/i.test(title.trim()));
    const frames = titles.map((title, i) => ({title, ...(matches.get(title) || (title === entry && start) || draftScreen(title, i, spec, design))}));
    if (start && !entry) frames.unshift({title:'시작 화면', ...start});
    const asset=project.designImages?.[project.stage<3?'wireframe':'design'];
    return frames.map(frame=>frameWithImage(frame,asset,titles[0]));
  }

  function createFullPreview(host, titleId) {
    const dialog=document.createElement('dialog');
    dialog.className='board-full mo-preview-dialog';
    dialog.setAttribute('aria-labelledby',titleId);
    dialog.innerHTML='<div class="board-full-bar"><div><strong></strong><small></small></div><button type="button" class="quiet" data-close>닫기</button></div><div class="board-full-view"><div><iframe referrerpolicy="no-referrer" sandbox></iframe></div></div>';
    const title=dialog.querySelector('strong'), preview=dialog.querySelector('iframe'), wrap=preview.parentElement;
    title.id=titleId;
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    host.append(dialog);
    let resize;
    const cleanup=()=>{resize?.disconnect();resize=undefined;preview.removeAttribute('srcdoc');};
    dialog.onclose=cleanup;
    const open=(frame,width,height,label=frame.title)=>{
      title.textContent=label;
      dialog.querySelector('small').textContent=kindLabel(frame.kind)+' · '+width+' × '+height;
      dialog.querySelector('[data-close]').textContent=en()?'Close':'닫기';
      preview.title=en()?label+' preview':label+' 확대 보기';
      showFrame(preview,frame.html,frame.fontId);
      dialog.showModal();
      function sizeFull(){
        const rect=wrap.parentElement.getBoundingClientRect();
        if(!rect.width)return;
        const factor=Math.min(1,rect.width/width);
        Object.assign(preview.style,{width:width+'px',height:Math.max(height,Math.floor(rect.height/factor))+'px',transform:'scale('+factor+')'});
        Object.assign(wrap.style,{width:width*factor+'px',height:Math.max(height*factor,rect.height)+'px'});
      }
      sizeFull();
      resize=new ResizeObserver(()=>{
        if(dialog.isConnected)sizeFull();else resize.disconnect();
      });
      resize.observe(wrap.parentElement);
    };
    open.dispose=()=>{if(dialog.open)dialog.close();cleanup();dialog.remove();};
    return open;
  }

  function mountCovers(host, cards, titleId='shelf-preview-title') {
    const stages=host.querySelectorAll('.mo-preview-stage');
    if(!stages.length)return;
    const openFull=createFullPreview(host,titleId);
    const layout=new Map();
    const resize=new ResizeObserver(entries=>{
      for(const {target,contentRect} of entries){
        if(contentRect.width>0)layout.get(target)(contentRect.width);
      }
    });
    stages.forEach((stage,index)=>{
      const {project,spec,design,storedFrame}=cards[index];
      const frame=storedFrame||coverFor(project,spec,design), mobile=project.target==='ios'||project.target==='android';
      frame.fontId=project.fontId;
      const width=mobile?390:1024, height=mobile?844:680;
      const cover=stage.parentElement, preview=document.createElement('iframe');
      preview.className='mo-preview-frame';
      preview.title=(project.name||spec.name)+' '+kindLabel(frame.kind);
      preview.setAttribute('sandbox','');
      preview.tabIndex=-1;preview.referrerPolicy='no-referrer';
      Object.assign(preview.style,{width:width+'px',height:height+'px'});
      showFrame(preview,frame.html,frame.fontId);stage.append(preview);
      cover.querySelector('.mo-preview-kind').textContent=kindLabel(frame.kind);
      cover.querySelector('.mo-preview-open').onclick=()=>openFull(frame,width,height,project.name||spec.name);
      const fit=stageWidth=>{
        const factor=mobile?Math.min(stageWidth/width,stage.clientHeight/460):stageWidth/width;
        preview.style.left=(stageWidth-width*factor)/2+'px';
        preview.style.transform='scale('+factor+')';
      };
      layout.set(stage,fit);
      if(stage.clientWidth)fit(stage.clientWidth);
      resize.observe(stage);
    });
    return ()=>{resize.disconnect();openFull.dispose();};
  }

  function showFrame(iframe,source,fontId){
    if(window.OfficeProjectFonts)window.OfficeProjectFonts.frame(iframe,source,fontId);
    else iframe.srcdoc=source;
  }
  function mountCandidates(host,project,spec,designs){
    const stages=[...host.querySelectorAll('[data-candidate-thumb]')];
    const mobile=project.target==='ios'||project.target==='android';
    const width=mobile?390:760;
    const resize=new ResizeObserver(entries=>{
      for(const {target,contentRect} of entries){
        if(contentRect.width>0)target.firstElementChild.style.transform='scale('+contentRect.width/width+')';
      }
    });
    const title=spec.screens?.[0]||spec.name;
    for(const stage of stages){
      const design=designs.find(option=>option.id===Number(stage.dataset.candidateThumb));
      const frame=frameWithImage({title,...draftScreen(title,0,spec,design,project.wireLayout??0,true)},project.designImages?.design,title);
      const preview=document.createElement('iframe');
      preview.title=design.name;preview.tabIndex=-1;preview.setAttribute('sandbox','');preview.referrerPolicy='no-referrer';
      Object.assign(preview.style,{width:width+'px',height:Math.round(width * .68)+'px',transform:'scale('+stage.clientWidth/width+')'});
      showFrame(preview,frame.html,project.fontId);
      stage.append(preview);resize.observe(stage);
    }
    return ()=>resize.disconnect();
  }
  function mount(host, project, spec, design, {embedded=false,wireframe=false,candidate=false,saveFigmaUrl,saveFigmaReference}={}) {
    const frames = framesFor(project,spec,design,wireframe,candidate);
    const grid=wireframe&&window.OfficeDesignLibrary?.layoutGrid;
    const stateKey=(embedded?'embedded:':'standalone:')+project.id;
    const state = session.get(stateKey) || {size:project.target==='web'?'desktop':'mobile',zoom:1,index:0,left:0,top:0};
    session.set(stateKey,state);
    function previewSource(frame){
      if(!grid||!state.guides)return frame.html;
      const guideCSS='<style>.wire-guides{pointer-events:none;position:fixed;inset:0;z-index:20}.wire-guides>i{grid-column:auto;background:#4260af18;border-inline:1px solid #4260af48}'+
        '@media(width < '+grid.desktopMinWidth+'px){.wire-guides>i:nth-child(n+'+(grid.mobile.columns+1)+'){display:none}}</style>';
      const guide='<div class="mo-screen-grid wire-guides" aria-hidden="true">'+'<i></i>'.repeat(grid.desktop.columns)+'</div>';
      return frame.html.replace('</head>',guideCSS+'</head>').replace('</body>',guide+'</body>');
    }
    host.classList.toggle('board-embedded',embedded);
    state.index = Math.min(state.index,Math.max(0,frames.length - 1));
    const options = frames.map((frame, i) => '<button type="button" data-layer="' + i + '" data-screen-title="'+escape(frame.title)+'"><span aria-hidden="true">▦</span>' + escape(frame.title) + '</button>').join('');
    const heading=embedded
      ? '<header class="board-embed-heading"><h3>'+ (wireframe?ui('흑백 와이어프레임','Wireframes'):ui('화면 미리보기','Screen previews'))+'</h3></header>'
      : '<div class="board-heading"><div><a href="#project/'+encodeURIComponent(project.id)+'">‹ '+ui('프로젝트 작업실','Project workspace')+'</a><h1>'+ui('디자인 보드','Design board')+'</h1><p>'+escape(spec.name)+'</p></div></div>';
    host.innerHTML=heading+'<div class="design-board"><div class="board-toolbar"><div role="group" aria-label="'+ui('프레임 크기','Frame size')+'"><button type="button" data-size="desktop">'+ui('데스크톱','Desktop')+'</button><button type="button" data-size="mobile">'+ui('모바일','Mobile')+'</button></div><div role="group" aria-label="'+ui('캔버스 배율','Canvas zoom')+'"><button type="button" data-zoom="out" aria-label="'+ui('축소','Zoom out')+'">−</button><output data-scale></output><button type="button" data-zoom="in" aria-label="'+ui('확대','Zoom in')+'">＋</button><button type="button" data-zoom="fit">'+ui(embedded?'화면 맞춤':'전체 맞춤',embedded?'Fit screen':'Fit all')+'</button></div></div>'+
      '<div class="board-layout"><section class="board-layers" aria-label="'+ui('화면 목록','Screens')+'"><h2>'+ui('화면','Screens')+' <small>'+frames.length+'</small></h2><div>'+options+'</div></section><div class="board-viewport" tabindex="0" aria-label="'+ui('디자인 캔버스. 빈 공간을 끌거나 방향키로 이동하세요','Design canvas. Drag the background or use the arrow keys to pan.')+'"><div class="board-space"><div class="board-sheet"></div></div></div><section class="board-inspector" aria-label="'+ui('선택 화면 속성','Selected frame details')+'" aria-live="polite"></section></div></div>';
    const viewport = host.querySelector('.board-viewport'), sheet = host.querySelector('.board-sheet'), space = host.querySelector('.board-space');
    const inspector = host.querySelector('.board-inspector'), scaleOutput = host.querySelector('[data-scale]');
    const slots = frames.map((frame, index) => {
      const element = document.createElement('div');
      element.className = 'board-frame';
      element.innerHTML = '<span class="board-caption">' + escape(frame.title) + '</span><span class="board-surface"></span><small class="board-source">' + kindLabel(frame.kind) + '</small><button type="button" data-frame="' + index + '" aria-label="' + escape(frame.title) + ui(' 선택',' · Select')+'"></button>';
      const preview = document.createElement('iframe');
      preview.title = frame.title + ' ' + frame.kind;
      preview.tabIndex = -1;
      preview.setAttribute('sandbox','');
      preview.referrerPolicy = 'no-referrer';
      frame.fontId=wireframe?undefined:project.fontId;
      showFrame(preview,previewSource(frame),frame.fontId);
      element.querySelector('.board-surface').append(preview);
      sheet.append(element);
      return {element, preview};
    });
    let width, height, thumb, cols, gapX, gapY, sheetW, sheetH;
    function zoom(value) {
      state.zoom = Math.min(2 * width / thumb, Math.max(.12, value));
      sheet.style.transform = 'scale(' + state.zoom + ')';
      space.style.width = Math.ceil(sheetW * state.zoom) + 'px';
      space.style.height = Math.ceil(sheetH * state.zoom) + 'px';
      scaleOutput.textContent = Math.round(state.zoom * thumb / width * 100) + '%';
    }
    function layout(columnOverride) {
      const available = viewport.clientWidth;
      if(embedded && !state.sizeChosen && project.target==='web' && available)state.size=available<490?'mobile':'desktop';
      const mobile = state.size === 'mobile';
      width = mobile ? 390 : embedded&&wireframe?Math.min(960,Math.max(640,available-32)):1280;
      height = mobile ? 844 : embedded&&wireframe?610:800;
      const preferredCols = mobile ? (available >= 640 ? 3 : available >= 300 ? 2 : 1) : (available >= 560 ? 2 : 1);
      const defaultCols = Math.min(preferredCols,frames.length || 1);
      thumb = embedded?Math.max(90,Math.min(width,available-32)):Math.min(mobile ? 180 : 352, Math.max(90, Math.floor((available - 16)/defaultCols) - 32));
      cols = embedded?1:columnOverride || defaultCols;
      gapX = thumb + 32; gapY = Math.ceil(height * thumb / width) + 72;
      sheetW = embedded?thumb+32:16+cols*gapX; sheetH = embedded?gapY+8:16 + Math.ceil(frames.length / cols) * gapY;
      slots.forEach(({element, preview}, i) => {
        element.style.left = (embedded?16:24+i%cols*gapX)+'px'; element.style.top = (embedded?12:20+Math.floor(i/cols)*gapY)+'px';
        element.style.width = thumb + 'px';
        element.querySelector('.board-surface').style.height = (height * thumb / width) + 'px';
        Object.assign(preview.style,{width:width+'px',height:height+'px', transform:'scale(' + thumb / width + ')'});
      });
      sheet.style.width = sheetW + 'px'; sheet.style.height = sheetH + 'px';
      for (const b of host.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed',String(b.dataset.size === state.size));
      zoom(state.zoom);
    }
    function select(index, center) {
      const frame = frames[index]; if (!frame) return;
      state.index = index;
      if(embedded)slots.forEach(({element},i)=>{element.hidden=i!==index;});
      for (const b of host.querySelectorAll('[data-layer],[data-frame]')) b.setAttribute('aria-pressed', String(Number(b.dataset.frame ?? b.dataset.layer) === index));
      if(embedded){
        inspector.innerHTML='<strong>'+escape(frame.title)+'</strong><span class="board-kind">'+kindLabel(frame.kind)+'</span><p>'+escape(frame.note)+'</p>';
        if(center)viewport.scrollTo(0,0);
        return;
      }
      const colors = (wireframe?wirePalette:design.colors||[]).filter(color => cleanColor(color,'')).map(color => '<li><i style="background:' + color + '"></i><code>' + color + '</code></li>').join('');
      inspector.innerHTML = '<h2>'+ui('프레임 속성','Frame details')+'</h2><h3>' + escape(frame.title) + '</h3><p class="board-kind">' + kindLabel(frame.kind) + '</p><p>' + escape(frame.note) + '</p><dl><dt>'+ui('크기','Size')+'</dt><dd>' + width + ' × ' + height + '</dd><dt>'+ui('디자인','Design')+'</dt><dd>' + (wireframe?ui('와이어프레임','Wireframe'):escape(design.name)) + '</dd></dl><h4>'+(wireframe?ui('설계안 색상','Wireframe colors'):ui('프로젝트 색상','Project colors'))+'</h4><ul>' + colors + '</ul>';
      if (center) {
        const card = slots[index].element;
        viewport.scrollTo({left:Math.max(0,(card.offsetLeft+thumb/2)*state.zoom-viewport.clientWidth/2),top:Math.max(0,(card.offsetTop+card.offsetHeight/2)*state.zoom-viewport.clientHeight/2)});
      }
    }
    function fit() {
      if(embedded){
        layout();zoom(Math.min((viewport.clientWidth-2)/sheetW,(viewport.clientHeight-2)/sheetH,1));
        viewport.scrollTo(0,0);return;
      }
      let best = 0, count = 1;
      for (let columns = 1; columns <= frames.length; columns++) {
        const factor = Math.min((viewport.clientWidth - 6)/(16+columns*gapX),(viewport.clientHeight-6)/(16+Math.ceil(frames.length/columns)*gapY),2);
        if (factor > best) {best=factor; count=columns;}
      }
      layout(count); zoom(best || 1);
      viewport.scrollTo(0,0);
    }
    const openFull=createFullPreview(host,'board-full-title');
    if(grid){
      const guideButton=document.createElement('button');
      guideButton.type='button';guideButton.dataset.guides='';
      guideButton.textContent=ui('그리드','Grid');guideButton.setAttribute('aria-pressed',String(Boolean(state.guides)));
      host.querySelector('.board-toolbar').append(guideButton);
    }
    const fullButton = document.createElement('button');
    fullButton.type='button'; fullButton.dataset.full=''; fullButton.textContent=ui('선택 화면 크게 보기','Expand selected screen');
    fullButton.disabled=!frames.length;
    host.querySelector('.board-toolbar').append(fullButton);
    host.onclick = event => {
      const b = event.target.closest('button'); if (!b || !host.contains(b)) return;
      if (b.dataset.full !== undefined && frames[state.index]){
        const frame=frames[state.index];
        openFull({...frame,html:previewSource(frame)},width,height);
      }
      if(grid&&b.hasAttribute('data-guides')){
        state.guides=!state.guides;b.setAttribute('aria-pressed',String(state.guides));
        slots.forEach(({preview},i)=>showFrame(preview,previewSource(frames[i]),frames[i].fontId));
      }
      if (b.dataset.size) {state.sizeChosen=true;state.size = b.dataset.size; layout(); select(state.index,true);}
      if (b.dataset.layer !== undefined) select(Number(b.dataset.layer),true);
      if (b.dataset.frame !== undefined) select(Number(b.dataset.frame),false);
      if (b.dataset.zoom === 'fit') fit();
      if (['in','out'].includes(b.dataset.zoom)) {
        const before = state.zoom, x = viewport.scrollLeft + viewport.clientWidth/2, y = viewport.scrollTop + viewport.clientHeight/2;
        zoom(before * (b.dataset.zoom === 'in' ? 1.25 : .8));
        viewport.scrollTo(x*state.zoom/before - viewport.clientWidth/2,y*state.zoom/before - viewport.clientHeight/2);
      }
    };
    let drag;
    viewport.onpointerdown = event => {
      if (event.button !== 0 || event.pointerType === 'touch' || event.target.closest('button')) return;
      drag = {x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
      viewport.setPointerCapture(event.pointerId); viewport.classList.add('dragging');
    };
    viewport.onpointermove = event => {if (drag) viewport.scrollTo(drag.left+drag.x-event.clientX,drag.top+drag.y-event.clientY);};
    viewport.onlostpointercapture = () => {drag = null; viewport.classList.remove('dragging');};
    viewport.onscroll = () => {state.left=viewport.scrollLeft; state.top=viewport.scrollTop;};
    layout(); select(state.index,false); viewport.scrollTo(state.left,state.top);
    const releaseFigma=saveFigmaUrl&&window.OfficeFigmaBoard.mount(host.querySelector('.design-board'),project,saveFigmaUrl,saveFigmaReference);
    let lastWidth=viewport.clientWidth;
    const resize = new ResizeObserver(() => {
      if (!host.isConnected) {resize.disconnect(); return;}
      if (viewport.clientWidth && viewport.clientWidth !== lastWidth) {lastWidth=viewport.clientWidth;layout();}
    });
    resize.observe(viewport);
    return ()=>{releaseFigma?.();resize.disconnect();openFull.dispose();host.onclick=null;viewport.onscroll=null;viewport.onpointerdown=viewport.onpointermove=viewport.onlostpointercapture=null;};
  }

  window.OfficeBoard = Object.freeze({mount,coverFor,mountCovers,mountCandidates});
})();
