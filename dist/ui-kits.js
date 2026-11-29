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
  // What makes each system recognisable beyond its spacing: control and surface shape, elevation, field
  // treatment, label weight and motion. These are MO's own reading of each system's public guidelines,
  // written as original CSS. They are not the upstream stylesheets.
  const flat='none',hairline='0 0 0 1px #8883';
  const looks={
    material:{control:'999px',surface:'12px',field:'filled',weight:500,shadow:'0 1px 2px #0000004d,0 1px 3px 1px #00000026',lift:'0 1px 2px #0000004d,0 2px 6px 2px #00000026',ease:'cubic-bezier(.2,0,0,1)',fast:'200ms',slow:'400ms',press:'.98',
      note:'알약 모양의 채운 버튼, 12px 모서리의 낮은 그림자 카드, 아래 선이 있는 채운 입력란을 씁니다. 누르면 상태가 부드럽게 번지고, 화면 요소는 강조 감속 곡선으로 들어옵니다.'},
    ionic:{control:'14px',surface:'12px',field:'inset',weight:600,shadow:flat,lift:'0 4px 16px #0000001f',ease:'cubic-bezier(.32,.72,0,1)',fast:'180ms',slow:'420ms',press:'.96',
      note:'iOS처럼 둥근 14px 버튼과 테두리 없는 묶음 목록, 옅은 바탕의 입력란을 씁니다. 누르면 살짝 줄어들고, 시트와 화면은 길게 감속하며 미끄러져 들어옵니다.'},
    framework7:{control:'12px',surface:'10px',field:'inset',weight:600,shadow:flat,lift:'0 4px 16px #0000001f',ease:'cubic-bezier(.32,.72,0,1)',fast:'180ms',slow:'400ms',press:'.96',
      note:'iOS 내비게이션 바와 묶음 목록, 바텀 시트의 인상을 따릅니다. 큰 제목, 얇은 구분선, 누를 때 흐려지는 행을 씁니다.'},
    fluent:{control:'4px',surface:'8px',field:'underline',weight:600,shadow:'0 0 2px #0000001f,0 2px 4px #00000024',lift:'0 0 2px #0000001f,0 8px 16px #00000024',ease:'cubic-bezier(.33,0,.67,1)',fast:'150ms',slow:'300ms',press:'.98',
      note:'4px 모서리의 차분한 버튼과 두 겹 그림자로 떠 있는 카드, 아래 선이 강조되는 입력란을 씁니다. 움직임은 짧고 고르게 가속·감속합니다.'},
    carbon:{control:'0px',surface:'0px',field:'underline',weight:400,shadow:flat,lift:'0 2px 6px #0000004d',ease:'cubic-bezier(.2,0,.38,.9)',fast:'110ms',slow:'240ms',press:'1',
      note:'모서리가 각진 버튼과 타일, 회색 면 위에 아래 선만 있는 입력란을 씁니다. 그림자 대신 면의 명도 차이로 층을 나누고, 움직임은 짧고 절제되어 있습니다.'},
    spectrum:{control:'999px',surface:'8px',field:'outline',weight:700,shadow:hairline,lift:'0 2px 8px #00000026',ease:'cubic-bezier(.45,0,.4,1)',fast:'130ms',slow:'250ms',press:'.98',
      note:'알약 모양의 굵은 글씨 버튼과 얇은 테두리의 패널을 씁니다. 도구 화면처럼 조밀하게 배치하고 상태 변화는 빠르게 보여 줍니다.'},
    radix:{control:'6px',surface:'8px',field:'outline',weight:500,shadow:hairline,lift:'0 0 0 1px #8883,0 8px 24px -8px #00000033',ease:'cubic-bezier(.16,1,.3,1)',fast:'140ms',slow:'320ms',press:'.98',
      note:'6px 모서리와 가는 테두리, 12단계 색 스케일에서 고른 옅은 면을 씁니다. 대화상자와 메뉴는 살짝 커지며 빠르게 나타납니다.'},
    'open-props':{control:'5px',surface:'8px',field:'outline',weight:600,shadow:'0 3px 5px -2px #00000026,0 7px 14px -5px #00000033',lift:'0 6px 12px -4px #0000002e,0 14px 28px -8px #00000033',ease:'cubic-bezier(.25,0,.3,1)',fast:'160ms',slow:'360ms',press:'.97',
      note:'넉넉한 간격과 여러 겹의 부드러운 그림자, 또렷한 글자 크기 단계를 씁니다. 움직임은 탄력 없이 매끄럽게 감속합니다.'},
    bootstrap:{control:'6px',surface:'6px',field:'outline',weight:400,shadow:'0 2px 4px #00000013',lift:'0 8px 16px #00000026',ease:'ease-in-out',fast:'150ms',slow:'300ms',press:'.98',
      note:'6px 모서리의 버튼과 테두리 있는 카드, 초점에서 넓은 색 고리가 생기는 입력란을 씁니다. 익숙한 웹 폼과 내비게이션 바의 인상입니다.'},
    mantine:{control:'4px',surface:'8px',field:'outline',weight:600,shadow:'0 1px 3px #0000000d,0 1px 2px #0000001a',lift:'0 1px 3px #0000000d,0 10px 15px -5px #0000001a',ease:'ease',fast:'120ms',slow:'250ms',press:'.97',
      note:'4px 모서리 버튼이 누르는 순간 1px 내려앉고, 카드는 옅은 그림자와 테두리를 함께 씁니다. 앱 셸, 탭, 알림처럼 제품 화면에 맞는 인상입니다.'},
    'antd-mobile':{control:'4px',surface:'8px',field:'underline',weight:400,shadow:flat,lift:'0 4px 12px #0000001f',ease:'cubic-bezier(.4,0,.2,1)',fast:'160ms',slow:'300ms',press:'.98',
      note:'가로로 꽉 찬 버튼과 가는 구분선으로 나눈 목록, 하단에서 올라오는 팝업을 씁니다. 장식을 줄이고 정보 행을 촘촘하게 놓습니다.'},
    primer:{control:'6px',surface:'6px',field:'outline',weight:500,shadow:'0 1px 0 #1f23280a',lift:'0 8px 24px #8c959f33',ease:'cubic-bezier(.33,1,.68,1)',fast:'80ms',slow:'200ms',press:'.99',
      note:'6px 모서리와 1px 테두리의 버튼, 테두리로만 나눈 상자를 씁니다. 그림자는 거의 쓰지 않고 상태 변화는 아주 짧게 보여 줍니다.'}
  };
  const look=id=>looks[id]||looks.radix;
  function lookCSS(id){
    const v=look(id);
    const field={
      filled:'border:0;border-bottom:1px solid currentColor;border-radius:var(--mo-control-radius-small) var(--mo-control-radius-small) 0 0;background:color-mix(in srgb,currentColor 6%,transparent)',
      inset:'border:0;background:color-mix(in srgb,currentColor 7%,transparent)',
      underline:'border:0;border-bottom:1px solid currentColor;border-radius:0;background:color-mix(in srgb,currentColor 5%,transparent)',
      outline:''
    }[v.field];
    return `
:root{--mo-control-radius:${v.control};--mo-control-radius-small:min(${v.control},4px);--mo-surface-radius:${v.surface};--mo-shadow:${v.shadow};--mo-shadow-lift:${v.lift};--mo-ease:${v.ease};--mo-fast:${v.fast};--mo-slow:${v.slow};--mo-press:${v.press};--mo-label-weight:${v.weight}}
:where(.mo-button){border-radius:var(--mo-control-radius);font-weight:var(--mo-label-weight);transition:transform var(--mo-fast) var(--mo-ease),box-shadow var(--mo-fast) var(--mo-ease),filter var(--mo-fast) var(--mo-ease)}
:where(.mo-button:hover){filter:brightness(1.08)}
:where(.mo-button:active){transform:scale(var(--mo-press));filter:brightness(.94)}
:where(.mo-button:disabled){filter:none;opacity:.5;cursor:default}
:where(.mo-card,.mo-dialog){border-radius:var(--mo-surface-radius);box-shadow:var(--mo-shadow);transition:box-shadow var(--mo-fast) var(--mo-ease),transform var(--mo-fast) var(--mo-ease)}
${['material','fluent','open-props'].includes(id)?':where(.mo-card,.mo-dialog){border-color:transparent}':''}
:where(button.mo-chip){border:0;cursor:pointer}
:where(a.mo-card,button.mo-card,.mo-card[tabindex]):hover{box-shadow:var(--mo-shadow-lift);transform:translateY(-2px)}
:where(.mo-field){border-radius:var(--mo-control-radius-small);transition:box-shadow var(--mo-fast) var(--mo-ease),border-color var(--mo-fast) var(--mo-ease)}
${field?':where(.mo-field){'+field+'}':''}
:where(.mo-field:focus-visible){outline:0;box-shadow:${v.field==='outline'?'0 0 0 3px color-mix(in srgb,var(--mo-action) 30%,transparent)':'inset 0 -2px 0 var(--mo-action)'}}
:where(.mo-chip){border-radius:${v.control==='0px'?'0px':'999px'};transition:background-color var(--mo-fast) var(--mo-ease),color var(--mo-fast) var(--mo-ease)}
:where(.mo-tabs) :where(button,a){transition:color var(--mo-fast) var(--mo-ease),background-color var(--mo-fast) var(--mo-ease)}
:where(.mo-list)>:where(li,a,button){transition:background-color var(--mo-fast) var(--mo-ease)}
:where([data-mo-motion]){animation:mo-rise var(--mo-slow) var(--mo-ease) both}
:where([data-mo-motion="fade"]){animation-name:mo-fade}
:where([data-mo-motion="scale"]){animation-name:mo-scale}
:where([data-mo-motion="sheet"]){animation-name:mo-sheet}
:where([data-mo-motion="stamp"]){animation:mo-stamp 420ms cubic-bezier(.2,1.4,.4,1) both;transform-origin:center}
:where([data-mo-motion="pop"]){animation:mo-pop 320ms cubic-bezier(.2,1.5,.4,1) both}
:where([data-mo-motion="slide"]){animation-name:mo-slide}
:where([data-mo-motion="fill"]){animation:mo-fill 600ms var(--mo-ease) both;transform-origin:left center}
:where([data-mo-motion="shake"]){animation:mo-shake 320ms ease both}
:where([data-mo-motion="draw"]){animation:none}
:where([data-mo-motion="draw"]) :where(path,polyline,line,circle){stroke-dasharray:1;animation:mo-draw 380ms var(--mo-ease) both}
:where([data-mo-motion="celebrate"]){position:relative;animation:mo-pop 320ms cubic-bezier(.2,1.5,.4,1) both}
:where([data-mo-motion="celebrate"])::after{content:"";position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;pointer-events:none;animation:mo-burst 720ms ease-out both;box-shadow:0 -46px #f2b705,33px -33px #e4572e,46px 0 #17bebb,33px 33px #f2b705,0 46px #e4572e,-33px 33px #17bebb,-46px 0 #f2b705,-33px -33px #e4572e}
:where([data-mo-motion="stagger"]){animation:none}
:where([data-mo-motion="stagger"])>:where(*){animation:mo-rise var(--mo-slow) var(--mo-ease) both}
${[1,2,3,4,5,6,7,8].map(n=>':where([data-mo-motion="stagger"])>:where(:nth-child('+n+')){animation-delay:'+(n-1)*45+'ms}').join('')}
@keyframes mo-rise{from{opacity:0;transform:translateY(12px)}}
@keyframes mo-fade{from{opacity:0}}
@keyframes mo-scale{from{opacity:0;transform:scale(.96)}}
@keyframes mo-sheet{from{transform:translateY(100%)}}
@keyframes mo-stamp{0%{opacity:0;transform:scale(2.4) rotate(-14deg)}55%{opacity:1;transform:scale(.9) rotate(-6deg)}75%{transform:scale(1.06) rotate(-6deg)}100%{opacity:1;transform:scale(1) rotate(-6deg)}}
@keyframes mo-pop{0%{opacity:0;transform:scale(.5)}70%{opacity:1;transform:scale(1.12)}100%{transform:scale(1)}}
@keyframes mo-slide{from{opacity:0;transform:translateX(24px)}}
@keyframes mo-fill{from{transform:scaleX(0)}}
@keyframes mo-shake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes mo-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes mo-burst{0%{opacity:1;transform:scale(.15)}100%{opacity:0;transform:scale(1)}}
@media(prefers-reduced-motion:reduce){:where([data-mo-motion],[data-mo-motion]>*,[data-mo-motion="draw"] *,.mo-button,.mo-card,.mo-dialog,.mo-field,.mo-chip,.mo-tabs *,.mo-list>*){animation:none;transition:none;transform:none}:where([data-mo-motion="celebrate"])::after{display:none}}
`;
  }
  function guidance(id){
    const kit=byId.get(id);if(!kit)return '';
    const pack=families[pairing[id]];
    return kit.name+' '+kit.version+' · '+kit.description+' 이 시스템의 인상: '+look(id).note+
      ' 스튜디오가 이 인상에 맞는 버튼·카드·입력란·칩의 모양, 그림자와 움직임을 mo- 클래스에 넣어 줍니다. 완성 화면의 인상에 맞춰 카드의 모서리와 그림자를 바꾸려면 :root에서 --mo-surface-radius, --mo-shadow, --mo-shadow-lift 값을 다시 정하세요. 전환과 눌림 효과는 그대로 두고, 직접 만드는 요소에는 var(--mo-control-radius), var(--mo-surface-radius), var(--mo-shadow), var(--mo-shadow-lift), var(--mo-ease), var(--mo-fast), var(--mo-slow)를 써서 같은 인상을 유지하세요.'+
      ' 움직임: 화면이나 주요 묶음이 나타날 때 그 컨테이너에 data-mo-motion="rise"(아래에서 올라옴), "fade", "scale"(대화상자·메뉴), "sheet"(하단 시트)를 붙이고, 도장·체크·획득처럼 결과가 눈앞에 생기는 요소에는 그 요소가 화면에 나타나는 순간에 data-mo-motion="stamp"(위에서 쾅 찍힘, 살짝 기울어 멈춤)나 "pop"(톡 튀어나옴)을 붙이고, 카드나 행이 차례로 나타나는 목록에는 부모에 data-mo-motion="stagger"를 붙이세요. 화면을 바꾸거나 항목을 새로 그릴 때마다 다시 재생되도록 해당 요소를 새로 표시하세요. 움직임은 화면 전환, 목록 등장, 저장·완료 같은 결과 확인에 쓰고 장식만을 위한 반복 애니메이션은 넣지 마세요. 직접 쓰는 애니메이션은 transform과 opacity만 바꾸고 prefers-reduced-motion: reduce에서 끄세요.'+
      ' 연출 고르기: 사용자가 요청하지 않아도 기능마다 핵심 행동의 결과에 연출을 하나씩 정하세요. 같은 종류의 널리 쓰이는 앱이 그 순간을 어떻게 보여 주는지 떠올려 다음에서 고릅니다. 적립·도장·출석 확인은 "stamp". 할 일·습관 체크는 체크 표시 SVG를 감싼 요소에 "draw"(선이 그려짐, 각 path에 pathLength="1")를 붙이고 제목에 줄을 긋습니다. 좋아요·찜·담기와 배지 숫자 증가는 "pop". 목표 달성·쿠폰 교환·마지막 단계 완료처럼 드문 성취는 "celebrate"(작은 색 조각이 퍼짐, 한 번만). 진행률·목표 막대의 채워진 부분은 "fill", 함께 보이는 숫자는 이전 값에서 새 값까지 짧게 올라가게 합니다. 다음 화면이나 상세로 들어갈 때는 "slide", 새로 추가된 행은 "rise", 목록의 첫 등장은 "stagger", 입력 오류와 실패는 "shake"와 안내 문구입니다. 한 행동에는 연출 하나만 쓰고, 탭 전환이나 입력처럼 자주 반복되는 조작에는 "celebrate"를 쓰지 마세요. 연출은 방금 바뀐 요소 하나에만 재생하고, 화면을 다시 그릴 때 이미 있던 요소까지 다시 움직이지 않게 하세요.'+
      ' 기본 토큰 '+JSON.stringify(kit.runtimeTokens)+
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
`+lookCSS(kit.id);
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
