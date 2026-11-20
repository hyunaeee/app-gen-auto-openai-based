(() => {
  'use strict';

  const roles = [
    ['haru','기획자','기획','#b9a1eb','원하는 서비스를 핵심 기능과 사용자 요구로 정리합니다.'],
    ['naru','UX 설계자','UX 설계','#84c9ce','사용자가 목적에 도달하는 동선과 화면 구조를 설계합니다.'],
    ['doyun','프로덕트 오너','PO','#e7ae78','요구 명세와 구현 결과를 대조해 수정 우선순위를 정합니다.'],
    ['bora','UI 디자이너','UI 디자인','#df9bb5','키컬러와 레이아웃을 비교해 다섯 가지 디자인 시안을 만듭니다.'],
    ['eden','출시 매니저','출시','#9bcea9','최종 검수와 운영 계정 인계, 배포 패키지를 준비합니다.'],
    ['sion','테크 리드','테크 리드','#9ba9e8','구현 범위와 기술 의존성을 검토하고 작업 순서를 정합니다.'],
    ['rumi','프론트엔드 개발자','프론트엔드','#ffa687','와이어프레임을 입력에 반응하는 화면으로 구현합니다.'],
    ['taeo','백엔드 개발자','백엔드','#8bb8de','인증과 외부 서비스에 필요한 데이터 흐름을 검토합니다.'],
    ['danbi','QA 엔지니어','QA','#eac887','핵심 사용자 과업을 재현하고 기대한 결과와 비교합니다.'],
    ['sol','보안 엔지니어','보안','#9dc3b5','권한, 사용자 입력, 데이터 전송을 점검합니다.'],
    ['onyu','접근성 담당','접근성','#d2b5e5','키보드 탐색과 레이블, 작은 화면에서의 조작을 확인합니다.'],
    ['roy','모바일 개발자','모바일','#87bdda','모바일 전환과 터치 동작, 실기기 확인 사항을 검토합니다.'],
    ['moa','비주얼·모션 디자이너','비주얼·모션','#e7a4a5','이미지와 영상의 구도, 시각 효과, 움직임을 설계합니다.'],
    ['gaon','운영 엔지니어','서비스 운영','#a8bd89','배포 환경과 운영에 필요한 접근 권한을 점검합니다.'],
    ['haesol','데이터 분석가','데이터 분석','#9dace2','서비스에 필요한 지표와 집계 기준을 정의합니다.']
  ];
  const members = Object.freeze(roles.map(([id,role,label,color,action],index) =>
    Object.freeze({id,index,role,label,name:role,color,action})));
  const englishRoles=[
    ['Product planner','Planning','Turns your brief into a feature list and clear user requirements.'],
    ['UX designer','UX design','Maps out the screens and the paths people take between them.'],
    ['Product owner','Product','Checks the implementation against the requirements and prioritizes fixes.'],
    ['UI designer','UI design','Compares colors and layouts across five visual directions.'],
    ['Release manager','Release','Reviews the final package and prepares the handoff for publishing.'],
    ['Technical lead','Tech lead','Defines the implementation scope, dependencies and order of work.'],
    ['Frontend developer','Frontend','Builds interfaces that respond to input.'],
    ['Backend developer','Backend','Reviews how authentication and external services handle data.'],
    ['QA engineer','QA','Tests the main user tasks and compares the results with expectations.'],
    ['Security engineer','Security','Checks permissions, user input and the transfer of data.'],
    ['Accessibility specialist','Accessibility','Checks keyboard navigation, labels and small-screen usability.'],
    ['Mobile developer','Mobile','Checks mobile layouts, touch controls and device-testing requirements.'],
    ['Visual and motion designer','Visual & motion','Plans compositions, effects and movement for images and video.'],
    ['Operations engineer','Operations','Reviews deployment settings and the credentials needed to run the service.'],
    ['Data analyst','Analytics','Defines the metrics and how the service will measure them.']
  ];
  function localized(index){
    const person=members[index]||members[0];
    if(window.OfficeLocale?.lang!=='en')return person;
    const [role,label,action]=englishRoles[person.index];
    return {...person,role,name:role,label,action};
  }
  // The atlas follows the stable member order above. Tiles include transparent padding at the feet.
  const tileWidth = 38, tileHeight = 36, columns = 5;
  const sheetWidth = columns * tileWidth, sheetHeight = Math.ceil(members.length / columns) * tileHeight;

  function avatar(idOrIndex,options=false) {
    const id = idOrIndex === 'roi' ? 'roy' : idOrIndex;
    const member = (Number.isInteger(id) ? members[id] : members.find(person=>person.id === id)) || members[0];
    const full = options === true || options?.full === true;
    const x = (member.index % columns) * tileWidth + (full ? 0 : 1);
    const y = Math.floor(member.index / columns) * tileHeight + (full ? 0 : 1);
    const width = full ? tileWidth : 36, height = full ? tileHeight : 25;
    const picture = '<svg width="'+width+'" height="'+height+'" overflow="hidden"><image href="/assets/team-handset.png" x="'+(-x)+'" y="'+(-y)+'" width="'+sheetWidth+'" height="'+sheetHeight+'"/></svg>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" class="cast-avatar '+(full?'cast-full':'cast-portrait')+'" preserveAspectRatio="'+(full?'xMidYMax':'xMidYMid')+' meet" aria-hidden="true" focusable="false"><g class="cast-body">'+picture+'</g></svg>';
  }
  window.OfficeCast=Object.freeze({members,avatar,localized});

  const stage=document.querySelector('[data-cast-stage]');
  if(!stage)return;
  const roster=stage.querySelector('.cast-roster'),figure=stage.querySelector('.spotlight-actor');
  const title=stage.querySelector('[data-cast-role], .spotlight-name'),category=stage.querySelector('.spotlight-role');
  const action=stage.querySelector('.spotlight-action'),toggle=stage.querySelector('.motion-toggle');
  if(!roster||!figure)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let selected=0,animated=!motion.matches,timer;
  const interval=8000;
  const icons={pause:'<path d="M5 3.5v9M10 3.5v9"/>',play:'<path d="m5 3 7 5-7 5z"/>'};
  const t=window.OfficeLocale.t;
  roster.innerHTML=members.map(m=>'<button type="button" role="radio" aria-checked="false" data-member="'+m.index+'" tabindex="-1"><i style="--shirt:'+m.color+'">'+avatar(m.index)+'</i><span></span></button>').join('');
  function labelRoster(){
    for(const button of roster.querySelectorAll('button')){
      const person=localized(Number(button.dataset.member));
      button.setAttribute('aria-label',person.role);button.title=person.role;
      button.querySelector('span').textContent=person.label;
    }
  }
  for(const walker of stage.querySelectorAll('[data-walker]'))walker.innerHTML=avatar(Number(walker.dataset.walker),true);
  function show(index){
    selected=(index+members.length)%members.length;
    const person=localized(selected);
    figure.innerHTML=avatar(selected,true);
    if(title)title.textContent=person.role;
    if(category&&category!==title)category.textContent=selected<5?t('단계 책임자','Stage lead'):t('전문 직무','Specialist');
    if(action)action.textContent=person.action;
    stage.style.setProperty('--member-color',person.color);
    roster.querySelectorAll('[role=radio]').forEach((button,i)=>{
      button.setAttribute('aria-checked',String(i===selected));button.tabIndex=i===selected?0:-1;
    });
  }
  function setTimer() {
    clearTimeout(timer);
    if (!animated || document.hidden || stage.matches(':hover') || stage.contains(document.activeElement)) return;
    timer=setTimeout(()=>{show(selected+1);setTimer();},interval);
  }
  function applyMotion(value) {
    animated=value;
    stage.dataset.motion=animated?'on':'off';
    if (!toggle) {setTimer();return;}
    toggle.setAttribute('aria-pressed',String(animated));
    toggle.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">'+icons[animated?'pause':'play']+'</svg><span>'+t('움직임','Animation')+'</span>';
    toggle.setAttribute('aria-label',t('캐릭터 동작과 자동 전환','Animate characters and rotate roles'));
    toggle.setAttribute('title',animated?t('캐릭터 동작과 자동 전환 멈추기','Pause animation and role rotation'):t('캐릭터 동작과 자동 전환 시작','Play animation and rotate roles'));
    setTimer();
  }
  toggle?.addEventListener('click',()=>applyMotion(!animated));
  roster.addEventListener('click',e=>{const b=e.target.closest('[data-member]');if(b){show(Number(b.dataset.member));setTimer();}});
  roster.addEventListener('keydown',e=>{
    const keys={ArrowRight:selected+1,ArrowLeft:selected-1,ArrowDown:selected+1,ArrowUp:selected-1,Home:0,End:members.length-1};
    if(!Object.hasOwn(keys,e.key))return;
    e.preventDefault();show(keys[e.key]);roster.querySelector('[aria-checked="true"]').focus();setTimer();
  });
  stage.addEventListener('mouseenter',setTimer);
  stage.addEventListener('mouseleave',setTimer);
  stage.addEventListener('focusin',setTimer);
  stage.addEventListener('focusout',()=>queueMicrotask(setTimer));
  document.addEventListener('visibilitychange',setTimer);
  motion.addEventListener('change',e=>applyMotion(!e.matches));
  window.addEventListener('mo-languagechange',()=>{labelRoster();show(selected);applyMotion(animated);});
  labelRoster();show(0);applyMotion(animated);
})();
