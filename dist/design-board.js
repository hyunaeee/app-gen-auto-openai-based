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

  function wireItemLabels(title){
    if(/신간|도서|책장|서재|독서|(?:^|\s)책(?:\s|$)|\b(?:books?|bookshelf|reading list)\b/i.test(title))
      return [ui('도서명','Book title'),ui('책 소개','Book description'),ui('책 표지','Book cover'),'portrait'];
    if(/서점|책방|\b(?:bookshop|bookstore)s?\b/i.test(title))
      return [ui('서점 이름','Bookshop name'),ui('서점 소개','About the bookshop'),ui('서점 사진','Bookshop photo'),'landscape'];
    if(/상품|제품|\b(?:product|merchandise|catalog)s?\b/i.test(title))
      return [ui('상품명','Product name'),ui('상품 설명','Description'),ui('상품 사진','Product photo'),'square'];
    if(/레시피|음식점|전시|작품|앨범|영화|\b(?:recipe|artwork|album|movie)s?\b/i.test(title))
      return [ui('이름','Name'),ui('소개','Description'),ui('대표 이미지','Main image'),'square'];
    return [ui('제목','Title'),ui('설명','Description'),'',''];
  }

  function wireAction(behaviour){
    for(const step of behaviour){
      const save=step.match(/(책장|서재|보관함|장바구니|즐겨찾기|목록)(?:에|으로)\s*(?:담|넣|추가|저장)/u);
      if(save)return save[1]+(/담|넣/u.test(save[0])?'에 담기':'에 추가');
      const pick=step.match(/(신간|도서|책|상품|제품)(?:을|를)\s*(담|저장)/u);
      if(pick)return pick[1]+(pick[2]==='담'?' 담기':' 저장');
      const edit=step.match(/(메모|감상|후기|서평|댓글|기록|리뷰)(?:을|를)?\s*(작성|남긴|쓴다|추가|수정)/u);
      if(edit)return edit[1]+({작성:' 작성',남긴:' 남기기',쓴다:' 쓰기',추가:' 추가',수정:' 수정'}[edit[2]]);
      const english=step.match(/\b((?:save|add) to (?:my |the )?(?:bookshelf|library|cart|favorites|collection)|(?:write|add|edit) (?:a |the )?(?:note|review|comment))\b/i);
      if(english)return english[1][0].toUpperCase()+english[1].slice(1);
    }
    return '';
  }

  function wireContent(title,spec,actions,fallbackType) {
    const details=(spec.featureDetails||[]).filter(item=>item?.screen===title);
    const sources=(spec.dataSources||[]).filter(source=>details.some(item=>item.sourceIds?.includes(source.id)));
    const fields=[...new Set(sources.flatMap(source=>source.fields||[]))];
    const manualFields=[...new Set(sources.filter(source=>source.method==='manual').flatMap(source=>source.fields||[]))];
    const collection=(spec.sampleData?.collections||[]).find(group=>group?.screen===title&&group.records?.length);
    const records=(collection?.records||[]).slice(0,3);
    const asset=(spec.visualAssets||[]).find(slot=>slot?.screen===title&&['photo','illustration'].includes(slot.kind));
    const behaviour=[...new Set([...actions,...details.map(item=>item.action)].filter(Boolean))];
    const intent=[title,...behaviour,...details.map(item=>item.name)].join(' ');
    const [itemTitle,itemDescription,imageLabel,aspect]=wireItemLabels(title);
    const map=/지도|\bmap\b/i, upload=/업로드|파일\s*(?:올리|첨부)|\bupload\b/i;
    const list=/책장|보관함|즐겨찾기|장바구니|신간|받은\s*편지|인박스|검색|탐색|찾기|목록|\b(?:bookshelf|favorites|archive|collection|releases|inbox|search|browse|find)\b/i;
    const titled=recipes.find(([,pattern])=>pattern.test(title))?.[0];
    let type;
    if(upload.test(title))type='upload';
    else if(map.test(title))type='map';
    else if(/검색\s*결과|\bsearch results\b/i.test(title))type='list';
    else if(/(?:^|\s)(?:홈|메인|home|dashboard home)(?:\s*화면)?$/i.test(title))type='home';
    else if(titled)type=titled;
    else if(list.test(title)||collection||(imageLabel&&/고[르른릅]|선택|둘러|찾|검색|\b(?:choose|select|browse|find)\b/i.test(intent)))type='list';
    else if(upload.test(intent))type='upload';
    else if(map.test(intent))type='map';
    else type=fallbackType;

    const lines='<span class="wf-lines" aria-hidden="true"><i></i><i></i></span>';
    const art='<span class="wf-media" aria-hidden="true"></span>';
    const imageName=asset?.alt||asset?.subject||imageLabel;
    const labelledArt=imageName?'<figure class="wf-figure" data-aspect="'+escape(asset?.aspect||aspect)+'">'+art+'<figcaption>'+escape(imageName)+'</figcaption></figure>':'';
    const tag=(tagName,value)=>value?'<'+tagName+'>'+escape(value)+'</'+tagName+'>':'';
    const button=value=>'<span class="action">'+escape(value)+'</span>';
    const callToAction=wireAction(behaviour);
    const row=(name,detail,thumb=false)=>'<div class="wf-item">'+(thumb?art:'')+'<div>'+
      (name?tag('strong',name)+tag('small',detail):lines)+'</div><b aria-hidden="true">›</b></div>';
    const sampleNote='<small class="wf-sample">'+ui('예시 데이터','Sample data')+'</small>';
    const recordRows=()=>'<article class="wf-rows">'+(records.length?sampleNote+records.map(record=>row(record.name,record.detail,!!imageName)).join(''):
      row(itemTitle,'',!!imageName)+row('','',!!imageName)+row('','',!!imageName))+'</article>';
    const propertyRows=labels=>'<dl class="wf-properties">'+labels.slice(0,4).map(label=>'<div><dt>'+escape(label)+'</dt><dd>'+lines+'</dd></div>').join('')+'</dl>';
    const search='<div class="search wf-search"><i aria-hidden="true"></i>'+escape(ui('검색','Search'))+'</div>';
    const note=behaviour[0]||details[0]?.name||'';
    let body;
    switch(type){
      case 'map':
        body='<div class="wf-map" role="img" aria-label="'+ui('지도 자리','Map placeholder')+'"><span>'+ui('지도','Map')+'</span></div>'+
          (records.length?recordRows():propertyRows(fields));
        break;
      case 'upload':
        body='<article class="wf-upload"><span aria-hidden="true">↑</span>'+button(ui('파일 선택','Choose file'))+'</article>';
        break;
      case 'form':
      case 'account': {
        const inferred=behaviour.map(step=>step.match(/^(.{1,48}?)(?:을|를)\s*(?:작성|입력|기입|등록|수정|선택|추가)/u)?.[1]||
          step.match(/^(?:enter|write|select|edit)\s+(?:the\s+|an?\s+)?(.{1,40}?)[.!]?$/i)?.[1]).filter(Boolean);
        const names=manualFields.length?manualFields:inferred;
        const fallback=type==='account'?(/이메일|e-?mail/i.test(intent)?ui('이메일','Email'):ui('계정','Account')):ui('입력란','Input');
        const save=type==='account'?title:/신청|예약|제출|submit|book/i.test(title)?title:ui('저장','Save');
        body='<article class="wf-form">'+[...new Set(names.length?names:[fallback])].slice(0,4).map(name=>'<div class="field-label">'+escape(name)+
          '<span class="field'+(/감상|후기|설명|메모|본문|review|description|notes/i.test(name)?' wf-long':'')+'"></span></div>').join('')+button(save)+'</article>';
        break;
      }
      case 'detail': {
        const record=records[0];
        body='<article class="wf-detail">'+(record?sampleNote:'')+'<div class="wf-detail-head">'+labelledArt+
          '<div>'+tag('h2',record?.name||itemTitle)+lines+'</div></div><div class="wf-description">'+
          (record?tag('p',record.detail):tag('strong',itemDescription)+lines)+'</div>'+propertyRows(fields)+
          (record?.children||[]).slice(0,3).map(name=>row(name,'')).join('')+(callToAction?button(callToAction):'')+'</article>';
        break;
      }
      case 'list':
        body=(/검색|찾기|\b(?:search|find)\b/i.test(intent)?search:'')+recordRows()+(callToAction?button(callToAction):'');
        break;
      case 'metrics':
        body='<article class="wf-report">'+(details[0]?.name!==title?tag('strong',details[0]?.name):'')+
          '<div class="wf-plot" role="img" aria-label="'+ui('차트 자리','Chart placeholder')+'">'+tag('span',ui('차트','Chart'))+'</div></article>'+
          (records.length?recordRows():propertyRows(fields));
        break;
      case 'calendar':
        body='<article><div class="calendar wf-calendar">'+[...ui('월화수목금토일','MTWTFSS')].map(day=>tag('b',day)).join('')+
          '<i aria-hidden="true"></i>'.repeat(28)+'</div></article>'+(records.length?recordRows():'');
        break;
      case 'result':
        body='<article class="result"><i aria-hidden="true">✓</i>'+(tag('strong',details[0]?.outcome||note)||lines)+'</article>';
        break;
      default: {
        const labels=details.length?details.map(item=>item.name).filter(name=>name&&name!==title):
          type==='home'?(spec.features||[]).filter(name=>name!==title):[];
        body=labelledArt+(records.length?recordRows():fields.length?propertyRows(fields):
          '<article class="wf-rows">'+(labels.length?labels.slice(0,4).map(name=>row(name,'')).join(''):row('','')+row('',''))+'</article>');
      }
    }
    return {type,body,note:behaviour.join(' ')||note,summary:type==='result'?'':note};
  }

  const wireCSS=`
    button[data-wire-hotspot]{appearance:none;font:inherit;cursor:pointer;color:inherit}
    button.wf-item[data-wire-hotspot]{width:100%;background:transparent;border:0;border-bottom:1px solid #ccc;text-align:start}
    button.action[data-wire-hotspot]{color:white;border:1px solid var(--ink);font-size:14px;min-height:44px}
    button.wf-row-action[data-wire-hotspot]{flex:none;padding:5px 9px}
    button.wf-nav-action[data-wire-hotspot]{background:transparent;border:0;padding:5px 8px;font-size:13px}
    [data-wire-hotspot]:focus-visible,.field:focus-visible{outline:3px solid #555;outline-offset:2px}
    [data-wire-hotspot]:hover{box-shadow:inset 0 0 0 2px #818181}
    .wf-context{display:block;margin-bottom:4px;color:#575757}
    input.field{font:inherit;padding:8px;width:100%}
    header{background:white;color:#262626;border-bottom:1px solid #bcbcbc}header i{border-radius:2px;box-shadow:none}
    main h1{font-size:clamp(24px,3.8vw,38px)}.wf-main{color:#252525}
    .wf-item{display:flex;align-items:center;gap:14px;min-height:62px;border-bottom:1px solid #dadada;padding:9px 0}
    .wf-item:last-child{border-bottom:0}.wf-item>div{min-width:0;flex:1}.wf-item>b{font-weight:500;color:#666}
    .wf-item strong,.wf-item small,.wf-detail small{display:block}.wf-item small,.wf-figure figcaption,.wf-detail p{color:#555}
    .wf-sample{display:block;font-size:11px;letter-spacing:.02em;color:#555}
    .wf-lines{display:grid;gap:7px;max-width:16rem;padding-block:5px}.wf-lines i{width:72%;height:7px;background:#d0d0d0;border-radius:2px}.wf-lines i+i{width:46%;height:5px;background:#e5e5e5}
    .wf-figure{margin:0 0 14px}.wf-media{display:block;flex:none;width:48px;height:44px;border:1px solid #bababa;border-radius:3px;background:
      linear-gradient(to top right,transparent 49.1%,#c9c9c9 49.6% 50.4%,transparent 50.9%),linear-gradient(to bottom right,transparent 49.1%,#c9c9c9 49.6% 50.4%,transparent 50.9%),#eee}
    .wf-figure .wf-media{width:100%;height:clamp(92px,18vw,164px)}.wf-figure figcaption{font-size:12px;margin-top:4px}
    .wf-detail-head{display:flex;align-items:center;gap:clamp(14px,3vw,28px)}.wf-detail-head>div{flex:1;min-width:0}
    .wf-detail-head .wf-figure{flex:0 0 clamp(76px,24%,140px);margin:0}.wf-detail-head .wf-media{height:auto;aspect-ratio:1}
    .wf-detail-head [data-aspect=portrait] .wf-media{aspect-ratio:3/4}.wf-detail-head [data-aspect=landscape] .wf-media{aspect-ratio:4/3}
    .wf-description{margin-block:16px 8px;padding-block:14px 6px;border-top:1px solid #ccc}.wf-detail .action{margin-top:8px}
    .wf-map,.wf-plot{display:grid;place-items:center;border:1px solid #c1c1c1;border-radius:4px;color:#414141}
    .wf-map{height:clamp(190px,37vw,320px);margin-block:12px;background:
      linear-gradient(28deg,transparent 36%,#fff 36% 39%,transparent 39%),linear-gradient(132deg,transparent 53%,#fff 53% 57%,transparent 57%),
      repeating-linear-gradient(12deg,transparent 0 36px,#fff 36px 40px),repeating-linear-gradient(104deg,#e6e6e6 0 54px,#fff 54px 58px)}
    .wf-map span,.wf-plot span{background:#fff;padding:3px 10px;border:1px solid #aaa;border-radius:3px;font-size:12px}
    .wf-plot{height:clamp(132px,24vw,220px);margin-top:8px;background:repeating-linear-gradient(to top,#cfcfcf 0 1px,transparent 1px 25%),#f6f6f6}
    .wf-search{display:flex;align-items:center;gap:12px}.wf-search i{width:15px;height:15px;border:1.5px solid;border-radius:50%;position:relative;margin:0}.wf-search i:after{content:'';position:absolute;width:6px;border-top:1.5px solid;top:100%;left:80%;transform:rotate(45deg)}
    .wf-properties{margin:8px 0}.wf-properties>div{display:grid;grid-template-columns:minmax(6rem,1fr) 2fr;gap:16px;align-items:center;padding:10px 0;border-bottom:1px solid #ccc}.wf-properties dd{margin:0}
    .wf-form .field{min-height:44px;background:#f8f8f8}.wf-form .field.wf-long{min-height:86px}.wf-form .action,.wf-upload .action{min-height:42px}
    .wf-upload{display:grid;justify-items:center;align-content:center;gap:16px;min-height:168px;border:2px dashed #aaa}.wf-upload>span:first-child{font-size:30px}
    .wf-calendar{margin:0}.wf-calendar b{font-size:12px;color:#555}.wf-calendar i{min-height:32px;border:1px solid #eee}
  `;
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
      body .candidate-frame>nav.mo-app-nav [aria-current]{background:transparent;color:var(--ink)}
      body{height:100dvh;display:flex;flex-direction:column;overflow:hidden;padding-bottom:0}body>header{flex:none}
      body .frame-body,body .candidate-frame{min-height:0;flex:1;overflow:auto;align-content:start;margin-bottom:calc(8px + ${mobile.touchTarget}px + env(safe-area-inset-bottom,0px))}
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
        .candidate-item,nav span{position:relative}
        [data-candidate-screen]{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;border-radius:inherit;background:transparent;cursor:pointer}
        [data-candidate-screen]:focus-visible{outline:3px solid var(--ink);outline-offset:-3px}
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
    if(wire){
      const frame=wireContent(title,spec,actions,type);
      const summary=frame.summary&&frame.summary!==title?'<p>'+text(frame.summary)+'</p>':'';
      return {kind:'흑백 설계안',note:frame.note,html:pageHead+'<style>'+css+wireCSS+mobileCSS+'</style></head><body class="'+(nav?layout:'')+
        '"><header><i aria-hidden="true"></i><b>'+text(spec.name)+'</b></header><div class="frame-body'+(grid?' mo-screen-grid':'')+
        '">'+nav+'<main class="wf-main" data-view="'+frame.type+'"><h1>'+titleLabel+'</h1>'+summary+frame.body+'</main></div></body></html>'};
    }
    return {kind:'기획 시안',note,html:pageHead+'<style>'+css+mobileCSS+'</style></head><body class="'+(nav?layout:'')+'"><header><i aria-hidden="true"></i><b>'+text(spec.name)+'</b></header><div class="frame-body">'+nav+'<main data-view="'+type+'"><h1>'+titleLabel+'</h1>'+paragraph+views[type]+'</main></div></body></html>'};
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

  // Devices.css frames have fixed pixel sizes. The app keeps the phone's real viewport and the whole device is scaled to fit.
  const deviceModels={ios:['device-iphone-14-pro',428,868,390,782,'iPhone 14 Pro'],android:['device-google-pixel-6-pro',404,862,376,780,'Pixel 6 Pro']};
  function deviceModel(target){
    const [name,width,height,screenWidth,screenHeight,label]=deviceModels[target==='android'?'android':'ios'];
    return {name,width,height,screenWidth,screenHeight,label};
  }
  function deviceShell(target,fit=true){
    let model=deviceModel(target);
    const shell=document.createElement('div');
    shell.className='board-runtime-device';
    shell.innerHTML='<div class="device '+model.name+'"><div class="device-frame"><div class="device-screen board-runtime-screen"></div></div>'+
      ['stripe','header','sensors','btns','power','home'].map(part=>'<div class="device-'+part+'" aria-hidden="true"></div>').join('')+'</div>';
    const device=shell.firstElementChild,screen=shell.querySelector('.device-screen');
    let apply;
    if(fit){
      apply=()=>{
        if(!shell.isConnected){if(shell.dataset.mounted){removeEventListener('resize',apply);observer.disconnect();}return;}
        shell.dataset.mounted='1';
        if(!shell.clientWidth)return;
        const room=shell.closest('dialog:modal')?innerHeight*.94-120:Math.max(320,innerHeight*.74);
        const factor=Math.min(1,shell.clientWidth/model.width,room/model.height);
        // A transform keeps pointer coordinates exact. The shell reserves the scaled size.
        Object.assign(device.style,{transformOrigin:'top left',transform:'scale('+factor.toFixed(3)+')',marginLeft:Math.max(0,(shell.clientWidth-model.width*factor)/2)+'px'});
        shell.style.height=Math.ceil(model.height*factor)+'px';
      };
      const observer=new ResizeObserver(apply);
      observer.observe(shell);addEventListener('resize',apply);
    }
    function setDevice(target){
      const next=deviceModel(target);
      device.classList.replace(model.name,next.name);
      model=next;
      apply?.();
    }
    return {shell,screen,get model(){return model;},setDevice};
  }

  function createFullPreview(host, titleId, render=(preview,frame)=>showFrame(preview,frame.html,frame.fontId),device=false) {
    const dialog=document.createElement('dialog');
    dialog.className='board-full mo-preview-dialog';
    dialog.setAttribute('aria-labelledby',titleId);
    dialog.innerHTML='<div class="board-full-bar"><div><strong></strong><small></small></div><button type="button" class="quiet" data-close>닫기</button></div><div class="board-full-view"><div><iframe referrerpolicy="no-referrer" sandbox></iframe></div></div>';
    const title=dialog.querySelector('strong'), preview=dialog.querySelector('iframe'), wrap=preview.parentElement, view=wrap.parentElement;
    if(device){
      dialog.classList.add('board-device-dialog');
      const {shell,screen}=deviceShell(device);
      wrap.replaceWith(shell);screen.append(preview);
    }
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
      render(preview,frame);
      if(!dialog.open)dialog.showModal();
      if(device)return;
      resize?.disconnect();
      function sizeFull(){
        const rect=view.getBoundingClientRect();
        if(!rect.width)return;
        const factor=Math.min(1,rect.width/width);
        Object.assign(preview.style,{width:width+'px',height:Math.max(height,Math.floor(rect.height/factor))+'px',transform:'scale('+factor+')'});
        Object.assign(wrap.style,{width:width*factor+'px',height:Math.max(height*factor,rect.height)+'px'});
      }
      sizeFull();
      resize=new ResizeObserver(()=>{
        if(dialog.isConnected)sizeFull();else resize.disconnect();
      });
      resize.observe(view);
    };
    open.isOpen=()=>dialog.open;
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
    else iframe.srcdoc=window.OfficeEngine?.inFrame?.(source)??source;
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
  function mountWireFlow(canvas,frames,steps,state,phone,openFrame){
    if(!Array.isArray(steps)||steps.length<2)return;
    const route=steps.map(step=>({index:frames.findIndex(frame=>frame.title===step?.screen),action:step?.action}));
    if(route.some(step=>step.index<0||typeof step.action!=='string'||!step.action.trim()))return;
    const signature=JSON.stringify(route.map(({index,action})=>[frames[index].title,action]));
    if(state.routeSignature!==signature){state.routeSignature=signature;state.routeStep=0;state.flowOverview=false;}
    const bar=document.createElement('div');
    bar.className='wire-view-bar';
    bar.innerHTML='<div role="group" aria-label="'+ui('와이어프레임 보기','Wireframe view')+'"><button type="button" data-wire-view="screens">'+ui('화면별 보기','Screens')+'</button><button type="button" data-wire-view="flow">'+ui('사용 흐름','User flow')+'</button></div><span>'+ui('화면 '+frames.length+'개',frames.length+' screens')+'</span>';
    const panel=document.createElement('section');
    panel.className='wire-flow-map';
    panel.setAttribute('aria-label',ui('기획한 사용 흐름','Planned user flow'));
    const list=document.createElement('ol');panel.append(list);
    const width=phone?390:960,height=phone?844:610;
    const thumbs=[];
    route.forEach(({index,action},i)=>{
      const frame=frames[index],card=document.createElement('li');
      card.innerHTML='<span class="wire-step-number" aria-hidden="true">'+String(i+1).padStart(2,'0')+'</span><div class="wire-route-card"><div class="wire-tiny-device '+(phone?'wire-phone':'wire-web')+'" inert aria-hidden="true"><div></div></div><div class="wire-route-label"><strong>'+escape(frame.title)+'</strong><p>'+escape(action)+'</p></div><span class="wire-open-mark" aria-hidden="true">↗</span><button type="button" data-wire-step="'+i+'" aria-label="'+escape(ui((i+1)+'단계 '+frame.title+' 화면 보기','View step '+(i+1)+', '+frame.title))+'"></button></div>';
      list.append(card);thumbs.push({surface:card.querySelector('.wire-tiny-device>div'),frame});
    });
    const previewSize=new ResizeObserver(entries=>{
      for(const {target,contentRect} of entries){
        if(contentRect.width&&target.firstElementChild)target.firstElementChild.style.transform='scale('+contentRect.width/width+')';
      }
    });
    function fillThumbnails(){
      for(const {surface,frame} of thumbs){
        if(surface.firstElementChild)continue;
        const iframe=document.createElement('iframe');iframe.setAttribute('sandbox','');iframe.tabIndex=-1;iframe.title=frame.title;
        iframe.referrerPolicy='no-referrer';iframe.width=width;iframe.height=height;
        showFrame(iframe,frame.html);surface.append(iframe);previewSize.observe(surface);
      }
    }
    const walk=document.createElement('div');walk.className='wire-walk';
    walk.innerHTML='<span class="wire-counter"></span><p aria-live="polite"></p><div><button type="button" data-wire-prev>'+ui('이전','Previous')+'</button><button type="button" data-wire-next>'+ui('다음','Next')+' <span aria-hidden="true">→</span></button></div>';
    canvas.prepend(bar);canvas.append(panel);
    if(canvas.closest('.board-embedded'))canvas.querySelector('.board-inspector').before(walk);
    else canvas.querySelector('.board-layout').after(walk);
    function showOverview(overview){
      state.flowOverview=overview;
      canvas.classList.toggle('wire-overview',overview);panel.hidden=!overview;
      for(const key of ['flow','screens'])bar.querySelector('[data-wire-view="'+key+'"]').setAttribute('aria-pressed',String((key==='flow')===overview));
      if(overview)fillThumbnails();
    }
    function update(index,step){
      if(typeof step==='number')state.routeStep=step;
      else if(route[state.routeStep]?.index!==index)state.routeStep=route.findIndex(entry=>entry.index===index);
      const current=route[state.routeStep];
      walk.hidden=!current;
      if(current){
        walk.querySelector('.wire-counter').textContent=ui('흐름 ','Step ')+(state.routeStep+1)+' / '+route.length;
        walk.querySelector('p').textContent=current.action;
        for(const [key,offset,label] of [['prev',-1,ui('이전','Previous')],['next',1,ui('다음','Next')]]){
          const button=walk.querySelector('[data-wire-'+key+']'),destination=route[state.routeStep+offset];
          button.disabled=!destination;
          button.setAttribute('aria-label',destination?label+' · '+frames[destination.index].title:label);
        }
      }
      for(const b of list.querySelectorAll('[data-wire-step]')){
        if(Number(b.dataset.wireStep)===state.routeStep)b.setAttribute('aria-current','step');
        else b.removeAttribute('aria-current');
      }
    }
    function go(step,focus){
      if(!route[step])return;
      showOverview(false);openFrame(route[step].index,step);
      if(focus){
        canvas.querySelector('[data-frame="'+route[step].index+'"]')?.focus({preventScroll:true});
        canvas.querySelector('.board-viewport').scrollIntoView({block:'nearest'});
      }
    }
    bar.onclick=e=>{const target=e.target.closest('[data-wire-view]');if(target)showOverview(target.dataset.wireView==='flow');};
    list.onclick=e=>{const b=e.target.closest('[data-wire-step]');if(b)go(Number(b.dataset.wireStep),true);};
    walk.onclick=e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      const step=state.routeStep+(b.hasAttribute('data-wire-next')?1:-1);
      go(step,false);
      if(b.disabled)walk.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    };
    showOverview(Boolean(state.flowOverview));
    return {update,go,showOverview,dispose:()=>previewSize.disconnect()};
  }

  // Only our own script-free wire templates reach this controller.
  function wirePlayer(spec,steps,state,advance){
    const originals=new WeakMap(),choices=new Map(),saved=new Map();
    const collections=spec.sampleData?.collections||[];
    const lookup=new Map(collections.flatMap(group=>(group.records||[]).map(record=>[record.name,record])));
    function currentRecords(main,step,prior){
      const group=collections.find(entry=>entry.screen===step.screen);
      const records=group?.records||[];
      if(saved.has(step.screen))return [...saved.get(step.screen).values()];
      if(prior?.kind==='item'&&prior.record?.children?.length&&main.dataset.view!=='detail')
        return prior.record.children.map(name=>lookup.get(name)||{name});
      return records;
    }
    function paint(preview,index,focus=false){
      const doc=preview.contentDocument,stepIndex=state.routeStep;
      if(!doc||doc.URL!=='about:srcdoc'||!steps[stepIndex]||index!==state.index)return;
      const original=originals.get(doc)||doc.body.cloneNode(true);
      originals.set(doc,original);
      const body=original.cloneNode(true);doc.body.replaceWith(body);
      const main=body.querySelector('main[data-view]');if(!main)return;
      const step=steps[stepIndex],next=steps[stepIndex+1],prior=choices.get(stepIndex-1);
      const summary=main.querySelector(':scope > p');
      if(summary)summary.textContent=step.action;
      const records=currentRecords(main,step,prior);
      const rowGroup=main.querySelector('.wf-rows');
      if(records.length&&rowGroup){
        const template=rowGroup.querySelector('.wf-item');
        if(template){
          rowGroup.querySelectorAll('.wf-item').forEach(row=>row.remove());
          for(const record of records){
            const row=template.cloneNode(true),copy=row.querySelector('div');
            const name=doc.createElement('strong');name.textContent=record.name;
            copy.replaceChildren(name);
            if(record.detail){const detail=doc.createElement('small');detail.textContent=record.detail;copy.append(detail);}
            rowGroup.append(row);
          }
        }
      }
      if(prior?.record&&main.dataset.view==='detail'){
        const detail=main.querySelector('.wf-detail'),name=detail?.querySelector('h2'),description=detail?.querySelector('.wf-description');
        if(name)name.textContent=prior.record.name;
        if(description&&prior.record.detail)description.textContent=prior.record.detail;
        if(detail&&Array.isArray(prior.record.children)){
          detail.querySelectorAll(':scope > .wf-item').forEach(el=>el.remove());
          const action=detail.querySelector('.action');
          for(const child of prior.record.children){
            const row=doc.createElement('div'),copy=doc.createElement('div'),name=doc.createElement('strong'),arrow=doc.createElement('b');
            row.className='wf-item';name.textContent=child;arrow.textContent='›';arrow.setAttribute('aria-hidden','true');
            copy.append(name);row.append(copy,arrow);detail.insertBefore(row,action);
          }
        }
      }else if(prior?.record?.name&&(!rowGroup||prior.kind==='item')){
        const context=doc.createElement('small');context.className='wf-context';context.textContent=prior.record.name;
        main.querySelector('h1')?.before(context);
      }
      if(prior?.value){
        const echo=doc.createElement('p');echo.className='wf-context';echo.dataset.wireInputResult='';
        echo.textContent=prior.label+' · '+prior.value;main.querySelector('h1')?.after(echo);
      }
      // The last (or unspecified) destination stays a read-only wireframe.
      if(!next||step.trigger?.kind==='none'){
        if(focus){const title=main.querySelector('h1');title.tabIndex=-1;title.focus({preventScroll:true});}
        return;
      }
      const rows=[...main.querySelectorAll('.wf-rows .wf-item,.wf-detail > .wf-item')];
      const childRows=main.dataset.view==='detail'&&rows.length>0;
      const rowRecords=childRows?rows.map(row=>{
        const name=row.querySelector('strong')?.textContent;return lookup.get(name)||{name};
      }):records;
      const action=step.action,modelLabel=step.trigger?.label?.trim(),originalCTA=main.querySelector('.action');
      const saveAction=/담기|담[는고습아]|저장|에 추가|즐겨찾기|bookmark|\bsave\b|\badd\b.*\b(?:to|cart|shelf)/i;
      const picking=/선택|고[르른릅]|골[라랐]|누[르른릅]|열어|열고|상세|둘러|탐색|찾[고는아]|검색|\b(?:choose|select|pick|open|browse|find|view)\b/i;
      const hasField=main.querySelector('.field-label,.wf-search');
      const inputAction=hasField&&/입력|기입|작성|타이핑|\b(?:type|enter|write|fill)\b/i.test(action);
      const kind=step.trigger?.kind||(inputAction?'field':rows.length&&!saveAction.test(action)&&picking.test(action)?'item':'button');
      const label=modelLabel||wireAction([action])||originalCTA?.textContent?.trim()||action.replace(/[.!。]$/,'');
      const saves=kind==='button'&&saveAction.test(label+' '+action);
      // A related collection is usually declared on the list that led to this detail screen.
      const saveChildren=childRows&&collections.some(group=>group.saved==='children'&&
        (group.records.includes(prior?.record)||group.screen===step.screen));
      const itemsForSave=saves&&rows.length&&rowRecords.length&&(!childRows||saveChildren);
      let field;
      const navigate=(record)=>{
        if(state.index!==index||state.routeStep!==stepIndex||!preview.isConnected||preview.contentDocument!==doc)return;
        for(const key of choices.keys())if(key>=stepIndex)choices.delete(key);
        const value=field&&field.type!=='password'?field.value.trim():'';
        choices.set(stepIndex,{kind,record,value,label:field?.getAttribute('aria-label')});
        if(saves&&record){
          if(!saved.has(next.screen))saved.set(next.screen,new Map());
          saved.get(next.screen).set(record.name,record);
        }
        advance(stepIndex+1);
      };
      function control(text,record,cls){
        const b=doc.createElement('button');
        b.type='button';b.className=cls;b.dataset.wireHotspot=kind;
        b.textContent=text;b.addEventListener('click',()=>navigate(record));
        return b;
      }
      if(kind==='item'&&rows.length){
        originalCTA?.remove();
        for(const [i,row] of rows.entries()){
          const name=row.querySelector('strong')?.textContent||'';
          if(!name)continue;
          const button=control('',rowRecords[i]||{name},'wf-item wf-pick');
          button.setAttribute('aria-label',name);button.replaceChildren(...row.childNodes);row.replaceWith(button);
        }
      }else if(itemsForSave){
        originalCTA?.remove();
        rows.forEach((row,i)=>{
          const record=rowRecords[i];if(!record)return;
          row.setAttribute('role','group');row.setAttribute('aria-label',record.name);
          row.lastElementChild?.remove();
          row.append(control(label,record,'action wf-row-action'));
        });
      }else if(kind==='field'){
        const holder=[...main.querySelectorAll('.field-label,.wf-search')].find(el=>modelLabel&&normalized(el.textContent)===normalized(modelLabel))||hasField||doc.createElement('label');
        if(!holder.isConnected)main.append(holder);
        field=doc.createElement('input');field.type=/비밀번호|암호|password|passcode/i.test(modelLabel||action)?'password':'text';field.className='field';
        field.maxLength=200;field.value=choices.get(stepIndex)?.value||'';
        field.autocomplete='off';field.setAttribute('aria-label',modelLabel||holder.textContent.trim()||ui('입력란','Input'));
        holder.replaceChildren(doc.createTextNode(field.getAttribute('aria-label')),field);
        const proceed=control(ui('확인','Continue'),undefined,'action');
        if(originalCTA)originalCTA.replaceWith(proceed);else holder.after(proceed);
        field.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();proceed.click();}});
      }
      if(!main.querySelector('[data-wire-hotspot]')){
        const b=control(label,prior?.record||(saves?records[0]:undefined),'action');
        if(originalCTA?.isConnected)originalCTA.replaceWith(b);else main.append(b);
      }
      if(kind==='button'&&!saves&&/이동|열기|엽니다|열어|go to|open|navigate/i.test(label+' '+action)){
        const nav=[...body.querySelectorAll('nav span')].find(item=>item.textContent.trim()===next.screen);
        if(nav){
          const b=control('',undefined,'wf-nav-action');b.setAttribute('aria-label',next.screen);
          b.replaceChildren(...nav.childNodes);nav.replaceWith(b);
        }
      }
      if(focus)(main.querySelector('input,[data-wire-hotspot]'))?.focus({preventScroll:true});
    }
    return paint;
  }

  function mountCanvas(host, project, spec, design, {embedded=false,wireframe=false,candidate=false,saveFigmaUrl,saveFigmaReference,insideBoard=false}={}) {
    const frames = framesFor(project,spec,design,wireframe,candidate);
    const steps=spec.userFlow;
    const liveWire=wireframe&&!candidate&&Array.isArray(steps)&&steps.length>=2&&
      steps.every(step=>step&&typeof step.action==='string'&&step.action.trim()&&frames.some(frame=>frame.title===step.screen&&frame.kind==='흑백 설계안'));
    const grid=wireframe&&window.OfficeDesignLibrary?.layoutGrid;
    const phone=(wireframe||candidate)&&['ios','android'].includes(project.target),single=embedded||wireframe||candidate;
    const boardKey=(embedded?'embedded:':'standalone:')+project.id;
    const stateKey=boardKey+(wireframe?':wire':candidate?':candidate':'');
    const startIndex=wireframe?frames.findIndex(frame=>frame.title===spec.userFlow?.[0]?.screen):0;
    const initialIndex=!wireframe&&!candidate?session.get(boardKey+':wire')?.index:undefined;
    const state = session.get(stateKey) || {size:project.target==='web'?'desktop':'mobile',zoom:1,index:initialIndex??Math.max(0,startIndex),left:0,top:0};
    session.set(stateKey,state);
    let wireFlow,openFull,focusNext=false;
    const paint=liveWire&&wirePlayer(spec,steps,state,step=>{
      focusNext=true;
      wireFlow.go(step,false);
      focusNext=false;
    });
    function connectCandidate(preview,frame,index){
      const doc=preview.contentDocument;
      if(!candidate||frame.kind!=='디자인 후보'||!doc||doc.URL!=='about:srcdoc')return;
      for(const target of doc.querySelectorAll('.candidate-item,nav span')){
        if(target.querySelector('[data-candidate-screen]'))continue;
        const title=(target.querySelector('h2')||target).textContent.trim();
        const destination=frames.findIndex(f=>f.title===title);
        if(destination<0||destination===index)continue;
        const button=doc.createElement('button');button.type='button';button.dataset.candidateScreen=destination;
        button.setAttribute('aria-label',title);
        button.onclick=()=>{
          if(state.index!==index||preview.contentDocument!==doc||!preview.isConnected)return;
          select(destination,true);
          const visible=openFull?.isOpen()?host.querySelector('dialog[open] iframe'):slots[destination].preview;
          const heading=visible?.contentDocument?.querySelector('h1');
          if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
        };
        target.append(button);
      }
    }
    function showWire(preview,frame,index){
      const candidateFrame=candidate&&frame.kind==='디자인 후보';
      if(!candidateFrame&&(!paint||!steps.some(step=>step.screen===frame.title))){
        preview.onload=null;preview.setAttribute('sandbox','');preview.tabIndex=-1;
      }else{
        // The parent supplies the listeners. The wire document cannot run scripts,
        // submit forms, navigate the studio or open another browsing context.
        preview.setAttribute('sandbox','allow-same-origin');
        preview.onload=()=>{
          const dialog=preview.closest('dialog');
          if(dialog?.open){
            preview.contentDocument?.addEventListener('keydown',e=>{
              if(e.key==='Escape'){e.preventDefault();dialog.close();}
            });
          }
          if(candidateFrame)connectCandidate(preview,frame,index);
          else paint(preview,index,dialog?.open===true);
        };
      }
      showFrame(preview,frame.html,frame.fontId);
    }
    function previewSource(frame){
      if(!grid||!state.guides)return frame.html;
      const guideCSS='<style>.wire-guides{pointer-events:none;position:fixed;inset:0;z-index:20}.wire-guides>i{grid-column:auto;background:#41414114;border-inline:1px solid #41414142}'+
        '@media(width < '+grid.desktopMinWidth+'px){.wire-guides>i:nth-child(n+'+(grid.mobile.columns+1)+'){display:none}}</style>';
      const guide='<div class="mo-screen-grid wire-guides" aria-hidden="true">'+'<i></i>'.repeat(grid.desktop.columns)+'</div>';
      return frame.html.replace('</head>',guideCSS+'</head>').replace('</body>',guide+'</body>');
    }
    host.classList.toggle('board-embedded',single);
    host.classList.toggle('board-wireframe',wireframe);
    host.classList.toggle('board-phone-wire',phone);
    host.classList.toggle('board-candidate',candidate);
    state.index = Math.min(state.index,Math.max(0,frames.length - 1));
    const options = frames.map((frame, i) => '<button type="button" data-layer="' + i + '" data-screen-title="'+escape(frame.title)+'"><span aria-hidden="true">▦</span>' + escape(frame.title) + '</button>').join('');
    const heading=insideBoard?'':embedded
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
      showWire(preview,{...frame,html:previewSource(frame)},index);
      const surface=element.querySelector('.board-surface');
      if(phone){
        // The board scales its whole sheet, so this frame keeps its natural size.
        const {shell,screen}=deviceShell(project.target,false);
        surface.before(shell);surface.classList.add('device-screen','board-runtime-screen');screen.replaceWith(surface);
      }
      surface.append(preview);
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
      if(single && !state.sizeChosen && project.target==='web' && available)state.size=available<490?'mobile':'desktop';
      if(phone)state.size='mobile';
      const mobile = state.size === 'mobile';
      const model=phone&&deviceModel(project.target);
      width = phone?model.screenWidth:mobile?390:single&&wireframe?Math.min(960,Math.max(640,available-32)):1280;
      height = phone?model.screenHeight:mobile?844:single&&wireframe?610:800;
      const preferredCols = mobile ? (available >= 640 ? 3 : available >= 300 ? 2 : 1) : (available >= 560 ? 2 : 1);
      const defaultCols = Math.min(preferredCols,frames.length || 1);
      thumb = phone?width:single?Math.max(90,Math.min(width,available-32)):Math.min(mobile ? 180 : 352, Math.max(90, Math.floor((available - 16)/defaultCols) - 32));
      cols = single?1:columnOverride || defaultCols;
      gapX = thumb + 32; gapY = Math.ceil(height * thumb / width) + 72;
      sheetW = phone?model.width+32:single?thumb+32:16+cols*gapX; sheetH = phone?model.height+72:single?gapY+8:16 + Math.ceil(frames.length / cols) * gapY;
      slots.forEach(({element, preview}, i) => {
        element.style.left = (single?16:24+i%cols*gapX)+'px'; element.style.top = (single?12:20+Math.floor(i/cols)*gapY)+'px';
        element.style.width = (phone?model.width:thumb) + 'px';
        if(!phone)element.querySelector('.board-surface').style.height = (height * thumb / width) + 'px';
        Object.assign(preview.style,{width:width+'px',height:height+'px', transform:'scale(' + thumb / width + ')'});
      });
      sheet.style.width = sheetW + 'px'; sheet.style.height = sheetH + 'px';
      for (const b of host.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed',String(b.dataset.size === state.size));
      // A full-size phone rarely fits the board. Start with the whole device visible until the user zooms.
      if(phone&&!state.zoomChosen&&available)state.zoom=Math.min(1,(available-2)/sheetW,Math.max(.62,(viewport.clientHeight-2)/sheetH));
      zoom(state.zoom);
    }
    function select(index, center, routeStep) {
      const frame = frames[index]; if (!frame) return;
      state.index = index;
      wireFlow?.update(index,routeStep);
      if(single)slots.forEach(({element},i)=>{element.hidden=i!==index;});
      for (const b of host.querySelectorAll('[data-layer],[data-frame]')) b.setAttribute('aria-pressed', String(Number(b.dataset.frame ?? b.dataset.layer) === index));
      if(paint){
        slots.forEach(({element,preview},i)=>{
          const live=i===index&&steps[state.routeStep]?.screen===frame.title;
          element.classList.toggle('wire-live',live);preview.tabIndex=live?0:-1;
        });
        if(state.routeStep>=0)paint(slots[index].preview,index,focusNext&&!openFull?.isOpen());
        if(openFull?.isOpen())showSelectedFull();
      }
      if(candidate){
        slots.forEach(({element,preview},i)=>{element.classList.toggle('wire-live',i===index);preview.tabIndex=i===index?0:-1;});
        if(openFull?.isOpen())showSelectedFull();
      }
      if(single){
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
      if(single){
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
    if(wireframe)wireFlow=mountWireFlow(host.querySelector('.design-board'),frames,spec.userFlow,state,project.target!=='web',(index,step)=>{
      select(index,true,step);
      host.dispatchEvent(new Event('mo-wire-selection',{bubbles:true}));
    });
    openFull=createFullPreview(host,'board-full-title',(preview,frame)=>{
      showWire(preview,frame,state.index);
      if(paint&&steps[state.routeStep]?.screen===frame.title)preview.tabIndex=0;
    },phone&&project.target);
    function showSelectedFull(){
      const frame=frames[state.index];
      openFull({...frame,html:previewSource(frame)},width,height);
    }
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
        showSelectedFull();
      }
      if(grid&&b.hasAttribute('data-guides')){
        state.guides=!state.guides;b.setAttribute('aria-pressed',String(state.guides));
        slots.forEach(({preview},i)=>showWire(preview,{...frames[i],html:previewSource(frames[i])},i));
      }
      if (b.dataset.size) {state.sizeChosen=true;state.size = b.dataset.size; layout(); select(state.index,true);}
      if (b.dataset.layer !== undefined){wireFlow?.showOverview(false);select(Number(b.dataset.layer),true);}
      if (b.dataset.frame !== undefined) select(Number(b.dataset.frame),false);
      if (b.dataset.zoom === 'fit') fit();
      if (['in','out'].includes(b.dataset.zoom)) {
        state.zoomChosen=true;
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
    let lastWidth=viewport.clientWidth,lastHeight=viewport.clientHeight;
    const resize = new ResizeObserver(() => {
      if (!host.isConnected) {resize.disconnect(); return;}
      if (viewport.clientWidth && (viewport.clientWidth!==lastWidth||phone&&viewport.clientHeight!==lastHeight)) {
        lastWidth=viewport.clientWidth;lastHeight=viewport.clientHeight;layout();
      }
    });
    resize.observe(viewport);
    return ()=>{wireFlow?.dispose();releaseFigma?.();resize.disconnect();openFull.dispose();host.onclick=null;viewport.onscroll=null;viewport.onpointerdown=viewport.onpointermove=viewport.onlostpointercapture=null;};
  }

  function mount(host,project,spec,design,options={}){
    const {runApp,embedded=false,wireframe=false,candidate=false,saveFigmaUrl,saveFigmaReference}=options;
    if(wireframe||typeof runApp!=='function'&&(!candidate||!spec.userFlow?.length))return mountCanvas(host,project,spec,design,options);
    const modes=[];
    if(runApp)modes.push(['app',ui('앱 실행','Run app')]);
    modes.push(['screens',candidate?ui('디자인 후보','Design candidate'):ui('화면 목록','Screen gallery')]);
    if(spec.screens?.length)modes.push(['wire',ui('와이어프레임','Wireframe')]);
    host.classList.toggle('board-embedded',embedded);
    host.classList.remove('board-wireframe','board-phone-wire');
    host.innerHTML=(embedded?'':'<div class="board-heading"><a href="#project/'+encodeURIComponent(project.id)+'">‹ '+ui('프로젝트 작업실','Project workspace')+'</a><h1>'+ui('디자인 보드','Design board')+'</h1><p>'+escape(spec.name)+'</p></div>')+
      '<div class="design-board board-modes"><div class="board-mode-bar" role="group" aria-label="'+ui('미리보기 방식','Preview mode')+'"></div></div>';
    const board=host.querySelector('.board-modes'),bar=board.querySelector('.board-mode-bar'),panels=new Map(),releases=[];
    for(const [key,label] of modes){
      const button=document.createElement('button');button.type='button';button.dataset.boardMode=key;button.textContent=label;
      const panel=document.createElement('section');panel.className='board-mode-panel';panel.dataset.boardPanel=key;panel.hidden=true;
      bar.append(button);board.append(panel);panels.set(key,{button,panel});button.onclick=()=>show(key);
    }
    function show(key){
      for(const [mode,{button,panel}] of panels){button.setAttribute('aria-pressed',String(key===mode));panel.hidden=key!==mode;}
      const {panel}=panels.get(key);
      if(panel.childElementCount)return;
      if(key==='app'){
        const phone=['ios','android'].includes(project.target);
        panel.innerHTML='<dialog open class="board-runtime-player" aria-label="'+ui('앱 실행','Run app')+'"><div class="board-run-tools"><span></span><button type="button" data-expand-app></button></div><div class="board-run-canvas"></div></dialog>';
        const player=panel.querySelector('dialog'),expand=player.querySelector('[data-expand-app]'),stage=player.querySelector('.board-run-canvas');
        const caption=player.querySelector('.board-run-tools span');
        if(phone){
          const preview=deviceShell(project.target);
          stage.append(preview.shell);
          if(project.mobileReviewVersion===1){
            const label=document.createElement('label'),select=document.createElement('select');
            label.className='board-device-picker';
            label.textContent=ui('미리보기 기기','Preview device');
            for(const target of Object.keys(deviceModels)) select.add(new Option(deviceModel(target).label,target));
            select.value=project.target;
            select.onchange=()=>preview.setDevice(select.value);
            label.append(select);
            caption.replaceWith(label);
          }else{
            caption.textContent=(project.target==='ios'?'iOS':'Android')+' · '+ui('앱 미리보기','App preview');
          }
        }else{
          stage.innerHTML='<div class="board-runtime-web"><div class="board-runtime-screen"></div></div>';
          caption.textContent=ui('웹 미리보기','Web preview');
        }
        const expandText=()=>{const large=player.matches(':modal');expand.setAttribute('aria-expanded',String(large));expand.textContent=large?ui('닫기','Close'):ui('크게 보기','Expand');};
        const collapse=()=>{player.close();player.setAttribute('open','');expandText();expand.focus({preventScroll:true});};
        expand.onclick=()=>{if(player.matches(':modal'))collapse();else{player.removeAttribute('open');player.showModal();expandText();}};
        player.oncancel=event=>{event.preventDefault();collapse();};expandText();
        runApp(player.querySelector('.board-runtime-screen'));
      }else{
        releases.push(mountCanvas(panel,project,spec,design,{embedded,wireframe:key==='wire',candidate:key==='screens'&&candidate,insideBoard:true}));
      }
    }
    show(candidate?'screens':runApp?'app':'wire');
    const releaseFigma=saveFigmaUrl&&window.OfficeFigmaBoard.mount(board,project,saveFigmaUrl,saveFigmaReference);
    return ()=>{releaseFigma?.();for(const release of releases)release();host.replaceChildren();};
  }

  window.OfficeBoard = Object.freeze({mount,coverFor,mountCovers,mountCandidates,deviceShell,deviceModel});
})();
