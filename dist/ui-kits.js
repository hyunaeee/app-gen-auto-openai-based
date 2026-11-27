(() => {
  'use strict';
  const {kits,families,notices}=globalThis.OfficeDesignData;
  const byId=new Map(kits.map(kit=>[kit.id,kit]));
  const defaults={
    android:['material','ionic','framework7','antd-mobile'],
    ios:['ionic','framework7','antd-mobile'],
    web:['radix','primer','carbon','bootstrap','mantine']
  };
  const mobileProfiles={
    ios:Object.freeze({
      name:'Apple Human Interface Guidelines',navigation:'tab-bar',touchTarget:44,
      source:'https://developer.apple.com/design/human-interface-guidelines/tab-bars',
      touchSource:'https://developer.apple.com/design/human-interface-guidelines/buttons',
      guidance:'iPhone의 독립적인 최상위 섹션은 라벨이 있는 하단 탭 바로 연결하고, 상세 화면은 상위 화면으로 돌아갈 수 있게 구성하세요. 등록·저장 같은 동작은 화면 안에 둡니다.'
    }),
    android:Object.freeze({
      name:'Android Material 3',navigation:'navigation-bar',touchTarget:48,
      source:'https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns',
      touchSource:'https://developer.android.com/guide/topics/ui/accessibility/apps',
      guidance:'작은 화면에서 동등한 최상위 목적지가 3~5개면 아이콘과 라벨이 있는 하단 내비게이션 바를 사용하세요. 상세와 입력은 개별 목적지 안에서 이동하고 돌아갈 수 있게 구성하세요.'
    })
  };
  const mobileProfile=target=>Object.hasOwn(mobileProfiles,target)?mobileProfiles[target]:null;
  const pairing={material:'material',ionic:'ionicons',framework7:'ionicons',fluent:'fluent',carbon:'tabler',spectrum:'phosphor',radix:'lucide','open-props':'tabler',bootstrap:'bootstrap',mantine:'tabler','antd-mobile':'heroicons',primer:'lucide'};
  const names=Object.fromEntries(Object.entries(families).map(([id,f])=>[id,f.name]));
  const layoutGrid=Object.freeze({
    unit:4,desktopMinWidth:640,
    desktop:Object.freeze({columns:12,margin:32,gutter:24}),
    mobile:Object.freeze({columns:4,margin:16,gutter:16})
  });
  // Each entry describes the same first-screen geometry used by the candidate board.
  const modes = {
    grid: {
      brief:'주요 과업을 시작하는 머리 영역 아래에 서로 독립적인 기능을 동등한 2열 카드로 놓습니다.',
      desktop:`& > [data-mo-region="collection"]:not([hidden]) { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--mo-composition-gap) }`
    },
    editorial: {
      brief:'왼쪽 넓은 3/5 영역에 대표 콘텐츠를 두고 오른쪽 2/5 영역에 관련 항목을 세로로 쌓습니다.',
      desktop:`& { grid-template-columns:minmax(0,3fr) minmax(0,2fr); grid-template-areas:"lead collection" }`
    },
    index: {
      brief:'간결한 제목 아래 전체 폭의 항목을 촘촘한 행으로 쌓습니다. 인접한 행은 구분선으로 나눕니다.',
      desktop:'',
      collection:`& > [data-mo-region="collection"]:not([hidden]) {gap:0} & > [data-mo-region="collection"] > :not([hidden]) {padding-block:.65rem; border-bottom:1px solid currentColor; border-radius:0}`
    },
    sidebar: {
      brief:'왼쪽 좁은 1/4 영역에는 탐색 또는 문맥 정보를, 오른쪽 3/4 영역에는 실제 작업과 결과를 둡니다.',
      desktop:`& { grid-template-columns:minmax(0,1fr) minmax(0,3fr); grid-template-areas:"lead collection" }`
    },
    focus: {
      brief:'제목, 하나의 대표 행동과 그 결과를 화면 중앙의 좁은 단일 열에 모읍니다.',
      desktop:`& { max-inline-size:34rem; margin-inline:auto; width:100% } & > [data-mo-region="lead"] {text-align:center}`
    }
  };

  function compositionFor(design){
    if(!design || !Object.hasOwn(modes,design.layout))return null;
    return {version:1,layout:design.layout,id:design.id??null};
  }

  function compositionBrief(composition){
    return modes[composition.layout].brief;
  }

  function compositionCSS(layout,gap){
    if(!Object.hasOwn(modes,layout))return '';
    const mode=modes[layout];
    const selector='[data-mo-composition="'+layout+'"]:not([hidden])';
    return `
      & {--mo-composition-gap:${Math.min(64,Math.max(4,gap??24))}px;display:grid;grid-template-columns:minmax(0,1fr);
        grid-template-areas:"lead" "collection";gap:var(--mo-composition-gap);align-items:start;min-inline-size:0;box-sizing:border-box}
      & > [data-mo-region="lead"] {grid-area:lead;min-width:0}
      & > [data-mo-region="collection"]:not([hidden]) {grid-area:collection;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:.75rem}
      & > [data-mo-region="collection"] > * {min-inline-size:0}
      ${mode.collection||''}
      @media(min-width:640px) {${mode.desktop}}
    `.replaceAll('&',selector);
  }
  const gridVariables=({columns,margin,gutter})=>'--mo-grid-columns:'+columns+';--mo-grid-margin:'+margin+'px;--mo-grid-gutter:'+gutter+'px';
  const screenGridCSS=':root{--mo-grid-unit:'+layoutGrid.unit+'px;'+gridVariables(layoutGrid.mobile)+'}'+
    '@media(min-width:'+layoutGrid.desktopMinWidth+'px){:root{'+gridVariables(layoutGrid.desktop)+'}}'+
    ':where(.mo-screen-grid:not([hidden])){display:grid;box-sizing:border-box;min-width:0;grid-template-columns:repeat(var(--mo-grid-columns),minmax(0,1fr));column-gap:var(--mo-grid-gutter);padding-inline:var(--mo-grid-margin)}'+
    ':where(.mo-screen-grid)>:where(*){grid-column:1/-1;min-width:0}';
  function select(target,index=0,preference='auto'){
    if(byId.has(preference))return preference;
    const pool=defaults[target]||defaults.web;
    const slot=Number.isSafeInteger(index)&&index>=0?index:0;
    const variants=mobileProfile(target)?pool:[...pool,...kits.map(k=>k.id).filter(id=>!pool.includes(id))];
    return variants[slot%variants.length];
  }
  function guidance(id){
    const kit=byId.get(id);if(!kit)return '';
    const pack=families[pairing[id]];
    return kit.name+' '+kit.version+' · '+kit.description+' 기본 토큰 '+JSON.stringify(kit.runtimeTokens)+
      '. 실제 조작에는 button, label, input, nav 같은 시맨틱 HTML을 사용하고 필요한 요소에 mo-button, mo-field, mo-card, mo-list, mo-tabs, mo-toolbar, mo-chip, mo-dialog, mo-switch를 적용하세요. 칩이나 버튼의 배경을 직접 지정할 때는 그 면에서 읽을 수 있는 글자색도 함께 지정하세요. '+
      '아이콘은 '+pack.name+'을 사용하며 <span data-mo-icon="search"></span> 형식으로 표시합니다. 가능한 이름: '+Object.keys(pack.icons).join(', ')+
      '. 아이콘 단독 버튼에 접근 가능한 이름을 지정하세요. 라이브러리 CSS와 아이콘은 완성 시 로컬에서 삽입됩니다.';
  }
  const safeColor=(v,fallback)=>/^#[a-f0-9]{6}$/i.test(v)?v:fallback;
  function ink(hex){
    const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#000000':'#ffffff';
  }
  function baseline(kit,design){
    const color=safeColor(design.colors?.[0],'#1d1d1d'),paper=safeColor(design.colors?.[1],'#fafafa'),accent=safeColor(design.colors?.[2],'#525252');
    const action=design.colorMode?accent:color;
    const mobile=mobileProfile(design.platform);
    return kit.css+screenGridCSS+`
:root{${mobile?'--mo-platform-touch:'+mobile.touchTarget+'px;':''}--mo-space:var(--mo-source-space);--mo-radius:var(--mo-source-radius);--mo-touch:max(var(--mo-platform-touch,44px),var(--mo-source-control-height));--mo-ink:${color};--mo-paper:${paper};--mo-accent:${accent};--mo-action:${action};--mo-on-action:${ink(action)}}
${design.colorMode?':where(body){color:var(--mo-ink);background-color:var(--mo-paper);accent-color:var(--mo-action)}:where(a:any-link){color:var(--mo-ink)}':''}
:where(*, *:before, *:after){box-sizing:border-box}
:where(button,input,select,textarea){font:inherit}
:where(button,select,input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])){min-block-size:var(--mo-touch)}
:where(button,a,input,select,textarea):focus-visible{outline:2px solid currentColor;outline-offset:3px}
:where(.mo-toolbar,.mo-tabs){display:flex;align-items:center;gap:var(--mo-space);flex-wrap:wrap}
:where(.mo-tabs) :where(button,a){min-block-size:var(--mo-touch)}
:where(.mo-card,.mo-dialog){padding:calc(2 * var(--mo-space));border:1px solid #8886;border-radius:var(--mo-radius)}
:where(.mo-list){display:grid;gap:var(--mo-space);margin:0;padding:0;list-style:none}
:where(.mo-button){display:inline-flex;align-items:center;justify-content:center;gap:.45em;padding:.5em 1em;border:0;border-radius:var(--mo-radius);background:var(--mo-action);color:var(--mo-on-action);cursor:pointer}
:where(.mo-field){width:100%;padding:.55em .8em;border:1px solid #888;border-radius:var(--mo-radius);font-size:max(1rem,16px)}
:where(.mo-chip){display:inline-flex;gap:.35em;align-items:center;padding:.2em .6em;border-radius:var(--mo-radius);color:inherit;background:color-mix(in srgb,currentColor 8%,transparent)}
:where(button.mo-chip[aria-pressed="true"],.mo-chip[role="option"][aria-selected="true"]){background:var(--mo-accent);color:${ink(accent)}}
:where(.mo-switch){accent-color:var(--mo-action);width:1.3rem;height:1.3rem}
:where([data-mo-icon]){display:inline-flex;align-items:center;vertical-align:-.13em}
${mobile?`
:where(button,.mo-button,nav a[href]){min-inline-size:var(--mo-platform-touch);min-block-size:var(--mo-platform-touch)}
:where(nav a[href]){display:inline-flex;align-items:center;justify-content:center}
:where(.mo-app-nav){display:flex;align-items:stretch;padding-bottom:env(safe-area-inset-bottom,0px)}
:where(.mo-app-nav)>:where(a,button,span){display:flex;align-items:center;justify-content:center;flex:1 1 0;min-width:0;min-height:var(--mo-platform-touch);text-align:center}
:where(.mo-app-nav) [aria-current=page]{font-weight:700;text-decoration:underline;text-underline-offset:.25em}
`:''}
@media(prefers-reduced-motion:reduce){:where(.mo-button,.mo-field,.mo-tabs *){transition:none;animation:none}}
`;
  }
  const keyBlock=/<script type="application\/json" id="mo-kit-notices">([\s\S]*?)<\/script>/i;
  const styleBlock=/<style data-mo-kit="[\w-]+">[\s\S]*?<\/style>/i;
  function licenseFiles(id,family){
    const kit=byId.get(id), result={};
    const add=(prefix,owner)=>owner.notices.forEach((key,i)=>{result['licenses/'+prefix+(i?'-NOTICE-'+i:'-LICENSE')+'.txt']=notices[key];});
    add(id,kit);
    if(family)add('icons-'+family,families[family]);
    return result;
  }
  function licenses(html){
    const found=typeof html==='string'&&html.match(keyBlock);
    if(!found)return {};
    try{
      const value=JSON.parse(found[1]);
      return Object.fromEntries(Object.entries(value).filter(([name,body])=>/^licenses\/[a-z0-9-]+-(?:LICENSE|NOTICE-\d+)\.txt$/i.test(name) && typeof body==='string' && body.length<=80000));
    }catch{return {};}
  }
  function apply(html,id,design={}){
    const kit=byId.get(id);
    if(!kit||typeof html!=='string'||!/<head(?:\s[^>]*)?>/i.test(html))return html;
    const family=pairing[id],pack=families[family];
    let used=false;
    let content=html.replace(styleBlock,'').replace(keyBlock,'');
    // Skip opaque text regions: icon placeholders in user code or textarea contents are literal text.
    content=content.replace(/<!--[\s\S]*?-->|<(script|style|textarea|title|pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>|<span\b((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>]+))?)*)\s*>\s*(?:<svg\b[^>]*>[\s\S]*?<\/svg>\s*)?<\/span\s*>/gi,(whole,raw,attributes)=>{
      if(raw||!attributes)return whole;
      const attrs=attributes.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g);
      for(const [,key,doubleQuoted,singleQuoted,unquoted] of attrs){
        if(key.toLowerCase()!=='data-mo-icon')continue;
        const name=doubleQuoted??singleQuoted??unquoted;
        if(!Object.hasOwn(pack.icons,name))return whole;
        used=true;return '<span'+attributes+'>'+pack.icons[name]+'</span>';
      }
      return whole;
    });
    const legal=JSON.stringify(licenseFiles(id,used?family:null)).replace(/</g,'\\u003c');
    const inject='<style data-mo-kit="'+id+'">'+baseline(kit,design)+'</style><script type="application/json" id="mo-kit-notices">'+legal+'</script>';
    return content.replace(/<head(?:\s[^>]*)?>(?:\s*<meta\b[^>]*>)*/i, head=>head+inject);
  }
  globalThis.OfficeDesignLibrary=Object.freeze({select,get:id=>byId.get(id),list:()=>[...kits],guidance,apply,licenses,mobileProfile,
    previewCSS:(id,design)=>byId.has(id)?baseline(byId.get(id),design):'',layoutGrid,screenGridCSS,compositionCSS,compositionBrief,compositionFor,
    icons:id=>families[pairing[id]],iconFamilies:()=>Object.entries(families).map(([id,entry])=>({id,name:names[id],license:entry.license,source:entry.source,version:entry.version,count:entry.count}))});
})();
