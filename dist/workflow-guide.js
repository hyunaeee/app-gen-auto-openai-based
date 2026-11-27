(() => {
  'use strict';
  let openedLink=false;
  function show(root){
    const guide=root?.querySelector('[data-flow-guide]');
    if(!guide)return false;
    guide.open=true;
    requestAnimationFrame(()=>{
      if(guide.isConnected&&guide.open){guide.scrollIntoView({block:'start'});guide.querySelector('summary').focus({preventScroll:true});}
    });
    return true;
  }
  function openLinked(root){
    if(!openedLink&&new URL(location.href).searchParams.get('guide')==='workflow')openedLink=show(root);
  }
  function render(lang='ko'){
    const en=lang==='en',asset='/assets/workflow-'+(en?'en':'ko');
    const title=en?'Production flowchart':'제작 흐름도';
    return '<details class="mo-flow-guide" data-flow-guide data-workflow-disclosure="flowchart"><summary><strong>'+title+'</strong><span>'+
      (en?'From the first request to the release package':'첫 요청부터 출시 패키지까지')+'</span></summary><div class="mo-flow-body">'+
      '<dl><div><dt>'+(en?'Guided':'질문하며 진행')+'</dt><dd>'+(en?'Answer the planning questions, approve the wireframe and choose a design.':'기획 질문에 답하고 와이어프레임을 확인한 뒤 디자인을 고릅니다.')+'</dd></div>'+
      '<div><dt>'+(en?'Automatic':'알아서 진행')+'</dt><dd>'+(en?'The team uses your first request to select the features, layout and design.':'제작팀이 첫 요청을 읽고 기능과 화면 구성, 디자인을 정합니다.')+'</dd></div>'+
      '<div><dt>'+(en?'Design and artwork':'디자인과 그림')+'</dt><dd>'+(en?'The team sets the grid, keylines and colors first. Your chosen image model then creates the mockup and artwork. If a connection or approval is missing, generation waits.':'그리드와 키라인, 색상을 정한 뒤 선택한 이미지 모델로 시안과 그림을 만듭니다. 계정 연결이나 생성 승인이 필요하면 이 단계에서 기다립니다.')+'</dd></div>'+
      '<div><dt>'+(en?'Checks and repairs':'검수와 수정')+'</dt><dd>'+(en?'The team runs the app, fixes issues found during review and checks the result again before packaging.':'앱을 실행해 기능과 보안을 점검합니다. 문제가 있으면 코드를 고쳐 다시 검사하고 배포 파일을 묶습니다.')+'</dd></div></dl>'+
      '<div class="mo-flow-picture"><div class="mo-flow-tools"><label><input type="checkbox" data-flow-zoom> '+(en?'Enlarge labels':'글자 크게')+'</label>'+
      '<a href="'+asset+'.svg" target="_blank" rel="noopener noreferrer" data-flow-action="svg">'+(en?'Open diagram in new tab':'새 탭에서 보기')+' ↗</a>'+
      '<a href="'+asset+'.mmd" download="me-owner-workflow-'+(en?'en':'ko')+'.mmd" data-flow-action="source">'+(en?'Download Mermaid source':'Mermaid 원본 받기')+'</a></div>'+
      '<div class="mo-flow-scroll" data-flow-scroll tabindex="0" role="region" aria-label="'+(en?'Scrollable production flowchart':'스크롤로 읽는 제작 흐름도')+'">'+
      '<img loading="lazy" decoding="async" src="'+asset+'.svg" alt="'+(en?'Requirements, wireframe, functional and security checks, design and release review. Issues return to implementation for repair and another check.':'요구사항 기획에서 와이어프레임, 기능·보안 검수, 디자인, 출시 검수로 이어집니다. 검사에서 발견한 문제는 구현 단계로 돌려보내 고친 뒤 다시 확인합니다.')+'"></div></div></div></details>';
  }
  function capture(root){
    const guide=root?.querySelector('[data-flow-guide]');
    if(!guide?.open)return null;
    const scroller=guide.querySelector('[data-flow-scroll]'),active=guide.ownerDocument.activeElement;
    return {zoom:guide.querySelector('[data-flow-zoom]').checked,left:scroller.scrollLeft,top:scroller.scrollTop,
      focus:active===scroller?'scroll':active?.matches('[data-flow-zoom]')?'zoom':guide.contains(active)?active.dataset.flowAction||'summary':null};
  }
  function restore(root,state){
    const guide=root?.querySelector('[data-flow-guide]');
    if(!guide||!state)return;
    guide.open=true;
    const zoom=guide.querySelector('[data-flow-zoom]'),scroller=guide.querySelector('[data-flow-scroll]'),img=scroller.querySelector('img');
    zoom.checked=state.zoom;
    const scroll=()=>{scroller.scrollLeft=state.left;scroller.scrollTop=state.top;};
    if(img.complete)scroll();else img.addEventListener('load',scroll,{once:true});
    const focus={zoom,scroll:scroller,summary:guide.querySelector('summary'),source:guide.querySelector('[data-flow-action="source"]'),svg:guide.querySelector('[data-flow-action="svg"]')};
    focus[state.focus]?.focus({preventScroll:true});
  }
  globalThis.OfficeWorkflowGuide=Object.freeze({render,capture,restore,openLinked});
})();
