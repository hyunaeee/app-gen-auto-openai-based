(() => {
  'use strict';

  const stages = [
    ['기획', 'Plan', 'plan'], ['와이어프레임', 'Wireframe', 'wireframe'],
    ['기능 검수', 'Validation', 'review'], ['디자인', 'Design', 'design'], ['출시 준비', 'Release', 'release']
  ];
  const states = {
    working: ['시작', 'Started'], done: ['완료', 'Completed'],
    failed: ['확인 필요', 'Needs attention'], waiting: ['대기', 'Waiting']
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const stageOf = value => Number.isInteger(value) && value >= 0 && value < stages.length ? value : null;
  const formatters = ['ko-KR', 'en-US'].map(locale => new Intl.DateTimeFormat(locale, {
    month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'
  }));

  function stageButton(stage, label, current) {
    if (stage === null || stage > current) return '';
    return '<button class="wf-stage-link" type="button" data-act="step" data-workflow-stage="'+stage+'">'+
      escape(label)+'<span aria-hidden="true">↗</span></button>';
  }

  function resources(items, label, key) {
    const seen = new Set();
    const links = [];
    for (const item of items) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      let url;
      try { url = new URL(item.url); } catch {}
      const title = escape(item.name || item.id);
      links.push('<li>'+(url?.protocol === 'https:' ? '<a href="'+escape(url.href)+'" target="_blank" rel="noopener noreferrer">'+title+'</a>' : title)+'</li>');
    }
    if (!links.length) return '';
    return '<details class="wf-resources" data-workflow-disclosure="'+escape(key)+'"><summary>'+label+' <span>'+links.length+'</span></summary><ul>'+links.join('')+'</ul></details>';
  }

  function storageView(storage, en) {
    if (!storage) return '';
    const states = {saved:en?'Saved':'저장됨',pending:en?'Pending':'저장 대기',off:en?'Off':'꺼짐',unavailable:en?'Unavailable':'연결 불가'};
    const cloud = {
      saved:en?'Site backup saved':'사이트 백업 완료',pending:en?'Site backup pending':'사이트 백업 대기',
      off:en?'Site backup off':'사이트 백업 꺼짐',unavailable:en?'Site backup unavailable':'사이트 백업 연결 불가'
    };
    const list = [['browser', en?'This browser':'이 브라우저'], ['pc', en?'Personal launcher':'개인 실행기'], ['cloud', en?'Site backup':'사이트 백업']];
    return '<details class="wf-storage" data-workflow-disclosure="storage"><summary>'+escape(cloud[storage.cloud] || (en?'Check storage':'저장 상태 확인'))+'</summary><dl>'+
      list.map(([key, label])=>'<div><dt>'+label+'</dt><dd>'+escape(states[storage[key]] || (en?'Checking':'확인 중'))+'</dd></div>').join('')+'</dl></details>';
  }

  function snapshot(row, current, en) {
    const art = row.artifact, stage = stageOf(row.stage);
    if (!art || stage === null) return '';
    const colors = (Array.isArray(art.colors)?art.colors:[]).filter(c=>typeof c==='string' && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(c));
    const labels = Array.isArray(art.screens) ? art.screens : [];
    const componentNames=Array.isArray(art.components)?art.components:[];
    let summary=art.summary;
    if (summary===labels.join(' · ')) summary='';
    if (summary && art.type==='checks') summary=(en?'Checks passed · ':'통과한 검사 · ')+summary;
    return '<aside class="wf-output" aria-label="'+(en?'Latest output':'최근 결과물')+'"><div class="wf-output-head"><img src="/assets/mo-stage-'+
      stages[stage][2]+'.png" alt="" width="36" height="36"><div><small>'+(en?'Latest output':'최근 결과물')+' · '+stages[stage][en?1:0]+'</small><h3>'+escape(art.name || stages[stage][en?1:0])+
      '</h3></div></div>'+(summary?'<p>'+escape(summary)+'</p>':'')+
      (labels.length?'<ul class="wf-screen-tags">'+labels.slice(0,3).map(v=>'<li>'+escape(v)+'</li>').join('')+
        (labels.length>3?'<li>+'+(labels.length-3)+'</li>':'')+'</ul>':'')+
      (componentNames.length?'<p>'+(en?'Components':'화면 구성')+' · '+escape(componentNames.join(', '))+'</p>':'')+
      (colors.length?'<ul class="wf-swatches" aria-label="'+(en?'Project colors':'프로젝트 색상')+'">'+colors.slice(0,6).map(c=>'<li><i aria-hidden="true" style="background:'+c+'"></i>'+escape(c)+'</li>').join('')+'</ul>':'')+
      stageButton(stage, en?'Open '+stages[stage][1]:stages[stage][0]+' 보기',current)+'</aside>';
  }

  function artworkProgress(p,en) {
    if(p.visualAssetsVersion!==1||p.uiMockOrder==='image-first')return '';
    const slots=globalThis.OfficeProjectVisuals?.inventory(p);
    const design=slots&&globalThis.OfficeEngine?.chosenDesign(p);
    const ready=design?slots.map(slot=>globalThis.OfficeProjectVisuals.matchingFile(p,slot,design)).filter(Boolean):[];
    const waiting=en?'Pending':'대기';
    const cells=[];
    function cell(title,value,done){
      cells.push('<li'+(done?' data-ready':'')+'><b>'+escape(title)+'</b><span>'+escape(value)+'</span></li>');
    }
    cell(en?'Design rules':'디자인 규칙',p.stage>=3&&design?design.name:waiting,p.stage>=3&&!!design);
    if(p.automaticUIMock||p.uiMockReference)cell(en?'First screen':'첫 화면 시안',p.uiMockReference?(en?'Saved':'저장됨'):waiting,!!p.uiMockReference);
    cell(en?'Screen artwork':'화면별 이미지',slots?slots.length?(en?ready.length+' / '+slots.length+' saved':ready.length+' / '+slots.length+'장 저장'):(en?'None planned':'필요한 그림 없음'):(en?'Planning':'기획 대기'),!!slots&&ready.length===slots.length);
    cell(en?'App implementation':'앱 구현',p.generatedHtml&&p.generatedHtml!==p.prototypeHtml?(en?'Built':'구현됨'):waiting,!!p.generatedHtml&&p.generatedHtml!==p.prototypeHtml);
    cell(en?'Release checks':'출시 검수',p.stage>=5?(en?'Complete':'완료'):p.stage===4?(en?'In review':'검수 단계'):waiting,p.stage>=5);
    const thumbs=ready.slice(-3).map(file=>'<img src="'+file.dataUrl+'" alt="'+escape(file.alt)+'" width="38" height="38">').join('');
    return '<div class="wf-artwork" data-artwork-progress><div><h3>'+(en?'Rules-first design':'규칙 먼저 디자인')+'</h3>'+thumbs+'</div><ol>'+cells.join('')+'</ol></div>';
  }

  // Reviews run to several hundred characters. Show the opening and keep the rest one click away.
  function longText(detail, id, en) {
    if (!detail) return '';
    const text = String(detail);
    if (text.length <= 120) return '<p>'+escape(text)+'</p>';
    const cut = text.slice(0,90), stop = Math.max(cut.lastIndexOf('. '),cut.lastIndexOf(', '),cut.lastIndexOf(' '));
    return '<details class="wf-detail" data-workflow-disclosure="detail-'+escape(id)+'"><summary>'+escape(text.slice(0,stop>40?stop:90).trim())+'… <span>'+
      (en?'more':'더 보기')+'</span></summary><p>'+escape(text)+'</p></details>';
  }

  function render(p, {lang='ko', busy='', storage}={}) {
    const en = lang==='en', li = en?1:0;
    const events = globalThis.OfficeWorkflowHistory.events(p).slice().reverse().sort((a,b)=>(b.endedAt||b.at)-(a.endedAt||a.at));
    const lastOutput = events.find(row=>row.artifact && stageOf(row.stage) !== null);
    const current = Math.min(4,Math.max(0,Number(p.stage)||0));
    const skills = globalThis.OfficeStageSkills;
    const state = p.stage>=5 ? (en?'Completed':'제작 완료') : p.error ? (en?'Needs attention':'확인 필요') :
      busy ? (en?'In progress':'작업 중') : p.paused ? (en?'Paused':'일시정지') :
        p.mode==='guided' ? (en?'Awaiting input':'선택 대기') : (en?'Awaiting next step':'제작 대기');
    const list = events.map(row=>{
      const stage=stageOf(row.stage), date = row.at ? new Date(row.endedAt || row.at) : null;
      const state = Object.hasOwn(states,row.state) ? row.state : 'waiting';
      const timestamp = date && Number.isFinite(date.getTime()) ?
        '<time datetime="'+date.toISOString()+'">'+escape(formatters[li].format(date))+'</time>' : '';
      const methods = skills && Array.isArray(row.appliedSkills) ? row.appliedSkills.map(id=>skills.get(id)).filter(Boolean) : [];
      return '<li class="wf-event" data-workflow-event="'+escape(row.id)+'" data-state="'+state+'">'+
        '<div class="wf-event-meta">'+(stage!==null?'<span>'+stages[stage][li]+'</span>':'')+'<b>'+states[state][li]+'</b>'+timestamp+'</div>'+
        '<strong>'+escape(row.title)+'</strong>'+longText(row.detail,row.id,en)+
        (row.artifact && row !== lastOutput && stage!==null ? stageButton(stage, en?'Open '+stages[stage][li]:stages[stage][li]+' 보기',current):'')+
        (row.usedUIMockReference===true?'<p>'+(en?'Attached UI reference sent to the implementation model':'첨부한 UI 시안을 제작 모델에 전달함')+'</p>':'')+
        resources(methods,en?'Applied skills':'사용한 스킬',row.id)+'</li>';
    }).join('');
    const pendingSkills = p.stage<5 && skills && !events.some(row=>row.stage===current && row.appliedSkills?.length) ?
      resources(skills.forStage(current),en?'Skills for this stage':'이 단계에서 사용할 스킬','planned-'+current) : '';
    return '<section class="wf-panel" data-workflow-history data-workflow-project="'+escape(p.id)+'" aria-label="'+(en?'Production activity':'제작 과정')+'">'+
      '<header class="wf-heading"><h2>'+(en?'Production activity':'제작 과정')+'</h2><span class="wf-state"'+
      (busy&&!p.error&&p.stage<5?' data-running':'')+' role="status">'+state+'</span>'+storageView(storage,en)+'</header>'+
      (busy?'<p class="wf-working" aria-live="polite">'+escape(busy)+'</p>':'')+artworkProgress(p,en)+globalThis.OfficeWorkflowGuide.render(en?'en':'ko')+
      '<details class="wf-log" data-workflow-disclosure="log"><summary>'+(en?'Activity log':'제작 기록')+' <span>'+events.length+'</span>'+
      (events[0]?'<small>'+escape(events[0].title)+'</small>':'')+'</summary>'+
      '<div class="wf-content">'+(list?'<ol class="wf-entries" tabindex="0" aria-label="'+(en?'Activity, newest first':'최신순 제작 기록')+'">'+list+'</ol>':
      '<p class="wf-empty">'+(en?'The first activity will appear when planning starts.':'기획이 시작되면 첫 작업이 여기에 표시됩니다.')+'</p>')+
      (lastOutput?snapshot(lastOutput,current,en):'')+'</div></details>'+pendingSkills+
      (p.stage>=3 && p.prototypeHtml && p.generatedHtml && p.prototypeHtml!==p.generatedHtml ?
        '<details class="wf-compare" data-workflow-disclosure="compare"><summary>'+(en?'Compare first screens · prototype and final design':'초안과 최종 디자인의 첫 화면 비교')+
        '</summary><div data-workflow-pair></div></details>' : '')+'</section>';
  }

  function updateReceipt(root, id, storage, lang) {
    const panel=root.querySelector('[data-workflow-history]');
    if (!panel || panel.dataset.workflowProject!==id || !storage) return;
    const temp=panel.ownerDocument.createElement('template');
    temp.innerHTML=storageView(storage,lang==='en');
    const next=temp.content.firstElementChild, current=panel.querySelector('.wf-storage');
    if (!current) { panel.querySelector('.wf-heading').append(next); return; }
    current.querySelector('summary').textContent=next.querySelector('summary').textContent;
    current.querySelector('dl').replaceWith(next.querySelector('dl'));
  }

  function mountComparison(root,p) {
    const detail=root.querySelector('.wf-compare');
    if (!detail) return;
    const host=detail.querySelector('[data-workflow-pair]');
    const en=globalThis.OfficeLocale?.lang==='en';
    let release;
    function draw() {
      if (!detail.open || host.childElementCount) return;
      const spec=globalThis.OfficeEngine.spec(p);
      const labels=en?['Functional prototype','Final design']:['기능 초안','최종 디자인'];
      const versions=[{...p,stage:2,generatedHtml:p.prototypeHtml},{...p,prototypeHtml:undefined}];
      const cards=versions.map((project,index)=>{
        const storedFrame=globalThis.OfficeBoard.coverFor(project,spec,null,{storedOnly:true});
        project.name=(p.name||spec.name)+' · '+labels[index];
        return {project,spec,storedFrame};
      });
      if (!cards.every(item=>item.storedFrame)) {
        const message=host.ownerDocument.createElement('p');
        message.textContent=en?'One of the saved versions has no static first screen to compare.':'저장된 버전 중 한쪽의 첫 화면을 정적으로 표시할 수 없습니다.';
        host.append(message); return;
      }
      host.innerHTML=labels.map(label=>'<figure><figcaption>'+label+'</figcaption><div class="mo-project-preview">'+
        '<div class="mo-preview-stage" aria-hidden="true" inert></div><div class="mo-preview-label" aria-hidden="true"><span class="mo-preview-kind"></span><span>'+
        (en?'Expand':'크게 보기')+'</span></div><button class="mo-preview-open" type="button" aria-label="'+label+' '+(en?'preview':'크게 보기')+
        '" aria-haspopup="dialog"></button></div></figure>').join('');
      release=globalThis.OfficeBoard.mountCovers(host,cards,'workflow-comparison-title');
    }
    detail.addEventListener('toggle',draw);
    draw();
    return ()=>{detail.removeEventListener('toggle',draw);release?.();};
  }

  // Project updates replace the workspace DOM. Keep an expanded receipt or an older
  // timeline entry visible while newly completed work is added above it.
  function capture(root,id) {
    const panel=root.querySelector('[data-workflow-history]');
    if (!panel || panel.dataset.workflowProject!==id) return null;
    const list=panel.querySelector('.wf-entries'), active=panel.ownerDocument.activeElement;
    const top=list?.getBoundingClientRect().top;
    const anchor=list?.scrollTop>0 ? [...list.children].find(el=>el.getBoundingClientRect().bottom>top) : null;
    return {
      id, flow:globalThis.OfficeWorkflowGuide.capture(panel),open:[...panel.querySelectorAll('details[open]')].map(el=>el.dataset.workflowDisclosure),
      anchor:anchor?.dataset.workflowEvent,
      offset:anchor?anchor.getBoundingClientRect().top-top:0,
      focus:active===list?'list':active?.matches('summary')?active.parentElement.closest('[data-workflow-disclosure]')?.dataset.workflowDisclosure:null
    };
  }
  function restore(root,previous) {
    if (!previous) return;
    const panel=root.querySelector('[data-workflow-history]');
    if (!panel || panel.dataset.workflowProject!==previous.id) return;
    const list=panel.querySelector('.wf-entries');
    for (const detail of panel.querySelectorAll('details')) {
      detail.open=previous.open.includes(detail.dataset.workflowDisclosure);
      if (detail.dataset.workflowDisclosure===previous.focus) detail.querySelector('summary')?.focus({preventScroll:true});
    }
    if (previous.focus==='list') list?.focus({preventScroll:true});
    globalThis.OfficeWorkflowGuide.restore(panel,previous.flow);
    if (previous.anchor && list) {
      const entry=[...list.children].find(el=>el.dataset.workflowEvent===previous.anchor);
      if (entry) list.scrollTop+=entry.getBoundingClientRect().top-list.getBoundingClientRect().top-previous.offset;
    }
  }

  globalThis.OfficeWorkflowView = Object.freeze({render,capture,restore,updateReceipt,mountComparison});
})();
