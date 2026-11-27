(() => {
  'use strict';

  // Prefer a screen's own purpose over the domain of the whole project.
  // A bookshop can contain a place card, a book cover and a registration form.
  const patterns=[
    ['form-section','입력 그룹',/회원\s*가입|로그인|설정|결제|입력|작성|등록|수정|신청서|체크아웃|설문|업로드|\b(?:form|sign[ -]?(?:in|up)|settings|checkout|editor|upload|registration)\b/i],
    ['metric-card','지표 카드',/통계|분석|대시보드|매출|지표|예산|리포트|현황|\b(?:analytics|dashboard|metrics?|statistics|budget|revenue|report)\b/i],
    ['event-card','일정 카드',/일정|달력|캘린더|시간표|공연|상영|예약|행사|마감일|\b(?:events?|calendar|schedule|bookings?|appointments?|agenda)\b/i],
    ['task-row','작업 행',/할\s*일|할일|체크리스트|태스크|칸반|이슈|과제|작업\s*(?:목록|보드)|\b(?:tasks?|todos?|checklist|kanban|issues?|assignments?)\b/i],
    ['message-row','대화 행',/채팅|메시지|쪽지|대화|알림|답장|메일함|\b(?:chats?|messages?|inbox|conversation|notifications?)\b/i],
    ['media-card','콘텐츠 카드',/도서|신간|책장|서재|독서|책\s*(?:목록|표지|상세)|음반|앨범|플레이리스트|팟캐스트|영화|동영상|미디어|\b(?:books?|bookshelf|releases?|albums?|movies?|videos?|podcasts?|playlist|library)\b/i],
    ['place-card','장소 카드',/서점|책방|가게|매장|음식점|맛집|식당|카페|약국|병원|시설|장소|숙소|여행지|관광지|\b(?:bookshops?|stores?|cafes?|restaurants?|places?|venues?|locations?|clinics?|hotels?)\b/i],
    ['detail-card','상세 카드',/상세|소개|프로필|설명|\b(?:details?|profile|overview|about)\b/i],
    ['record-row','목록 행',/목록|리스트|검색|피드|탐색|보관함|기록|\b(?:list|search|feed|records?|browse|results?)\b/i]
  ];
  const labels=new Map(patterns.map(([kind,label])=>[kind,label]));
  function match(text,excludeGeneric=false){
    return patterns.find(([kind,,pattern])=>(!excludeGeneric||!['detail-card','record-row'].includes(kind))&&pattern.test(text))?.[0];
  }
  function plan(input={}){
    const spec=input.spec||input.generatedSpec||{};
    const screens=Array.isArray(spec.screens)&&spec.screens.length?spec.screens:[spec.name||input.name||''];
    const flow=Array.isArray(spec.userFlow)?spec.userFlow:[];
    return screens.slice(0,20).map((raw,index)=>{
      const screen=typeof raw==='string'?raw.slice(0,160):'';
      const actions=flow.filter(step=>step?.screen===raw).map(step=>step.action).join(' ');
      const local=match(screen);
      const kind=local&&local!=='record-row'?local:
        match(actions,true)||match(String(input.brief||spec.name||''),true)||local||'record-row';
      return {index,screen,kind,label:labels.get(kind)};
    });
  }

  // Bundled in the generated document, including its downloadable offline copy.
  // Keep this function independent of the studio, storage and network.
  function mountScreenComponents(plans,previewRoot){
    const document=previewRoot?.ownerDocument||globalThis.document;
    const byIndex=new Map(plans.map(p=>[String(p.index),p.kind]));
    const artwork={
      // Storefront shape from the bundled bookshop's storefront.svg.
      store:['0 0 112 112','M18 47L25 31H87L94 47M25 59V85H87V59M64 63H77V85M21 86H91M36 31V24H76V31M40 47L44 32M57 47V32M72 47L69 32M20 48H92V55C89 61 82 61 78 55C74 61 66 61 62 55C58 61 52 61 48 55C44 61 37 61 33 55C30 60 23 60 20 55V48ZM34 63H53V77H34V63Z'],
      place:['0 0 32 32','M25 13c0 7-9 15-9 15S7 20 7 13a9 9 0 1 1 18 0Zm-6 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'],
      event:['0 0 32 32','M5 8h22v20H5zM5 14h22M10 4v8M22 4v8M10 19h4m4 0h4m-12 5h4'],
      task:['0 0 32 32','M13 8h14M13 16h14M13 24h9M4 7l2 2 3-4M4 16l2 2 3-4M4 24h4'],
      metric:['0 0 32 32','M5 7v19h23M10 21v-5m7 5V8m7 13V12'],
      message:['0 0 32 32','M6 6h20v15H15l-7 5v-5H6zM10 11h12m-12 5h8'],
      record:['0 0 32 32','M7 5h12l6 6v16H7zM19 5v7h6m-14 5h10m-10 5h7'],
      form:['0 0 32 32','M6 7h20v19H6zM10 12h6m-6 5h12m-12 5h8']
    };
    const kinds=new Set(['place-card','media-card','task-row','event-card','metric-card','message-row','form-section','detail-card','record-row']);
    const rootSelector='[data-office-screen]';
    const hostSelector='article,li,section,div,fieldset,form,dl';
    const exempt='nav,menu,[role="menu"],[role="tablist"],[role="status"],[contenteditable]:not([contenteditable="false"]),template,pre,code,svg,canvas,.empty,.empty-state,[data-empty-state],.skeleton,[data-skeleton]';
    const explicit='[data-mo-component]';
    const listSelector='ul>li,ol>li,[role="listitem"]';
    const candidates={
      'form-section':'fieldset,form',
      'metric-card':'article,.mo-card,dl',
      'message-row':listSelector+',article,.mo-card',
      'task-row':listSelector+',article,.mo-card'
    };
    const graphics=new WeakMap();
    const selectorTitle='[data-mo-part="title"],h2,h3,h4,h5,h6,strong';

    function icon(key){
      const [view,d]=artwork[key];
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
      svg.setAttribute('viewBox',view);svg.setAttribute('aria-hidden','true');
      path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
      path.setAttribute('stroke-width',key==='store'?'2.6':'1.7');
      path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
      svg.append(path);return svg;
    }
    const plain=el=>String(el?.textContent||'').trim().replace(/\s+/g,' ').slice(0,120);
    function firstText(host,selector){
      const el=host.querySelector(selector);
      return el&&!el.closest('[data-mo-component-art]')?plain(el):'';
    }
    function artData(host,kind){
      if(kind==='media-card'){
        const title=firstText(host,selectorTitle);
        return title?['cover',title]:['record',''];
      }
      if(kind==='event-card'){
        const el=host.querySelector('[data-mo-part="date"],time');
        const iso=(el?.getAttribute('datetime')||plain(el)).match(/^(?:\d{4}-)?(\d{1,2})[-./](\d{1,2})(?=\D|$)/);
        return iso&&+iso[1]>0&&+iso[1]<=12&&+iso[2]>0&&+iso[2]<=31?['date',iso[1]+'|'+iso[2]]:['event',''];
      }
      if(kind==='place-card'){
        const screen=host.closest(rootSelector);
        const text=firstText(host,selectorTitle)+' '+firstText(screen||host,'h1,h2');
        return [/서점|책방|가게|매장|식당|카페|음식점|약국|bookshop|store|cafe|restaurant|shop/i.test(text)?'store':'place',''];
      }
      if(kind==='metric-card'){
        const value=host.querySelector('[data-mo-part="value"]');
        const amount=value?.getAttribute('value')??plain(value).replace(/,/g,'');
        const range=[value?.dataset.moMin,value?.dataset.moMax,amount];
        if(range.every(n=>typeof n==='string'&&n.trim()&&Number.isFinite(Number(n)))){
          const [min,max,number]=range.map(Number);
          if(min<max&&number>=min&&number<=max)return ['meter',range.join('|')];
        }
      }
      return [{'task-row':'task','metric-card':'metric','message-row':'message','form-section':'form','record-row':'record','detail-card':'record'}[kind],''];
    }
    function art(type,value){
      const visual=document.createElement('span');
      visual.setAttribute('aria-hidden','true');
      visual.dataset.moComponentArt=type;
      if(type==='cover'){
        const title=document.createElement('span');title.className='mo-cover-lettering';title.textContent=value;
        visual.append(title);
      }else if(type==='date'){
        const [month,day]=value.split('|'),caption=document.createElement('small'),number=document.createElement('strong');
        caption.textContent=document.documentElement?.lang?.startsWith('ko')?Number(month)+'월':month.padStart(2,'0');
        number.textContent=day.padStart(2,'0');visual.append(caption,number);
      }else if(type==='meter'){
        const [min,max,amount]=value.split('|').map(Number);
        const meter=document.createElement('meter');meter.min=min;meter.max=max;meter.value=amount;
        visual.append(meter);
      }else visual.append(icon(type));
      return visual;
    }
    function removeVisual(host){
      const old=graphics.get(host);
      old?.node.remove();graphics.delete(host);
    }
    function enhance(host,kind){
      if(!kinds.has(kind)||!host.matches(hostSelector)||host.closest(exempt))return;
      // A visual is supplementary. Leave original control nodes, handlers, form
      // relationships and data bindings in their original parent and order.
      const slot=host.querySelector('[data-mo-slot="visual"]');
      if(!graphics.has(host)){
        const restored=(slot||host).querySelector(':scope > [data-mo-component-art][aria-hidden="true"]');
        restored?.remove();
      }
      const styleOnly=kind==='form-section'||
        kind==='task-row'&&host.querySelector('input[type="checkbox"],[role="checkbox"]')||
        kind==='message-row'&&host.querySelector('img');
      const authoredMedia=host.querySelector('img,picture,video,canvas,figure,.book-cover,svg[role="img"],svg>title,meter:not([data-mo-component-art] meter),progress')||
        Array.from(host.querySelectorAll('svg')).some(svg=>{
          if(svg.closest('[data-mo-component-art],[data-mo-icon],button,a[href]'))return false;
          const width=svg.getAttribute('width'),height=svg.getAttribute('height');
          if(width||height)return parseFloat(width)>=48||parseFloat(height)>=48;
          const view=(svg.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
          return view.length===4&&view[2]>=64&&view[3]>=40;
        });
      // Typographic covers also appear as ordinary HTML/CSS. Preserve a
      // dedicated illustration while leaving empty slots and ordinary wrappers usable.
      const textCover=kind==='media-card'&&Array.from(host.querySelectorAll('.cover,.cover-art,.album-cover,.book-jacket,.poster,[data-cover]')).some(el=>{
        if(el.matches('button,a,input,select,textarea,[data-mo-slot]')||el.querySelector('button,a[href],input,select,textarea'))return false;
        if(el.getAttribute('aria-hidden')==='true'||el.getAttribute('role')==='img')return true;
        return el.childElementCount>0&&Array.from(host.querySelectorAll(selectorTitle)).some(title=>!el.contains(title)&&!title.closest('[data-mo-component-art]'));
      });
      const time=kind==='event-card'&&host.querySelector('time');
      const dateTile=time&&(time.childElementCount>0||time.matches('.date-badge,.date-tag,[data-mo-slot="visual"] time'));
      const [type,value]=artData(host,kind);
      host.dataset.moRendered=kind;
      const modelArt=host.closest('[data-mo-generated-art="1"]')&&!['date','meter'].includes(type);
      if(modelArt||styleOnly||authoredMedia||textCover||dateTile||(kind==='metric-card'&&type!=='meter')||(!slot&&!firstText(host,selectorTitle)&&kind!=='event-card'&&type!=='meter')){
        removeVisual(host);return;
      }
      if(slot?.childElementCount&&!slot.querySelector('[data-mo-component-art]')){removeVisual(host);return;}
      const key=type+'|'+value,old=graphics.get(host);
      const parent=slot||host;
      if(old?.key===key&&old.node.parentElement===parent)return;
      removeVisual(host);
      const node=art(type,value);parent.prepend(node);graphics.set(host,{key,node});
    }
    function hostsIn(scope,query,screenElement){
      // Nested screens are supported by several generated router implementations.
      return Array.from(scope.querySelectorAll(query)).slice(0,200).filter(el=>el.matches(hostSelector)&&
        el.closest(rootSelector)===screenElement&&!el.closest(exempt));
    }
    function decorate(scope,kind,screenElement){
      const authored=hostsIn(scope,explicit,screenElement);
      if(scope.matches?.(explicit)&&scope.matches(hostSelector))authored.unshift(scope);
      const rows='article,'+listSelector+',.mo-card,.card,[data-record]';
      const hosts=authored.length?authored:hostsIn(scope,candidates[kind]||rows,screenElement)
        .filter(el=>!el.querySelector(rows)&&
          (el.matches('form,fieldset,dl')||el.querySelector(selectorTitle+',time,input[type="checkbox"]')));
      for(const host of hosts)enhance(host,kinds.has(host.dataset.moComponent)?host.dataset.moComponent:kind);
    }
    function scan(){
      const root=previewRoot||document;
      const screens=Array.from(root.querySelectorAll(rootSelector));
      if(root.matches?.(rootSelector))screens.unshift(root);
      if(screens.length){
        for(const screen of screens){
          const kind=byIndex.get(screen.getAttribute('data-office-screen'));
          if(kind)decorate(screen,kind,screen);
        }
      }else{
        const main=root.querySelector('main')||previewRoot||document.body;
        if(main)decorate(main,plans[0]?.kind||'record-row',null);
      }
    }
    function start(){
      scan();
      // Keep native validation and the app's submit handler. Also leave a visible
      // field-specific error for forms which have no validation UI of their own.
      const fieldErrors=new WeakMap();
      let errorNumber=0;
      document.addEventListener('invalid',event=>{
        const field=event.target;
        if(!field.closest?.('[data-mo-rendered="form-section"]')||!field.validationMessage||
          field.getAttribute('aria-errormessage')||field.getAttribute('aria-invalid')==='true'||
          field.tagName==='FIELDSET')return;
        let error=fieldErrors.get(field);
        if(!error){
          error=document.createElement('small');error.className='mo-field-error';
          do{error.id='mo-field-error-'+(++errorNumber);}while(document.getElementById(error.id));
          const anchor=field.closest('label')||field;
          anchor.after(error);fieldErrors.set(field,error);
          const ids=(field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
          field.setAttribute('aria-describedby',[...ids,error.id].join(' '));
        }
        error.textContent=field.validationMessage;
      },true);
      function clearFieldError(event){
        const field=event.target,error=fieldErrors.get(field);
        if(!error||!field.validity?.valid)return;
        const ids=(field.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==error.id);
        if(ids.length)field.setAttribute('aria-describedby',ids.join(' '));else field.removeAttribute('aria-describedby');
        error.remove();fieldErrors.delete(field);
      }
      document.addEventListener('input',clearFieldError);document.addEventListener('change',clearFieldError);
      let queued=false;
      const observer=new MutationObserver(changes=>{
        if(queued||changes.every(change=>change.target.parentElement?.closest('[data-mo-component-art]')||
          change.type==='childList'&&[...change.addedNodes,...change.removedNodes].every(n=>n.nodeType===1&&n.hasAttribute('data-mo-component-art'))))return;
        queued=true;
        queueMicrotask(()=>{queued=false;scan();});
      });
      observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,
        attributeFilter:['data-office-screen','data-mo-component','data-mo-part','datetime','data-mo-min','data-mo-max','value']});
    }
    if(previewRoot){scan();return;}
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else if(document.body)start();
  }

  const css=`
[data-mo-rendered]{--mo-component-ink:var(--mo-ink,currentColor);--mo-component-line:color-mix(in srgb,currentColor 23%,transparent);--mo-component-surface:color-mix(in srgb,currentColor 8%,transparent);overflow-wrap:anywhere;min-inline-size:0}
[data-mo-component-art]{box-sizing:border-box;user-select:none;pointer-events:none;display:inline-grid;place-items:center;float:inline-start;flex:0 0 auto;inline-size:2.6rem;block-size:2.6rem;max-inline-size:30%;margin:0 .8rem .45rem 0;border-radius:var(--mo-radius,.45rem);background:var(--mo-component-surface);color:inherit;line-height:1}
[data-mo-component-art] svg{display:block;inline-size:76%;block-size:76%}
[data-mo-slot="visual"]>[data-mo-component-art]{float:none;margin:0;max-inline-size:100%}
[data-mo-component-art="store"],[data-mo-component-art="place"]{inline-size:clamp(3.5rem,18vw,6rem);block-size:auto;aspect-ratio:1}
[data-mo-component-art="store"] svg{inline-size:100%;block-size:100%}
[data-mo-component-art="cover"]{inline-size:clamp(3.75rem,18vw,6rem);block-size:auto;aspect-ratio:3/4;align-items:start;justify-items:start;align-content:space-between;padding:.65rem .38rem .5rem .65rem;background:var(--mo-ink,#242424);color:var(--mo-paper,#fff);border-radius:1px 4px 4px 1px;border-inline-start:3px double currentColor}
[data-mo-component-art="cover"]::after{content:"";width:38%;border-top:1px solid currentColor}
[data-mo-component-art] .mo-cover-lettering{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;max-inline-size:100%;font-weight:700;font-size:clamp(.65rem,2.8vw,.8rem);line-height:1.35;word-break:break-word}
[data-mo-component-art="date"]{inline-size:3.4rem;block-size:3.8rem;align-content:center;gap:.2rem;border:1px solid var(--mo-component-line);font-variant-numeric:tabular-nums}
[data-mo-component-art="date"] small{font-size:.75rem}[data-mo-component-art="date"] strong{font-size:1.45rem;line-height:1}
[data-mo-component-art="meter"]{display:block;float:none;inline-size:100%;max-inline-size:none;block-size:auto;margin:.4rem 0;background:none}
[data-mo-component-art="meter"] meter{display:block;width:100%;height:.7rem;accent-color:var(--mo-accent,currentColor)}
[data-mo-rendered="metric-card"]{padding-inline-start:1rem;border-inline-start:3px solid var(--mo-accent,currentColor)}
[data-mo-rendered="metric-card"] :where([data-mo-part="value"],dd){font-size:clamp(1.3rem,4vw,2rem);font-weight:700;line-height:1.2;font-variant-numeric:tabular-nums}
[data-mo-rendered="form-section"] :where(legend,[data-mo-part="title"]){font-weight:700}
[data-mo-rendered="form-section"] :where(input,select,textarea){max-inline-size:100%;box-sizing:border-box}
[data-mo-rendered="form-section"] .mo-field-error{display:block;margin:.25rem 0 .65rem;border-inline-start:2px solid currentColor;padding-inline-start:.5rem;font-size:.875rem;line-height:1.4}
[data-mo-rendered="task-row"] [data-mo-part="status"]{border:1px solid var(--mo-component-line);border-radius:1rem;padding:.1em .5em}
[data-mo-rendered="detail-card"],[data-mo-rendered="message-row"],[data-mo-rendered="record-row"]{min-block-size:var(--mo-platform-touch,2.75rem)}
[data-mo-rendered] :where([data-mo-part="title"]){font-weight:700;overflow-wrap:anywhere}
@media(max-width:360px){[data-mo-component-art]{margin-inline-end:.5rem}}
`.trim();
  const normalize=s=>s.replace(/\r\n?/g,'\n');
  const style=normalize('<style data-mo-screen-components="1">'+css+'</style>');
  const scriptStart=normalize('<script data-mo-screen-components="1">('+mountScreenComponents.toString()+')(');
  const scriptEnd=');</script>';
  const tokens=/<!--[\s\S]*?-->|<(script|style|title|textarea|template)\b[^>]*>[\s\S]*?<\/\1\s*>|<head\b[^>]*>|<\/head\s*>/gi;
  function transformHead(html,withBundle,check){
    let inside=false,done=false;
    return html.replace(tokens,tag=>{
      if(done)return tag;
      if(/^<head\b/i.test(tag)){inside=true;return tag;}
      if(!inside)return tag;
      if(/^<\/head/i.test(tag)){done=true;return withBundle+tag;}
      const canonical=normalize(tag);
      const isStyle=canonical===style;
      const isScript=canonical.startsWith(scriptStart)&&canonical.endsWith(scriptEnd);
      if(isStyle||isScript){if(check)check[isStyle?'style':'script']=true;return '';}
      // Old public launchers can emit a previous revision of this library.
      // Recognize its reserved tags plus code signature, only in the real head.
      if(/^<style data-mo-screen-components="\d+">\s*\[data-mo-rendered\]/.test(canonical)||
        /^<script data-mo-screen-components="\d+">\(function mountScreenComponents\(plans(?:,previewRoot)?\)/.test(canonical)&&canonical.endsWith(scriptEnd))return '';
      return tag;
    });
  }
  function strip(html){return typeof html==='string'?transformHead(html,''):html;}
  function installed(html){
    if(typeof html!=='string'||!html.includes('data-mo-screen-components="1"'))return false;
    const check={};transformHead(html,'',check);return !!(check.style&&check.script);
  }
  function apply(html,selection){
    if(typeof html!=='string'||!Array.isArray(selection)||!selection.length)return html;
    // Keep only the routing index and trusted catalog ID. Briefs, screen names
    // and private reference material are never embedded in executable markup.
    const safe=selection.slice(0,20).filter(p=>Number.isInteger(p?.index)&&p.index>=0&&p.index<20&&labels.has(p.kind))
      .map(({index,kind})=>({index,kind}));
    if(!safe.length)return html;
    return transformHead(html,style+scriptStart+JSON.stringify(safe)+scriptEnd);
  }
  const catalog=()=>Array.from(labels,([kind,label])=>({kind,label}));
  function preview(root,selection){
    if(root?.querySelectorAll&&Array.isArray(selection)&&selection.length)mountScreenComponents(selection,root);
  }
  globalThis.OfficeScreenComponents=Object.freeze({plan,apply,strip,installed,catalog,preview,stylesheet:()=>css});
})();
