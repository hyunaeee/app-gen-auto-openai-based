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
    const en=lang==='en',locale=en?'en':'ko',art='/assets/workflow-crew-'+locale;
    const title=en?'Meet the production team':'그림으로 보는 제작 과정';
    const imageLabel=en?'Open original image':'원본 이미지 보기';
    const alt=en?'Six characters at work. 1. Describe the idea and audience. 2. Plan features, screens and sample data. 3. Build a clickable wireframe. 4. Test the features and data handling. 5. Choose the grid and colors and add the artwork. 6. Check and package the app and its source.':'제작팀 여섯 명이 맡은 일. 1. 아이디어와 사용할 사람을 정합니다. 2. 기능, 화면, 테스트할 예시를 기획합니다. 3. 눌러 볼 수 있는 와이어프레임을 만듭니다. 4. 기능과 데이터 처리를 점검합니다. 5. 그리드와 색을 정하고 그림을 앱에 넣습니다. 6. 마지막으로 점검한 뒤 앱과 소스를 묶습니다.';
    function original(mobile){
      return '<a class="mo-flow-full-'+(mobile?'mobile':'desktop')+'" href="'+art+(mobile?'-mobile':'')+'.webp" target="_blank" rel="noopener noreferrer" data-flow-action="'+(mobile?'image-mobile':'image')+'">'+imageLabel+' ↗</a>';
    }
    return '<details class="mo-flow-guide" data-flow-guide data-workflow-disclosure="flowchart"><summary><strong>'+title+'</strong><span>'+
      (en?'From the first request to the release package':'첫 요청부터 출시 패키지까지')+'</span></summary><div class="mo-flow-body">'+
      '<div class="mo-flow-picture"><div class="mo-flow-tools"><label><input type="checkbox" data-flow-zoom> '+(en?'Enlarge labels':'글자 크게')+'</label>'+
      original(false)+original(true)+'</div>'+
      '<div class="mo-flow-scroll" data-flow-scroll tabindex="0" role="region" aria-label="'+(en?'Illustrated production guide':'그림으로 보는 제작 과정')+'">'+
      '<picture><source media="(max-width:700px)" srcset="'+art+'-mobile.webp" width="744" height="1688"><img loading="lazy" decoding="async" src="'+art+'.webp" width="2160" height="1332" alt="'+alt+'"></picture></div></div>'+
      '<dl><div><dt>'+(en?'Guided':'질문하며 진행')+'</dt><dd>'+(en?'Answer the planning questions, review the wireframe and choose a design.':'기획 질문에 답하고 와이어프레임을 확인한 뒤 디자인을 고릅니다.')+'</dd></div>'+
      '<div><dt>'+(en?'Automatic':'알아서 진행')+'</dt><dd>'+(en?'The team uses your first request to choose the features, layout and design.':'제작팀이 첫 요청을 읽고 기능과 화면 구성, 디자인을 정합니다.')+'</dd></div>'+
      '<div><dt>'+(en?'Design and artwork':'디자인과 그림')+'</dt><dd>'+(en?'Your chosen image model creates the artwork once the grid, keylines and colors are set. You may need to connect your account or approve generation.':'그리드와 키라인, 색을 정한 뒤 선택한 이미지 모델로 그림을 만듭니다. 이때 계정 연결이나 생성 승인이 필요할 수 있어요.')+'</dd></div>'+
      '<div><dt>'+(en?'Checks and repairs':'검수와 수정')+'</dt><dd>'+(en?'The team tests the app, fixes issues and runs the checks again before packaging.':'앱을 실행해 기능과 보안을 점검합니다. 문제가 있으면 고쳐서 다시 확인한 뒤 배포 파일을 묶습니다.')+'</dd></div></dl>'+
      '<a class="mo-flow-source" href="/assets/workflow-'+locale+'.mmd" download="me-owner-workflow-'+locale+'.mmd" data-flow-action="source">'+(en?'Technical source (.mmd)':'기술 원본 받기 (.mmd)')+'</a></div></details>';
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
    const focus={zoom,scroll:scroller,summary:guide.querySelector('summary')};
    const action=Array.from(guide.querySelectorAll('[data-flow-action]')).find(link=>link.dataset.flowAction===state.focus);
    (focus[state.focus]||action)?.focus({preventScroll:true});
  }
  globalThis.OfficeWorkflowGuide=Object.freeze({render,capture,restore,openLinked});
})();
