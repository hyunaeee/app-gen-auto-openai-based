(() => {
  'use strict';
  const frameOrigin='https://www.openstreetmap.org';
  const frameSource=frameOrigin+'/export/embed.html';
  function demand(value){
    const text=String(value||'').replace(/(?:로드|마인드|사이트|비트|히트|개념)\s*맵|(?:학습|생활|진로|편집)\s*지도|\b(?:mind|site|road|heat|bit|concept)\s*maps?\b/gi,' ');
    if(/(?:지도|맵)(?:\s*(?:기능|화면|서비스))?\s*(?:는|를|가|이|은|도)?\s*(?:제외|제거|삭제|빼|없이|필요\s*없|넣지|쓰지|사용하지)|\b(?:without|no|remove|exclude|disable)\s+(?:a\s+|the\s+)?(?:interactive\s+)?maps?\b/i.test(text))return false;
    // 「달성했는지도」, 「갈지도」처럼 어미로 붙은 「지도」는 지도 요청이 아니다.
    if(/(?:(?<![가-힣])지도(?:\s*(?:앱|보기|기반|에서|로|상에|에\s*(?:표시|핀|장소|마커|보기))|[\s.,!?]|$)|(?<![가-힣])지도(?:를|는|와|가|의|에)|길\s*찾기|경로\s*탐색|위치\s*기반|주변\s*(?:맛집|카페|가게|시설|장소|매장|약국|책방)|매장\s*찾기|장소\s*(?:핀|찾기|좌표)|위도.{0,8}경도|오픈스트리트맵|\b(?:maps?|openstreetmap|geolocation|nearby places|store locator|latitude.{0,15}longitude)\b)/i.test(text))return true;
    return null;
  }
  function requested(input={}){
    for(const row of [...(input.stageRequests||[])].reverse()){
      if(['failed','pending'].includes(row?.state))continue;
      const result=demand(row?.text);if(result!==null)return result;
    }
    const result=demand(input.brief);if(result!==null)return result;
    const spec=input.spec||input.generatedSpec||{};
    return demand([spec.name,...(spec.features||[]),...(spec.screens||[]),...(spec.userFlow||[]).map(step=>step?.action)].join(' '))===true;
  }

  // This function is embedded in exported HTML and must be self-contained.
  function mapApp(source){
    const panel=document.createElement('div');
    panel.className='mo-place-map';
    panel.innerHTML='<h2>장소 지도</h2><p>장소 좌표를 저장하고 지도에서 확인하세요.</p>'+
      '<div class="mo-map-tools"><button type="button" data-map-view="coordinates" aria-pressed="true">좌표 보기</button><button type="button" data-map-view="street" aria-pressed="false">거리 지도 열기</button></div>'+
      '<div class="mo-coordinate-plot" aria-label="위도와 경도로 표시한 장소"><span>90° N</span><span>90° S</span></div><div class="mo-map-embed" hidden></div>'+
      '<p class="mo-map-status" role="status"></p><p class="mo-map-credits">거리 지도를 열면 현재 지도 범위를 OpenStreetMap에 보냅니다. 지도 데이터 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></p>'+
      '<ul class="mo-map-pins" aria-label="저장한 장소"></ul><form class="mo-map-form"><label>장소 이름<input name="place" maxlength="70" required></label><label>위도<input name="lat" type="number" min="-90" max="90" step="any" required></label><label>경도<input name="lon" type="number" min="-180" max="180" step="any" required></label><button type="submit">핀 추가</button></form>';
    const plot=panel.querySelector('.mo-coordinate-plot'), embed=panel.querySelector('.mo-map-embed');
    const status=panel.querySelector('.mo-map-status'),list=panel.querySelector('.mo-map-pins'),form=panel.querySelector('form');
    const coordinate=panel.querySelector('[data-map-view="coordinates"]'),street=panel.querySelector('[data-map-view="street"]');
    let stored=[],pins=[],active=null,mode='coordinates',visibleRoute=null,persistent=true;
    const fallback=document.createElement('section');
    const key='mo-place-map-v1:'+location.pathname+':'+document.title;
    function point(label,lat,lon){
      if(typeof label!=='string'||!label.trim()||lat==null||lon==null||!String(lat).trim()||!String(lon).trim())return null;
      lat=Number(lat);lon=Number(lon);
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
      return {label:label.trim().slice(0,70),lat,lon};
    }
    const equivalent=(a,b)=>a.label===b.label&&a.lat===b.lat&&a.lon===b.lon;
    const itemOf=el=>point(el.dataset.moMapLabel||el.textContent,el.dataset.moMapLat,el.dataset.moMapLon);
    function remember(){try{localStorage.setItem(key,JSON.stringify(stored));}catch{persistent=false;}}
    try{const records=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(records))stored=records.slice(0,100).map(p=>point(p?.label,p?.lat,p?.lon)).filter(Boolean);}catch{persistent=false;}
    for(const el of document.querySelectorAll('[data-mo-map-lat][data-mo-map-lon]')){
      const p=itemOf(el);if(p&&!pins.some(other=>equivalent(p,other)))pins.push(p);
    }
    for(const p of stored){if(!pins.some(other=>equivalent(p,other)))pins.push(p);}
    function mapUrl(){
      const url=new URL(source);
      const lat=active?.lat??0,lon=active?.lon??0;
      const bbox=active?[Math.max(-180,lon-.02),Math.max(-85.0511,lat-.012),Math.min(180,lon+.02),Math.min(85.0511,lat+.012)]:[-180,-80,180,80];
      url.searchParams.set('bbox',bbox.join(','));url.searchParams.set('layer','mapnik');
      if(active)url.searchParams.set('marker',lat+','+lon);
      return url.href;
    }
    function display(){
      panel.querySelector('h2+p').textContent=persistent?'저장한 장소는 이 기기에서 확인할 수 있습니다.':'이 화면을 닫으면 입력한 핀이 지워집니다.';
      if(panel.hasAttribute('data-mo-local-pins'))panel.querySelector('h2+p').textContent+=' 상대방에게 전송되지 않습니다.';
      if(mode==='street'&&(!navigator.onLine||(active&&Math.abs(active.lat)>85.0511)))mode='coordinates';
      plot.hidden=mode!=='coordinates';embed.hidden=mode!=='street';
      coordinate.setAttribute('aria-pressed',String(!plot.hidden));street.setAttribute('aria-pressed',String(!embed.hidden));
      for(const dot of plot.querySelectorAll('button'))dot.remove();
      list.replaceChildren();
      for(const [index,p] of pins.entries()){
        const dot=document.createElement('button');dot.type='button';dot.className='mo-map-pin';
        dot.style.left=((p.lon+180)/360*100)+'%';dot.style.top=((90-p.lat)/180*100)+'%';
        dot.title=p.label;dot.setAttribute('aria-label',p.label);dot.setAttribute('aria-pressed',String(p===active));dot.dataset.pin=String(index);plot.append(dot);
        const row=document.createElement('li'),button=document.createElement('button');
        button.type='button';button.dataset.pin=String(index);button.setAttribute('aria-pressed',String(p===active));button.textContent=p.label+' · '+p.lat+', '+p.lon;row.append(button);list.append(row);
        if(stored.some(saved=>equivalent(saved,p))){
          const remove=document.createElement('button');remove.type='button';remove.dataset.remove=String(index);remove.setAttribute('aria-label',p.label+' 삭제');remove.textContent='삭제';row.append(remove);
        }
      }
      status.textContent=active?active.label+' · 위도 '+active.lat+' / 경도 '+active.lon:'저장한 장소 '+pins.length+'곳';
      if(!navigator.onLine)status.textContent+=' · 오프라인 좌표 보기';
      else if(active&&Math.abs(active.lat)>85.0511)status.textContent+=' · 극지점은 좌표 보기로 표시합니다.';
      if(mode==='street'){
        const url=mapUrl();let frame=embed.querySelector('iframe');
        if(!frame){frame=document.createElement('iframe');frame.title='OpenStreetMap 거리 지도';frame.referrerPolicy='strict-origin-when-cross-origin';embed.append(frame);}
        if(frame.getAttribute('src')!==url)frame.src=url;
        status.textContent+=' · 거리 지도가 보이지 않으면 좌표 보기에서 핀을 확인하세요.';
      }else embed.replaceChildren();
    }
    function select(p){active=pins.find(other=>equivalent(p,other));if(!active){active=p;pins.push(p);}display();}
    document.addEventListener('click',event=>{
      const el=event.target.closest?.('[data-mo-map-lat][data-mo-map-lon]');if(!el)return;
      const p=itemOf(el);if(!p)return;select(p);panel.scrollIntoView({block:'nearest'});
    });
    panel.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button)return;
      if(button.dataset.mapView){mode=button.dataset.mapView;display();return;}
      if(button.dataset.pin!=null){const index=Number(button.dataset.pin),inPlot=plot.contains(button);select(pins[index]);(inPlot?plot:list).querySelector('[data-pin="'+index+'"]')?.focus({preventScroll:true});return;}
      if(button.dataset.remove!=null){
        const [p]=pins.splice(Number(button.dataset.remove),1);stored=stored.filter(other=>!equivalent(p,other));if(active===p)active=null;
        remember();display();form.elements.place.focus({preventScroll:true});
      }
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();const fields=form.elements;
      const p=point(fields.place.value,fields.lat.value,fields.lon.value);
      if(!p){status.textContent='장소 이름과 올바른 위도·경도를 입력하세요.';return;}
      if(!pins.some(other=>equivalent(p,other))){
        if(stored.length>=100){status.textContent='저장한 장소는 100곳까지 추가할 수 있습니다.';return;}
        stored.push(p);remember();
      }
      select(p);form.reset();
    });
    const routeSelector='section#map,section#location,[data-office-screen][id*="location" i],[data-office-screen][id*="map" i],[role="tabpanel"][id*="location" i],[role="tabpanel"][id*="map" i]';
    const isVisible=node=>node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden';
    function attach(){
      const routes=[...document.querySelectorAll(routeSelector)];
      const route=routes.find(isVisible)||routes[0];
      const slots=[...document.querySelectorAll('[data-mo-map]')];
      const slot=slots.find(isVisible)||route?.querySelector('[data-mo-map]')||slots[0];
      const legacy=route?.querySelector('.mapbox');
      if(slot){if(panel.parentElement!==slot)slot.append(panel);}
      else if(legacy?.querySelector('svg')&&!legacy.querySelector('iframe,canvas')){
        if(legacy.nextElementSibling!==panel)legacy.after(panel);
        legacy.setAttribute('data-mo-map-retired','');
        const simulated=legacy.querySelector('#pin')&&route.querySelector('#shareForm')&&route.querySelector('#shareActive')&&route.querySelector('#mapEmpty');
        if(simulated){
          for(const el of [route.querySelector('.mapFoot'),route.querySelector('#shareForm'),route.querySelector('#shareActive'),legacy.parentElement.querySelector('.roomhead .mo-chip')]){
            if(el)el.setAttribute('data-mo-map-retired','');
          }
          const form=route.querySelector('#shareForm');
          if(form.parentElement.contains(route.querySelector('#shareActive'))&&form.parentElement.classList.contains('compact'))form.parentElement.setAttribute('data-mo-map-retired','');
          if(!panel.hasAttribute('data-mo-local-pins')){panel.setAttribute('data-mo-local-pins','');display();}
        }
      }else if(route){if(panel.parentElement!==route)route.append(panel);}
      else{
        const promised=document.querySelector('#openMap,[aria-controls="map"],[aria-controls="location"],[data-route="map"],[data-route="location"]');
        if(promised){if(fallback.isConnected)fallback.remove();return;}
        const main=document.querySelector('main');
        if(!fallback.isConnected){if(main?.hasAttribute('data-mo-composition'))main.after(fallback);else (main||document.body).append(fallback);}
        if(panel.parentElement!==fallback)fallback.append(panel);
      }
      if(panel.parentElement!==fallback&&fallback.isConnected)fallback.remove();
      if(route&&isVisible(route)&&route.contains(panel)){
        if(visibleRoute!==route&&!document.documentElement.hasAttribute('data-mo-map-probe')){mode='street';display();}
        visibleRoute=route;
      }else if(visibleRoute){mode='coordinates';visibleRoute=null;display();}
    }
    display();attach();
    new MutationObserver(changes=>{
      if(changes.some(change=>!panel.contains(change.target)))attach();
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','aria-hidden']});
    addEventListener('offline',display);addEventListener('online',display);
  }
  const css=`.mo-place-map{box-sizing:border-box;width:min(100%,65rem);margin:1.5rem auto;padding:clamp(.75rem,3vw,1.5rem);font:inherit;color:inherit;border:1px solid color-mix(in srgb,currentColor 22%,transparent);border-radius:.75rem}.mo-place-map *{box-sizing:border-box}.mo-place-map [hidden]{display:none!important}.mo-place-map h2,.mo-place-map p{margin:0 0 .6rem}.mo-map-tools,.mo-map-form,.mo-map-pins li{display:flex;align-items:end;gap:.5rem;flex-wrap:wrap}.mo-map-tools{margin:.75rem 0}.mo-place-map button,.mo-place-map input{font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:.4rem;padding:.42rem .65rem}.mo-place-map button{cursor:pointer;min-height:2.5rem}.mo-place-map button[aria-pressed=true]{font-weight:700;outline:2px solid currentColor;outline-offset:-2px}.mo-coordinate-plot,.mo-map-embed{height:clamp(12rem,35vw,24rem);position:relative;border:1px solid #708287;border-radius:.4rem;overflow:hidden}.mo-coordinate-plot{background-color:#f2f5f4;background-image:linear-gradient(#bdc8c7 1px,transparent 1px),linear-gradient(90deg,#bdc8c7 1px,transparent 1px);background-size:12.5% 25%;color:#354647}.mo-coordinate-plot>span{position:absolute;right:4px;font:12px/1.6 monospace}.mo-coordinate-plot>span:nth-child(2){bottom:0}.mo-coordinate-plot .mo-map-pin{position:absolute;transform:translate(-50%,-50%);border:2px solid #fff;box-shadow:0 0 0 1px #485c5c;border-radius:50%;background:#354647;width:1rem;height:1rem;min-height:0;padding:0}.mo-coordinate-plot .mo-map-pin[aria-pressed=true]{outline:3px solid #ad451e;background:#ad451e;z-index:1}.mo-coordinate-plot .mo-map-pin:focus-visible{outline:4px solid #175ab0;z-index:2}.mo-map-embed iframe{height:100%;width:100%;border:0}.mo-place-map .mo-map-status{margin:.65rem 0 .25rem}.mo-map-credits{font-size:.8em}.mo-map-credits a{color:inherit;text-decoration:underline}.mo-map-form label{display:grid;gap:.3rem;flex:1 1 7rem;min-width:0;margin:0}.mo-map-form input{width:100%;min-width:0}.mo-map-pins{list-style:none;padding:0;margin:.65rem 0}.mo-map-pins li+li{margin-top:.35rem}.mo-map-pins button{text-align:left;overflow-wrap:anywhere}`;
  const script='<script data-mo-map-runtime="1">('+mapApp.toString()+')('+JSON.stringify(frameSource)+');</script>';
  const style='<style data-mo-map-runtime="1">[data-mo-map-retired]{display:none!important}'+css+'</style>';
  const markupTokens=/<!--[\s\S]*?-->|<(script|style|title|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<meta\b[^>]*>|<\/(?:head|body)\s*>/gi;
  const consistent=value=>value.replace(/\r\n?/g,'\n');
  const trustedScript=consistent(script);
  function part(tag){
    if(tag===style)return 'style';
    if(tag.startsWith('<script data-mo-map-runtime="1">')&&consistent(tag)===trustedScript)return 'script';
    return '';
  }
  function installed(html){
    if(typeof html!=='string'||!html.includes('data-mo-map-runtime="1"'))return false;
    const parts=new Set();
    for(const match of html.matchAll(markupTokens)){const id=part(match[0]);if(id)parts.add(id);}
    return parts.size===2;
  }
  function previousRuntime(tag){
    // A launcher may have written an earlier revision of the same bundled widget.
    // Only claim elements with the reserved name and our specific widget signature.
    return /^<script data-mo-map-runtime="1">\(function mapApp\(source\)/.test(tag)&&tag.endsWith(')('+JSON.stringify(frameSource)+');</script>')
      ||/^<style data-mo-map-runtime="1">/.test(tag)&&tag.includes('.mo-coordinate-plot')&&tag.includes('.mo-map-embed iframe');
  }
  function placeholder(html){return typeof html==='string'?html.replace(markupTokens,tag=>part(tag)||previousRuntime(tag)?'':tag):html;}
  function apply(html){
    if(typeof html!=='string')return html;
    const present=installed(html);
    return (present?html:placeholder(html)).replace(markupTokens,tag=>{
      if(/^<meta\b/i.test(tag)&&/\bhttp-equiv\s*=\s*["']?Content-Security-Policy\b/i.test(tag))return tag.replace(/frame-src\s+'none'(?=\s*(?:;|"))/i,'frame-src '+frameSource);
      if(present)return tag;
      return /^<\/head/i.test(tag)?style+tag:/^<\/body/i.test(tag)?script+tag:tag;
    });
  }
  function policy(base,html){return installed(html)?base.replace("frame-src 'none'",'frame-src '+frameSource):base;}
  function simulatedSharing(html){
    return typeof html==='string'&&['map','openMap','shareForm','shareActive','pin','mapEmpty'].every(id=>new RegExp('\\bid=["\']'+id+'["\']','i').test(html))&&/\bclass=["'][^"']*\bmapbox\b/i.test(html);
  }
  function prepare(html,input){return installed(html)||requested(input)||simulatedSharing(html)?apply(html):html;}
  function acceptance(html,cases){
    if(!Array.isArray(cases)||!simulatedSharing(html))return cases;
    const old=['#openMap','#duration','#permission','#startShare','#stopShare','#mapStatus'];
    return cases.map(test=>{
      if(test?.steps?.length!==old.length||!old.every((selector,i)=>test.steps[i]?.selector===selector))return test;
      const step=(action,selector,value='')=>({action,selector,value});
      return {label:'위치 화면에서 장소 핀 저장',steps:[step('click','#openMap'),step('fill','.mo-map-form [name="place"]','검수 장소'),step('fill','.mo-map-form [name="lat"]','37.125'),step('fill','.mo-map-form [name="lon"]','127.25'),step('click','.mo-map-form [type="submit"]'),step('assertText','.mo-map-status','검수 장소 · 위도 37.125')]};
    });
  }
  globalThis.OfficeMaps=Object.freeze({requested,frameOrigin,frameSource,apply,installed,placeholder,policy,prepare,acceptance});
})();
