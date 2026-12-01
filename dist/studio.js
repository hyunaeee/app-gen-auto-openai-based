(() => {
  'use strict';
  const E=window.OfficeEngine, C=window.OfficeConnection, T=window.OfficeTeam, theme=window.OfficeTheme, locale=window.OfficeLocale;
  const history=window.OfficeWorkflowHistory;
  const workflowStages=new WeakMap();
  const t=(ko,en)=>locale.t(ko,en);
  let selectedMember=0;
  let releaseHomePreviews,releaseBoard,releaseCandidates,releaseWorkflow;
  const roles=T.members.slice(0,5).map(member=>member.title);
  const stages=['요구사항 기획','와이어프레임','기능·보안 검수','디자인 스튜디오','출시 준비'];
  const short=['기획','와이어프레임','기능 검수','디자인','출시'];
  const colors=['#b5a0fb','#79cdd4','#edb277','#db96b1','#97cba5'];
  const labels={web:'웹 서비스',ios:'iOS 앱',android:'Android 앱'};
  const paths={home:'<path d="m3 11 9-8 9 8v9h-6v-6H9v6H3z"/>',folder:'<path d="M3 6h6l2 3h10v10H3z"/>',team:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m1-14a3 3 0 0 1 0 6m2 2q3 1 3 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',log:'<path d="M4 6h16M4 12h12M4 18h15"/>',box:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 5v9l9 5 9-5V8m-9 5v9"/>',screen:'<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8m-4-3v3"/>',spark:'<path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',chat:'<path d="M3 4h18v13H9l-6 4z"/>',check:'<path d="m4 12 5 5L20 6"/>',logout:'<path d="M10 4H4v16h6m4-14 6 6-6 6m-7-6h13"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',pause:'<path d="M8 4v16M16 4v16"/>',play:'<path d="m6 3 14 9-14 9z"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',close:'<path d="m5 5 14 14M5 19 19 5"/>'};
  const icon=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||'')+'</svg>';
  const h=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  const col=v=>/^#[a-f0-9]{3,8}$/i.test(v)?v:'#a899e6';
  const http=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
  const btn=(action,text,cls='quiet',extra='')=>'<button type="button" class="'+cls+'" data-act="'+action+'" '+extra+'>'+text+'</button>';
  const badge=(s,c='')=>'<span class="badge '+c+'">'+h(s)+'</span>';
  const root=document.getElementById('shell');
  let projects=[], view='home', currentId='', focused=null, mode='auto', target='infer', draft='', paused=false, navOpen=false, loading=true, toastTimer;
  let draftColors=null;
  let draftType='auto';
  const production=p=>p?.projectType==='fullstack'||p?.projectType==='agent';
  const visualProviders=new Map();
  const visuals=globalThis.OfficeProjectVisuals;
  let figmaCallback=window.OfficeFigmaAccount?.callbackResult();
  const imageWork=new Set();
  // A manual device run belongs to this tab and this exact phase, source and plan.
  let androidRun=null;
  const project=()=>projects.find(p=>p.id===currentId);
  function say(msg){const t=document.getElementById('toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('on'),3600);}
  // Projects build side by side. Each one being built has an entry holding the line that says what it is doing now.
  // The launcher runs two jobs at a time, so a third project waits in `held` and starts when a place opens.
  const runs=new Map(), held=[], runLimit=2;
  const working=p=>runs.has(p?.id), doing=p=>runs.get(p?.id)||'';
  const shortName=p=>{const name=String(p.name||p.brief||'').trim();return name.length>24?name.slice(0,24)+'…':name;};
  const needsCare=p=>!working(p)&&((p.error&&!oldAnswerWarning(p))||window.OfficeStageEdits.failed(p));
  // One line on the home screen: what is building, what waits, and a way straight into a project that stopped.
  function runSummary(){
    const building=projects.filter(working).length, waiting=held.length, stuck=projects.filter(needsCare);
    if(!building&&!waiting&&!stuck.length)return '';
    const parts=[];
    if(building)parts.push(t('제작 중 '+building+'개','Building '+building));
    if(waiting)parts.push(t('시작 대기 '+waiting+'개','Waiting '+waiting));
    if(stuck.length)parts.push(t('확인 필요 '+stuck.length+'개','Needs attention '+stuck.length)+' '+btn('open',t('「'+h(shortName(stuck[0]))+'」 열기','Open “'+h(shortName(stuck[0]))+'”'),'text-btn','data-id="'+h(stuck[0].id)+'"'));
    return '<small class="mo-mode-help mo-run-summary" role="status">'+parts.join(' · ')+'</small>';
  }
  function unhold(p){const i=held.indexOf(p.id);if(i>=0)held.splice(i,1);}
  function hold(p){
    if(!held.includes(p.id))held.push(p.id);
    say(t('지금 '+runLimit+'개를 함께 만들고 있어요. 「'+shortName(p)+'」은 자리가 나면 자동으로 시작합니다.','Two projects are building. “'+shortName(p)+'” starts when a place opens.'));
    render();
  }
  function startHeld(){
    for(const id of [...held]){
      if(runs.size>=runLimit)return;
      const next=projects.find(p=>p.id===id);
      unhold({id});
      if(next&&!next.paused&&!next.error)void execute(next).catch(e=>say(e.message));
    }
  }
  // Tells the owner how a build ended when they are looking at something else, so a stopped project is not left behind.
  function tellOutcome(p){
    const watching=view==='project'&&project()===p&&!document.hidden, name=shortName(p);
    if(!needsCare(p)){
      if(p.stage===5&&!watching)say(t('「'+name+'」 출시 준비가 끝났습니다.','“'+name+'” is ready for release.'));
      return;
    }
    const failedEdit=p.stageRequests?.find(row=>row.state==='failed');
    const stage=stages[failedEdit?.stage??Math.min(p.stage,4)];
    if(!watching)say(t('「'+name+'」 제작이 '+stage+' 단계에서 멈췄습니다. 내 프로젝트에서 열어 확인해 주세요.','“'+name+'” stopped at '+stage+'. Open it from My projects.'));
    if(!watching&&C.workspace?.subject)void window.OfficeNotifications?.stopped?.({subject:C.workspace.subject,id:p.id,name:p.name,stage}).catch(()=>{});
  }
  function announce(msg){document.getElementById('announcer').textContent=msg;}
  const time=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false});
  const date=value=>new Date(value).toLocaleDateString(locale.lang==='en'?'en-US':'ko-KR',{month:'short',day:'numeric'});
  const avatar=(i,full=false)=>window.OfficeCast.avatar(i,full);
  let changes;
  const storage = new window.OfficeProjectVault(C.api,say,id=>{
    changes?.postMessage(id);
    if(storage.needsMerge.has(id)&&!runs.has(id))scheduleRefresh();
  },id=>window.OfficeWorkflowView?.updateReceipt?.(root,id,storage.status(id),locale.lang));
  let refreshWork, rerunRefresh=false;
  function refreshProjects(){
    if(loading)return;
    if(refreshWork){rerunRefresh=true;return refreshWork;}
    const skip=id=>runs.has(id) || imageWork.has(id) || (id===currentId && (designWrites.has(project())||document.activeElement?.matches('[data-custom], #destination, [data-figma-url]')));
    refreshWork=(async()=>{
      do {
        rerunRefresh=false;
        const priorNotice=storage.notice;
        await storage.sync(skip);
        const latest=await storage.load(projects,skip);
        if(latest.length!==projects.length || latest.some(p=>!projects.includes(p))){
          projects=latest;
          if(view==='missing')route();
          else if(view==='project'){paused=Boolean(project()?.paused);render();}
          else if(!document.activeElement?.matches('input, textarea, select'))render();
        }
        else if(view==='library' && storage.notice!==priorNotice)render();
      }while(rerunRefresh);
    })().catch(e=>say(e.message)).finally(()=>{refreshWork=null;});
    return refreshWork;
  }
  let refreshTimer;
  function scheduleRefresh(){
    if(loading || document.visibilityState==='hidden')return;
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(refreshProjects,180);
  }
  window.addEventListener('focus',scheduleRefresh);
  window.addEventListener('online',scheduleRefresh);
  document.addEventListener('visibilitychange',scheduleRefresh);
  function addLog(p,title,detail){p.log||=[];p.log.push({stage:p.stage,title,detail,at:Date.now()});announce(title);}
  function getSpec(p){return E.spec(p);}
  function getQs(p){return Array.isArray(p.generatedQuestions)?p.generatedQuestions:E.questions(p);}
  const hasPlanAnswer=(p,q)=>Boolean(p.answers?.[q.id]?.trim());
  function recommendedAnswer(p,q){
    const recommendation=p.recommendations?.answers?.find(a=>a.id===q.id && q.options.includes(a.value));
    return recommendation?.value;
  }
  function oldAnswerWarning(p){
    return p.stage===0 && p.planned && p.mode==='guided' && p.error==='각 기획 질문에 답을 선택하거나 직접 입력해 주세요.';
  }
  function planningButton(p){
    return getQs(p).some(q=>!hasPlanAnswer(p,q))?t('그대로 기획하기','Continue with this plan'):t('기획 확정','Approve plan');
  }
  function answerProgress(p,questions){
    const answered=questions.filter(q=>hasPlanAnswer(p,q)).length;
    return t(questions.length+'개 중 '+answered+'개 답변',answered+' of '+questions.length+' answered');
  }
  function planningQuestions(p,editable){
    const questions=getQs(p);
    if(p.mode!=='guided'||!questions.length)return '';
    const help=editable?t('바꾸고 싶은 항목만 답하세요. 빈 질문은 표시된 추천안을 적용하고, 추천이 없으면 현재 기획을 따릅니다.','Answer only what you want to change. Unanswered questions use the marked suggestion or keep the current plan.'):'';
    const fields=questions.map((q,i)=>{
      const answer=p.answers?.[q.id]||'',suggested=recommendedAnswer(p,q);
      if(!editable){
        return '<div class="plan-saved-answer"><strong>'+h(q.label)+'</strong><p>'+h(answer||t('기획 초안 유지','Kept the draft plan'))+'</p></div>';
      }
      const options=q.options.map(o=>{
        const selected=answer===o;
        const label=h(o)+(o===suggested?' <small class="plan-suggested">'+t('추천','Suggested')+'</small>':'');
        return btn('answer',label,'option '+(selected?'chosen':''),'data-q="'+i+'" data-option="'+h(o)+'" aria-label="'+h(o)+'"'+(o===suggested?' aria-description="'+t('추천 답변','Suggested answer')+'"':'')+' aria-pressed="'+selected+'"');
      }).join('');
      return '<fieldset><legend><span class="plan-question-number">'+String(i+1).padStart(2,'0')+'</span>'+h(q.label)+'</legend><div class="options">'+options+'</div>'+
        '<label class="plan-answer-label" for="plan-answer-'+i+'">'+t('직접 입력','Write your own')+'</label><input id="plan-answer-'+i+'" maxlength="300" data-custom="'+i+'" aria-label="'+h(q.label+' · '+t('직접 입력','Write your own'))+'" value="'+h(q.options.includes(answer)?'':answer)+'"></fieldset>';
    }).join('');
    return '<section class="questions plan-questions" aria-labelledby="plan-questions-title"><div class="plan-section-title">'+icon('chat')+'<h3 id="plan-questions-title">'+(editable?t('기획 질문','Planning questions'):t('기획 답변','Planning answers'))+'</h3>'+
      '<span class="plan-progress">'+h(answerProgress(p,questions))+'</span></div>'+(help?'<p class="plan-question-help">'+help+'</p>':'')+fields+'</section>';
  }
  function planningContent(p,editable){
    const request='<details class="plan-request"'+(p.planned?'':' open')+'><summary>'+t('최초 요청 보기','Original request')+'</summary><p>'+h(p.brief)+'</p></details>';
    if(!p.planned)return '<div class="planning-view">'+request+'</div>';
    const spec=getSpec(p);
    const summary='<section class="plan-summary"><div class="plan-section-title"><img src="/assets/mo-stage-plan.png" width="24" height="24" alt=""><h3>'+t('기획 요약','Plan overview')+'</h3></div><p>'+h(spec.description)+'</p>'+
      '<details class="plan-scope"><summary>'+t('대상 사용자와 핵심 기능','Audience and key features')+'</summary><dl><div><dt>'+t('대상 사용자','Audience')+'</dt><dd>'+h(spec.audience)+'</dd></div><div><dt>'+t('핵심 기능','Key features')+'</dt><dd><ul>'+
      spec.features.map(f=>'<li>'+h(f)+'</li>').join('')+'</ul></dd></div></dl></details></section>';
    let journey='';
    if(spec.mobileJourney?.steps?.length){
      const {steps,label}=spec.mobileJourney;
      const inputs=steps.flatMap((step,index)=>['fill','change'].includes(step.action)
        ? [h(spec.userFlow[index].trigger.label)+' · '+h(step.value)] : []);
      journey='<section class="plan-summary" data-mobile-journey><h3>'+t('에뮬레이터에서 확인할 동작','Journey to check on both devices')+'</h3><p>'+h(label)+'</p>'+
        (inputs.length?'<p>'+t('시험할 입력','Test input')+' · '+inputs.join(' / ')+'</p>':'')+
        '<p>'+t('기대 결과','Expected result')+' · '+h(steps.at(-1).value)+'</p></section>';
    }
    return '<div class="planning-view">'+summary+renderPlanningFlow(p)+journey+(globalThis.OfficeFeaturePlan?.render(spec)||'')+planningQuestions(p,editable)+request+'</div>';
  }
  function apiInput(p){
    const selected=design(p);
    if(p.mobileReviewVersion===1&&C.workspace?.mobileReviewVersion===0)throw new Error(t('모바일 동선을 검수하려면 최신 나오너 실행기를 연결해 주세요.','Connect the latest launcher to verify the mobile journey.'));
    const frame=p.figmaUrl&&p.figmaReference?.url===p.figmaUrl?p.figmaReference:null;
    if(frame&&C.workspace?.designReferenceVersion===0)throw new Error(t('선택한 Figma 프레임을 사용하려면 최신 나오너 실행기로 다시 연결해 주세요.','Reconnect with the latest MO launcher to use the selected Figma frame.'));
    return {projectId:p.id,brief:p.brief,target:p.target,mode:p.mode,selfCheckVersion:1,sitePageVersion:1,team:T.staff(p,p.stage).map(m=>({role:m.title,assignment:m.assignment})),
      ...(p.appRevision===true?{appRevision:true}:{}),
      ...(p.mobileReviewVersion===1?{mobileReviewVersion:1}:{}),
      ...(p.visualAssetsVersion===1&&C.workspace?.visualAssetsVersion===1?{visualAssetsVersion:1}:{}),
      ...(p.sampleDataVersion===1?{sampleDataVersion:1}:{}),
      ...(p.uiMockReference?{uiMockReferenceKey:p.uiMockReference.digest}:{}),
      ...(p.uiMockOrder==='image-first'?{uiMockOrder:'image-first'}:{}),
      ...(p.specialistRuns?.length?{specialistAdvice:window.OfficeSpecialists.advice(p,p.stage)}:{}),
      answers:p.answers||{},spec:p.planned?getSpec(p):undefined,designKit:selected.kitId,galleryReference:selected.galleryId,design:{...selected,wireLayout:p.wireLayout},
      ...(frame?{figmaReference:frame}:{}),
      stageRequests:window.OfficeStageEdits.applied(p.stageRequests).map(({stage,text})=>({stage,text})),
      wireLayout:p.wireLayout,html:p.generatedHtml||undefined};
  }
  function storeBuild(p,result,prototype=false){
    if(!prototype&&p.uiMockOrder==='image-first'&&p.uiMockReference){
      if(result.usedUIMockReference!==true||result.uiMockRulesDigest!==p.uiMockReference.digest)
        throw Error(t('첨부한 시안에서 읽은 규칙으로 제작했는지 확인할 수 없어요.','The build could not be matched to the rules from your attached mockup.'));
    }else if(!prototype&&C.workspace?.agentWorkflowVersion===1){
      const expected=design(p),contract=result.composition;
      // A one-page website has no first-screen candidate to match.
      if(result.sitePage!==true)
      if(contract?.version!==1||contract.layout!==expected.layout||contract.id!==expected.id)
        throw new Error(t('구현 에이전트가 선택한 후보와 다른 디자인을 반환했습니다.','The implementation agent returned a different design than the one selected.'));
    }
    p.composition=prototype?null:result.composition??null;
    p.generatedHtml=E.applyProjectKit(p,result.html);
    p.acceptanceTests=result.acceptanceTests||[];
    if(prototype){
      p.prototypeHtml=p.generatedHtml;p.prototypeAcceptanceTests=p.acceptanceTests;
      delete p.poChecks;delete p.prototypeDeviceRuns;
    }
  }
  function design(p){
    return E.chosenDesign(p);
  }
  function draftProject(){
    return {brief:draft,mode,colorMode:mode==='auto'?'topic':'neutral',...draftColors};
  }
  function targetForBrief(brief,selected){
    if(selected!=='infer')return selected;
    if(/아이폰|아이오에스|\biOS\b/i.test(brief))return 'ios';
    if(/안드로이드|android/i.test(brief))return 'android';
    if(/웹|사이트|브라우저|데스크[톱탑]|\b(?:web(?:site)?|PWA|desktop)\b/i.test(brief))return 'web';
    return /앱|어플|모바일 애플리케이션|\bapp\b/i.test(brief)?'ios':'web';
  }
  function mockProviders(){
    const w=C.workspace;
    return {codex:w?.uiMockProviderVersion===1&&w.subscriptionImageVersion===1,higgsfield:w?.uiMockProviderVersion===1&&w.higgsfieldImageAvailable===true,openai:w?.imageGenerationAvailable===true};
  }
  function mockRequest(p){
    const spec=getSpec(p),selected=design(designPreview(p));
    const first=spec.screens[0],flow=spec.userFlow?.find(row=>row.screen===first);
    const component=globalThis.OfficeScreenComponents.plan({brief:p.brief,target:p.target,spec})[0];
    const instruction=[flow?.action&&'First action — '+flow.action,p.uiMockOrder!=='image-first'&&component?.kind&&'Component — '+component.kind,...spec.features].filter(Boolean).join('\n');
    const data=window.OfficeDesignImages.prompt(p,'ui-mock',spec,selected,instruction);
    data.brief=[...new Set([p.brief,spec.description].filter(Boolean))].join('\n').slice(0,3600);
    data.layout=JSON.stringify({layout:selected.layout,font:selected.font,kit:selected.kitId,tokens:selected.tokens}).slice(0,750);
    return {...data,target:p.target,...(p.uiMockOrder==='image-first'?{order:'image-first'}:{})};
  }
  function mountUIMock(host,p){
    const budget=Math.floor((3*1024*1024-1024-new TextEncoder().encode(JSON.stringify({...p,uiMockReference:undefined})).length)*.75);
    async function update(fields){
      const save=async lock=>{
        if(!lock||working(p)||imageWork.has(p.id)||project()!==p)throw Error(t('진행 중인 작업이 끝난 뒤 다시 시도하세요.','Try again after the current operation finishes.'));
        const before=Object.fromEntries(Object.keys(fields).map(k=>[k,p[k]]));
        Object.assign(p,fields);
        try{await storage.save(p);}catch(error){Object.assign(p,before);throw error;}
      };
      if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},save);else await save(true);
    }
    window.OfficeUIMockPicker.mount(host,{
      asset:p.uiMockReference,budget,available:C.workspace?.uiMockReferenceVersion===1,
      editable:!working(p)&&!imageWork.has(p.id),
      generate:p.visualAssetsVersion===1?null:provider=>requestMockImage(p,false,provider),providers:mockProviders(),showAccount:p.visualAssetsVersion!==1,
      orderAvailable:C.workspace?.uiMockProviderVersion===1,order:p.uiMockOrder,rules:p.uiMockRules,
      onOrder:value=>update({uiMockOrder:value}),getPrompt:()=>window.OfficeUIMock.prompt(mockRequest(p)),
      onSave:async value=>{
        if(value&&!window.OfficeUIMock.valid(value))throw Error(t('시안 이미지를 열 수 없습니다.','Unable to read the reference.'));
        await update({uiMockReference:value||undefined,
          ...(p.uiMockRules?.digest!==value?.digest?{uiMockRules:undefined}:{}),...(!value?{automaticUIMock:false}:{})});
      },refresh:render
    });
  }
  function paletteLabel(p){
    if(p.colorMode==='topic')return t('주제 자동 추천','Match the topic');
    if(p.colorMode==='neutral')return t('흑백','Black and white');
    const preset=E.palettes.find(item=>item.id===p.colorPalette);
    if(preset)return t(preset.ko,preset.en);
    return p.colorPalette||p.keyColor?t('직접 선택','Custom'):t('시안 기본 조합','Design palette');
  }
  function pickProjectColors(p,save){
    theme.pick({projectName:p.name,colorMode:p.colorMode,palette:p.colorPalette||'',keyColor:p.keyColor||'',defaultColors:design(p).colors,topicPalette:E.topicPalette(p)},
      ({colorMode,palette,keyColor})=>save({colorMode,colorPalette:palette||null,keyColor:keyColor||null}));
  }
  const designPages=new Map(),designWrites=new WeakMap();
  function hasFinalDesign(p){return p.stage>3 || (p.stage===3 && p.generatedHtml && p.stageRequests?.some(row=>row.stage===3&&row.state==='applied'));}
  function designPreview(p){
    // A proposed design uses the design-stage kit selection. The installed kit in the published HTML belongs to its previous design.
    return hasFinalDesign(p)&&p.designDraft?{...p,...p.designDraft,stage:3}:p;
  }
  function canChangeDesign(p){return p.stage>=3 && !working(p) && !imageWork.has(p.id) && !window.OfficeStageEdits.pending(p);}
  async function setDesignChoice(p,fields,followCard=false){
    if(!canChangeDesign(p))return;
    const wasFocused=document.activeElement?.closest('.design[data-index]')?.dataset.index;
    const fromBoard=document.activeElement?.matches('[data-board-candidate]');
    const fromFont=document.activeElement?.matches('input[name="project-font"]');
    if(hasFinalDesign(p)){
      const draft={...p.designDraft,...fields};
      const differs=Object.keys(draft).some(key=>key==='designIndex'?design({...p,...draft}).id!==design(p).id:
        key!=='designBatch' && (draft[key]??null)!==(p[key]??null));
      p.designDraft=differs?draft:null;
    }else Object.assign(p,fields);
    const previous=designWrites.get(p);
    const save=async lock=>{
      if(!lock)throw new Error('다른 탭에서 이 프로젝트를 작업 중입니다.');
      await storage.save(p);
    };
    const write=Promise.resolve(previous).catch(()=>{}).then(()=>navigator.locks?
      navigator.locks.request('little-office-'+p.id,{ifAvailable:true},save):save(true));
    designWrites.set(p,write);
    render();
    if(fields.designIndex!=null){
      let host=root.querySelector('#project-board,.board-workspace');
      if(host?.id==='project-board'&&host.hidden)showBoard(p,3,true,true);
      host?.querySelector('[data-board-view="native"][aria-selected="false"]')?.click();
      host?.querySelector('[data-board-mode="screens"][aria-pressed="false"]')?.click();
      if(host&&followCard&&matchMedia('(max-width:999px)').matches)host.scrollIntoView({block:'start'});
    }
    if(wasFocused!=null)root.querySelector('.design[data-index="'+wasFocused+'"]')?.focus({preventScroll:true});
    else if(fromFont)root.querySelector('input[name="project-font"]:checked')?.focus({preventScroll:true});
    else if(fromBoard)root.querySelector('[data-board-candidate]')?.focus({preventScroll:true});
    try{await write;}catch(error){
      if(designWrites.get(p)===write){
        const saved=await storage.decode(await storage.read(p.id));
        for(const key of ['designIndex','designBatch','designKit','keyColor','colorPalette','colorMode','fontId','designDraft'])p[key]=saved[key];
        render();scheduleRefresh();
      }
      throw error;
    }finally{if(designWrites.get(p)===write)designWrites.delete(p);}
  }
  const destinations=[
    ['home','스튜디오 홈','Studio home','home'],['library','내 프로젝트','My projects','folder'],
    ['team','제작 팀','Studio team','team'],['kits','디자인 라이브러리','Design library','grid'],
    ['notifications','완료 알림','Notifications','clock'],['members','작업실 초대','Invite members','lock']
  ];
  const titles=Object.fromEntries(destinations.map(([,ko,en])=>[ko,en]));
  Object.assign(titles,{'프로젝트 복구':'Project recovery','디자인 보드':'Design board','프로젝트 작업실':'Project workspace'});
  let shellTitle='';
  function accountMarkup(){
    const workspace=C.workspace;
    if(!workspace)return '';
    const profile=workspace.profile, label=t('ChatGPT 계정','ChatGPT account');
    const name=profile&&(profile.nickname||profile.email);
    const content=profile?'<p class="account-email"><span>'+t('ChatGPT 로그인 이메일','ChatGPT sign-in email')+'</span><bdi data-account-email translate="no">'+h(profile.email)+'</bdi></p>'+
      '<form data-account-name-form><label for="studio-display-name">'+t('나오너 표시 이름','Studio display name')+'</label><input id="studio-display-name" name="nickname" autocomplete="off" aria-describedby="studio-name-help" value="'+h(profile.nickname||'')+'">'+
      '<small id="studio-name-help">'+t('이 작업실에서 쓸 이름입니다. 비워 두면 이메일을 표시합니다.','Used in this studio. Leave it blank to show your email.')+'</small><button class="quiet" type="submit">'+t('표시 이름 저장','Save display name')+'</button></form>':
      '<p class="account-note">'+(workspace.profileStatus==='unverified'?t('계정 연결을 다시 확인해 주세요.','Reconnect your launcher to verify the account.'):t('로그인 이메일을 보려면 최신 실행기로 업데이트한 뒤 다시 연결해 주세요.','Update your launcher and reconnect to see your sign-in email.'))+'</p>'+
      (workspace.profileStatus==='unverified'?'':'<div class="account-downloads"><a href="/assets/naoner-windows.zip" download>'+t('Windows 실행기','Windows launcher')+'</a><a href="/assets/naoner-macos.zip" download>'+t('macOS 실행기','macOS launcher')+'</a></div>')+
      btn('refresh-account',t('다시 연결','Reconnect'),'quiet');
    return '<details class="studio-account"><summary><span class="account-mark" aria-hidden="true">'+icon('lock',15)+'</span><span class="account-caption"><small>'+label+'</small>'+
      (name?'<bdi translate="no">'+h(name)+'</bdi>':'')+'</span><span class="account-caret" aria-hidden="true"></span></summary><div class="account-panel">'+content+
      '<p data-account-result role="status"></p></div></details>';
  }
  function updateAccount(){
    const slot=root.querySelector('[data-account-slot]');if(!slot)return;
    const open=slot.querySelector('details')?.open, focused=slot.contains(document.activeElement);
    slot.innerHTML=accountMarkup();
    if(open&&slot.firstElementChild)slot.firstElementChild.open=true;
    if(focused)slot.querySelector('summary')?.focus({preventScroll:true});
  }
  window.addEventListener('mo-accountchange',updateAccount);
  let liveAssignment;
  function showLiveAssignment(){
    root.querySelector('.active-assignment')?.remove();
    const main=root.querySelector('.app > .body > main');
    if(!main||!liveAssignment)return;
    const {p,role,task}=liveAssignment;
    main.insertAdjacentHTML('beforebegin','<div class="active-assignment" role="status" aria-live="polite"><div><b>'+h(role)+'</b><span>'+h(task)+'</span></div>'+btn('open',t('작업실 보기','View work'),'quiet','data-id="'+h(p.id)+'"')+'</div>');
  }
  async function withLiveAssignment(p,role,task,call){
    const assignment={p,role,task};
    liveAssignment=assignment;showLiveAssignment();
    try{return await call();}
    finally{if(liveAssignment===assignment){liveAssignment=null;showLiveAssignment();}}
  }
  function renderChrome(){
    const rail=root.querySelector('.app > aside');
    if(!rail)return;
    const nav=destinations.filter(([id])=>id!=='members'||C.workspace?.isOwner).map(([id,ko,en,shape])=>
      btn('nav',icon(shape)+t(ko,en),'nav-item '+(view===id?'active':''),'data-view="'+id+'"')).join('');
    rail.innerHTML='<a class="company" href="#home" aria-label="'+t('나오너 홈','me owner home')+'"><img src="/assets/mark.svg" alt="MO"><span class="brand-text"><b>'+t('나오너','me owner')+'</b><small lang="'+t('en','ko')+'">'+t('me owner','나오너')+'</small></span></a>'+
      '<div class="side-label">WORKSPACE</div><nav>'+nav+'</nav><div class="rail-foot"><div class="person"><i aria-hidden="true">'+icon('lock',16)+'</i><div><strong>'+t('개인 스튜디오','Personal studio')+'</strong><small>'+t('ChatGPT 연결됨','ChatGPT connected')+'</small></div></div>'+
      btn('logout',icon('logout'),'icon-btn','aria-label="'+t('로그아웃','Sign out')+'"')+'</div>';
    const header=root.querySelector('.bar');
    header.innerHTML=btn('menu',icon('menu'),'icon-btn mobile','aria-label="'+t('메뉴','Menu')+'"')+
      '<div class="crumb"><a class="mo-crumb" href="#home" aria-label="'+t('MO 홈','MO home')+'">MO</a> <b>/</b> <strong>'+h(t(shellTitle,titles[shellTitle]||shellTitle))+'</strong></div>'+
      '<div data-account-slot>'+accountMarkup()+'</div>'+locale.switcher();
    root.querySelector('.foot').innerHTML='<span>'+t('나오너','me owner')+'</span><span>'+t('me owner','MO')+'</span>';
    locale.bind(header);
    showLiveAssignment();
  }
  function shell(content,title){
    releaseCandidates?.();releaseCandidates=undefined;
    releaseHomePreviews?.();releaseHomePreviews=undefined;
    releaseWorkflow?.();releaseWorkflow=undefined;
    releaseBoard?.();releaseBoard=undefined;
    shellTitle=title;
    root.innerHTML='<div class="app '+(navOpen?'menu-open':'')+'"><aside></aside><div class="body"><header class="bar"></header><main>'+content+'</main><footer class="foot"></footer></div></div>';
    renderChrome();
  }
  function teamStrip(active=-1){
    return '<div class="team-strip crew-strip">'+T.members.slice(0,5).map(m=>btn('member',avatar(m.i)+'<strong>'+h(window.OfficeCast.localized(m.i).role)+'</strong>','teammate '+(active===m.i?'working':''),'data-member="'+m.id+'"')).join('')+'</div>';
  }
  function crewPage(){
    const m=T.members[selectedMember]||T.members[0],p=project(),g=window.OfficeCrewGuide.guide(m);
    const cast=member=>window.OfficeCast.localized(member.i);
    const refocus=root.contains(document.activeElement)&&document.activeElement.matches('[data-member],#crew-role-title');
    const cards=members=>'<div class="crew-grid">'+members.map(member=>btn('member',avatar(member.i)+'<span><strong>'+h(cast(member).role)+'</strong><small>'+h(window.OfficeCrewGuide.guide(member).stage)+'</small></span><i class="role-icon" aria-hidden="true">'+member.icon+'</i>','crew-card','data-member="'+member.id+'" aria-pressed="'+(m.i===member.i)+'" aria-controls="crew-profile"')).join('')+'</div>';
    const receipt=p?.specialistRuns?.filter(row=>row.roleId===m.id).at(-1);
    const states={done:t('완료','Completed'),pending:t('처리 중','Pending'),failed:t('확인 필요','Needs attention')};
    const result=receipt?`<section class="crew-receipt"><h3>${t('이 프로젝트의 최근 호출','Latest call for this project')}</h3><strong>${h(states[receipt.status]||'')}</strong> · ${h(receipt.purpose)}${receipt.status==='done'?'<p>'+h(receipt.deliverable)+'</p>':receipt.error?'<p>'+h(receipt.error)+'</p>':''}${receipt.usage?.model?'<small>'+h(receipt.usage.model)+'</small>':''}</section>`:'';
    const next=btn('member',h(cast(g.next).role)+' →','crew-next','data-member="'+g.next.id+'"');
    const profile=`<section class="crew-feature" id="crew-profile" aria-labelledby="crew-role-title"><div class="crew-portrait">${avatar(m.i,true)}</div><div><small>${h(g.stage)} · ${h(g.condition)}</small><h2 id="crew-role-title" tabindex="-1">${h(cast(m).role)}</h2><p>${h(cast(m).action)}</p></div>
      <div class="crew-workflow"><dl><div><dt>${t('받는 자료','Inputs')}</dt><dd>${h(g.input)}</dd></div><div><dt>${t('넘겨줄 내용의 예','Example deliverable')}</dt><dd>${h(g.example)}</dd></div><div><dt>${t('협업할 다음 담당','Handoff example')}</dt><dd>${next}</dd></div></dl>
      <details class="crew-tools"><summary>${t('이 직무의 도구 호출은 어떻게 작동하나요?','How does this role call tools?')}</summary><p>${t('작업실이 기획 및 현재 단계의 자료를 골라 전문 검토를 요청합니다. 개인 실행기가 이 직무를 맡은 Codex를 호출하고, 받은 제안과 후속 작업을 프로젝트에 기록합니다.','The studio sends the brief and available stage evidence to your launcher. It calls Codex in this role and records the resulting advice and next actions in the project.')}</p><code>POST /api/specialist</code><p><strong>${t('이 단계의 실행 도구','Tools used by the stage')}</strong> ${h(g.tools)}</p></details>${result}</div></section>`;
    const canVisit=p&&p.stage>=m.stage;
    const actions=p?`<button type="button" class="quiet" data-crew-project>${canVisit?t('프로젝트에서 이 단계 보기','View this project stage'):t('현재 작업 단계 보기','View current project stage')}</button>`:'';
    const supervisor=`<details class="crew-supervisor"><summary>${t('독립 감독 에이전트는 무엇을 확인하나요?','What does the independent supervisor check?')}</summary><p>${t('단계 담당자가 결과를 만들면 감독이 명세, 현재 소스와 검사 기록을 대조합니다. 브라우저 검사나 감독 검토에서 보완을 요청하면 인계를 멈추고 작업실에 이유를 표시합니다.','After a stage produces its work, the supervisor compares the specification, source and test findings. A failed browser check or supervisor hold stops the handoff and shows the reason in the workspace.')}</p><code>POST /api/supervise</code></details>`;
    shell(`<div class="title"><div><h1>${t('제작 팀','Production team')}</h1><p class="crew-intro">${t('직무를 선택해 어떤 일을 맡는지 살펴보세요. 단계마다 요청에 맞는 전문가가 최대 한 명 자동으로 참여하고, 작업실에서 다른 직무에도 검토를 요청할 수 있습니다.','Select a role to see its work. Each stage can call one matching specialist automatically. In your workspace you can ask other roles for additional reviews.')}</p></div>${actions}</div>${profile}${supervisor}<div class="section-heading"><h2>${t('단계 책임자','Stage leads')}</h2></div>${cards(T.members.slice(0,5))}<div class="section-heading"><h2>${t('분야별 전문가','Specialists')}</h2></div>${cards(T.members.slice(5))}`,'제작 팀');
    root.querySelector('[data-crew-project]')?.addEventListener('click',()=>{
      view='project';focused=canVisit?m.stage:Math.min(p.stage,4);paused=Boolean(p.paused);navOpen=false;
      location.hash='project/'+encodeURIComponent(p.id);render();root.querySelector('.stage-panel h2')?.scrollIntoView({block:'nearest'});
    });
    if(refocus)root.querySelector('#crew-role-title')?.focus({preventScroll:true});
  }
  function stageCrew(p,stage){
    const people=T.staff(p,stage).filter(m=>m.i!==stage);
    return '<div class="stage-collabs"><small>'+t('추천 협업 직무','Suggested roles')+'</small>'+people.map(m=>btn('member',m.icon+' '+m.title,'','data-member="'+m.id+'"')).join('')+'</div>';
  }
  function mediaHandoff(p){
    const spec=getSpec(p);
    const brief='프로젝트 · '+spec.name+'\n원본 요청 · '+p.brief+'\n사용 화면 · '+spec.screens.join(' / ')+'\n시각 방향 · '+design(p).name+' / '+design(p).style+' / '+design(p).colors.join(' · ');
    return '<details class="media-handoff"><summary>🎬 비주얼·모션 디자이너의 힉스필드 제작 브리프</summary><pre>'+h(brief)+'</pre><div class="actions">'+btn('copy-media','브리프 복사','quiet')+'<a class="quiet" href="https://higgsfield.ai/" target="_blank" rel="noopener">Higgsfield 열기</a></div></details>';
  }
  const selectedProjects=new Set();
  let deletingProjects=false;
  const deleteLabel=count=>t('선택한 '+count+'개 삭제','Delete selected ('+count+')');
  const hasWirePlan=p=>!production(p)&&Array.isArray(p.generatedSpec?.screens)&&p.generatedSpec.screens.length>0;
  function list(){
    const available=new Set(projects.map(p=>p.id));
    for(const id of selectedProjects)if(!available.has(id))selectedProjects.delete(id);
    if(!projects.length)return '<div class="empty mo-empty-library"><div><strong>아직 프로젝트가 없습니다</strong><p>첫 요청을 작성하면 이곳에서 작업을 이어갈 수 있습니다.</p></div><img src="/assets/mo-sprite-planner.png" width="42" height="39" alt=""></div>';
    const toolbar='<div class="project-list-toolbar">'+btn('delete-selected',deleteLabel(selectedProjects.size),'quiet','aria-haspopup="dialog" '+(!selectedProjects.size||deletingProjects?'disabled':''))+'</div>';
    return toolbar+'<div class="projects">'+[...projects].sort((a,b)=>b.updated-a.updated).map(p=>{
      const title=h(p.name||p.brief),id=h(p.id);
      const choice='<label class="project-select"><input type="checkbox" data-select-project="'+id+'" aria-label="'+t(title+' 선택','Select '+title)+'" '+(selectedProjects.has(p.id)?'checked ':'')+(deletingProjects?'disabled':'')+'></label>';
      const wire=hasWirePlan(p)?'<a class="project-wire-link" href="#wireframe/'+encodeURIComponent(p.id)+'" aria-label="'+h(t((p.name||p.brief)+' 와이어프레임 체험','Try wireframe for '+(p.name||p.brief)))+'">'+t('와이어프레임 체험','Try wireframe')+'</a>':'';
      return '<div class="project-list-item">'+choice+'<button class="project-row" data-act="open" data-id="'+id+'"><i class="project-thumb" data-thumb="'+id+'" aria-hidden="true">'+icon(p.target==='web'?'screen':'box',22)+'</i><span><strong translate="no">'+title+'</strong><small>'+h(labels[p.target]||p.target)+' · '+(p.mode==='auto'?'자율 진행':'질문하며 진행')+' · '+date(p.updated)+'</small></span>'+badge(p.stage===5?'준비 완료':short[p.stage],p.stage===5?'green':'purple')+'</button>'+wire+btn('delete-project',t('삭제','Delete'),'project-delete','data-id="'+id+'" aria-label="'+t(title+' 삭제','Delete '+title)+'" aria-haspopup="dialog" '+(deletingProjects?'disabled':''))+'</div>';
    }).join('')+'</div>';
  }
  // Small live first screens in the project list. A project with nothing to show yet keeps its icon.
  function mountListThumbs(){
    for(const slot of root.querySelectorAll('.project-thumb[data-thumb]')){
      const p=projects.find(item=>item.id===slot.dataset.thumb);
      if(production(p))continue;
      let frame;
      try{frame=p&&p.planned&&window.OfficeBoard.coverFor(p,getSpec(p),design(p));}catch{}
      if(!frame?.html)continue;
      const mobile=p.target==='ios'||p.target==='android',width=mobile?390:1024,height=mobile?844:680;
      const preview=document.createElement('iframe');
      preview.setAttribute('sandbox','');preview.tabIndex=-1;preview.referrerPolicy='no-referrer';preview.setAttribute('inert','');
      preview.title='';preview.loading='lazy';
      Object.assign(preview.style,{width:width+'px',height:height+'px',transform:'scale('+(112/width)+')'});
      window.OfficeProjectFonts.frame(preview,frame.html,p.fontId);
      slot.classList.add('has-preview');slot.replaceChildren(preview);
    }
  }
  async function deleteProjects(items){
    if(!items.length||deletingProjects||document.querySelector('.project-delete-dialog'))return;
    const dialog=document.createElement('dialog');
    dialog.className='project-delete-dialog';dialog.setAttribute('aria-labelledby','delete-project-title');dialog.setAttribute('aria-describedby','delete-project-detail');
    const count=items.length;
    const heading=count===1?t('프로젝트를 삭제할까요?','Delete this project?'):t('프로젝트 '+count+'개를 삭제할까요?','Delete '+count+' projects?');
    const names=items.map(p=>'<li><strong translate="no">'+h(p.name||p.brief)+'</strong></li>').join('');
    dialog.innerHTML='<h2 id="delete-project-title">'+heading+'</h2><ul class="delete-names">'+names+'</ul><p id="delete-project-detail">'+t('작업 내용과 백업을 영구 삭제합니다. 한 번 삭제하면 되돌릴 수 없습니다. 직접 내려받은 ZIP 등은 저장한 기기에서 따로 관리해 주세요.','This permanently removes the listed projects and their backups. They cannot be recovered. Manage previously downloaded ZIPs separately on your device.')+'</p><form method="dialog"><button value="cancel" autofocus>'+t('취소','Cancel')+'</button><button value="delete" class="confirm-delete">'+t('프로젝트 삭제','Delete projects')+'</button></form>';
    document.body.append(dialog);
    const choice=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true}));
    dialog.showModal();const result=await choice;dialog.remove();
    if(result!=='delete')return;
    deletingProjects=true;
    if(view==='library')render();
    let removed=0,pending=false;const failures=[];
    try{
      for(const p of items){
        const remove=async lock=>{
          if(!lock||working(p)||imageWork.has(p.id))throw new Error(t('제작 중입니다. 작업이 끝난 뒤 삭제해 주세요.','In progress. Try after this job finishes.'));
          const result=await storage.remove(p);
          pending||=Boolean(result.backupPending);
          selectedProjects.delete(p.id);projects=projects.filter(other=>other.id!==p.id);removed++;
          if(currentId===p.id){currentId='';focused=null;}
        };
        try{
          if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},remove);else await remove(true);
        }catch(err){failures.push((p.name||p.brief)+' · '+err.message);}
      }
    }finally{deletingProjects=false;}
    if(view==='library'){
      render();
      (root.querySelector('[data-select-project]:checked')||root.querySelector('[data-select-project]')||root.querySelector('[data-act="new"]'))?.focus();
    }
    const messages=[];
    if(removed)messages.push(t('프로젝트 '+removed+'개를 삭제했습니다.','Deleted '+removed+' project(s).'));
    if(pending)messages.push(t('연결되면 백업에도 반영합니다.','Backup removal will sync when connected.'));
    if(failures.length)messages.push(t('삭제하지 못한 프로젝트','Projects still in the list')+' · '+failures.join(' / '));
    const message=messages.join(' ');say(message);announce(message);
  }
  function home(){
    const flowState=globalThis.OfficeWorkflowGuide.capture(root.querySelector('.mo-home'));
    const H=window.OfficeHome;
    const targetNames={web:t(labels.web,'Web app'),ios:t(labels.ios,'iOS app'),android:t(labels.android,'Android app')};
    const stageNames=[t(short[0],'Planning'),t(short[1],'Wireframes'),t(short[2],'Product review'),t(short[3],'Design'),t(short[4],'Release')];
    const ordered=[...projects].sort((a,b)=>(b.updated||0)-(a.updated||0));
    const [latest,...others]=ordered;
    const recentProjects=latest?[latest,...others.filter(p=>p.stage<5),...others.filter(p=>p.stage===5)].slice(0,3):[];
    function shelfCard(p,index){
      const title=p.name||p.brief,id=encodeURIComponent(p.id);
      const stage=Math.max(0,Math.min(5,Number(p.stage)||0));
      let status=stageNames[stage]||t('출시 준비 완료','Ready to release');
      if((p.error&&!oldAnswerWarning(p))||window.OfficeStageEdits.failed(p))status+=' · '+t('확인 필요','Needs attention');
      else if(working(p))status+=' · '+t('작업 중','In progress');
      else if(held.includes(p.id))status+=' · '+t('제작 대기','Waiting to start');
      else if(p.paused&&stage<5)status+=' · '+t('일시정지','Paused');
      else if(p.mode==='guided'&&stage<5&&p.planned)status+=' · '+t('승인 대기','Awaiting approval');
      const device=production(p)?window.OfficeProjectTypes.names[p.projectType]:targetNames[p.target]||t('프로젝트','Project');
      const updated=Number.isFinite(p.updated)?' · '+date(p.updated):'';
      const next=index===0?t('최근 작업 이어가기','Resume latest project'):stage===5?t('결과 보기','View result'):t('이어서 만들기','Resume project');
      const expand=t('미리보기 크게 보기','Expand preview');
      return `<article class="mo-project-card" data-target="${h(p.target)}" data-stage="${stage}">
        <div class="mo-project-preview">
          ${production(p)?'<div><strong>'+h(device)+'</strong><p>'+h(p.development?.architecture?.name||title)+'</p></div>':`<span class="mo-preview-stage" aria-hidden="true" inert></span>
          <span class="mo-preview-label" aria-hidden="true"><span class="mo-preview-kind"></span><span>${t('크게 보기','Expand')}</span></span>
          <button type="button" class="mo-preview-open" aria-haspopup="dialog" aria-label="${h(t(title+' '+expand,expand+' · '+title))}" title="${expand}"></button>`}
        </div>
        <div class="mo-card-copy"><small class="mo-card-meta">${h(device+updated)}</small>
          <h3 translate="no"><a href="#project/${id}">${h(title)}</a></h3><p class="mo-card-status">${h(status)}</p>
          <div class="mo-card-actions">${production(p)?'':`<a href="#board/${id}">${icon('grid',14)} ${t('디자인 보드','Design board')}</a>`}
          ${btn('open',next+' '+icon('play',12),'mo-resume','data-id="'+h(p.id)+'"')}</div></div>
      </article>`;
    }
    const modes=btn('mode',icon('spark',15)+' '+t('알아서 진행','Auto'),'choice '+(mode==='auto'?'selected':''),'data-mode="auto" aria-pressed="'+(mode==='auto')+'"')
      +btn('mode',icon('chat',15)+' '+t('질문하며 진행','Guided'),'choice '+(mode==='guided'?'selected':''),'data-mode="guided" aria-pressed="'+(mode==='guided')+'"');
    const targets=[['infer',t('대상 자동 판별','Auto-detect platform')],...Object.entries(targetNames)]
      .map(([value,label])=>'<option value="'+value+'" '+(target===value?'selected':'')+'>'+label+'</option>').join('');
    shell(`<div class="mo-home"><h1 class="sr">${t('스튜디오 홈','Studio home')}</h1>
      <section class="mo-compose" aria-labelledby="mo-prompt-title">
        ${H.art()}
        <div class="mo-greeting"><p class="mo-brand-caption">${t('나오너 쓰면 나오나?','Make it with me owner?')}</p><h2 id="mo-prompt-title">${t('오늘은 어떤 앱을 만들고 싶나요?','What would you like to build today?')}</h2></div>
        <form class="mo-composer" id="brief-form">
          <label for="brief" class="sr">${t('만들고 싶은 서비스','Your app idea')}</label>
          <textarea id="brief" rows="2" required maxlength="4000" aria-describedby="mo-mode-help" placeholder="${t('만들고 싶은 앱이나 웹서비스를 한 줄로 적어 주세요.','Describe your app or website in a sentence.')}">${h(draft)}</textarea>
          <div class="mo-composer-tools"><div class="mo-mode-group" role="group" aria-label="${t('제작 방식','Build mode')}">${modes}</div>
            ${btn('draft-colors',icon('grid',14)+' '+t('키컬러','Accent')+' · '+h(paletteLabel(draftProject())),'mo-draft-color','aria-haspopup="dialog"')}
            <label class="mo-target"><span class="sr">${t('프로젝트 유형','Project type')}</span><select id="project-type">${Object.entries({auto:t('추천','Suggested')+' · '+window.OfficeProjectTypes.names[window.OfficeProjectTypes.suggest(draft)],...window.OfficeProjectTypes.names}).map(([id,label])=>'<option value="'+id+'" '+(draftType===id?'selected':'')+'>'+label+'</option>').join('')}</select></label>
            <label class="mo-target"><span class="sr">${t('출시 대상','Target platform')}</span><select id="target">${targets}</select></label>
            <button class="mo-submit" type="submit">${t('제작 시작','Start building')} <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-6 6 6-6 6 6"/></svg></button></div>
        </form>
        <small class="mo-mode-help" id="mo-mode-help">${mode==='auto'?t('첫 요청을 바탕으로 제작팀이 기획부터 출시 준비까지 진행합니다.','Your team takes your idea from planning through release preparation.'):t('기획 질문에 답하고 화면 구성과 디자인을 직접 고릅니다.','Answer planning questions and choose your layout and design.')}</small>
        ${runSummary()}
        ${window.OfficeModelUsage.preflight(C.workspace?.modelPolicyVersion===1,draft,mode,projects)}
      </section>
      <section class="mo-shelf" aria-labelledby="mo-shelf-title">
        <div class="mo-section-heading"><h2 id="mo-shelf-title">${t('추천 프로젝트','Recommended projects')}</h2></div>${H.starterShelf()}
      </section>
      ${H.roadmap()}
      ${recentProjects.length?`<section class="mo-recent-projects" aria-labelledby="mo-recent-title">
        <div class="mo-section-heading"><h2 id="mo-recent-title">${t('최근 프로젝트','Recent projects')}</h2>${btn('nav',t('내 프로젝트 전체 보기','View all projects'),'text-btn','data-view="library"')}</div>
        <div class="mo-project-grid">${recentProjects.map(shelfCard).join('')}</div></section>`:''}
      <section class="mo-home-team" aria-labelledby="mo-team-title">
        <div class="mo-section-heading"><h2 id="mo-team-title">${t('제작 팀','Studio team')}</h2>${btn('nav',t('전체 15명 보기','View all 15 roles'),'text-btn','data-view="team"')}</div>${teamStrip()}
      </section>
    </div>`,'스튜디오 홈');
    globalThis.OfficeWorkflowGuide.restore(root,flowState);
    globalThis.OfficeWorkflowGuide.openLinked(root.querySelector('.mo-roadmap'));
    if(recentProjects.length){
      const cards=recentProjects.filter(p=>!production(p)).map(project=>({project,spec:getSpec(project),design:design(project)}));
      releaseHomePreviews=window.OfficeBoard.mountCovers(root.querySelector('.mo-recent-projects'),cards);
    }
    H.applyStarter(root,brief=>{
      const field=root.querySelector('#brief');
      draft=brief;field.value=brief;updateEstimate();field.focus();
    });
  }
  function render(){
    if(loading)return;
    if(view==='home')return home();
    window.OfficeHome.endHomeVisit();
    if(view==='missing')return shell('<div class="title"><div><h1>프로젝트를 찾는 중입니다</h1><p>이 브라우저와 PC 백업에서 기록을 확인할 수 없습니다. 처음 작업한 브라우저에서 스튜디오를 한 번 열면 여기에 동기화됩니다.</p></div></div><div class="actions">'+btn('refresh','다시 동기화','primary')+btn('nav','내 프로젝트','quiet','data-view="library"')+'</div>','프로젝트 복구');
    if(view==='library'){
      const account=C.workspace;
      const backup=account.cloudAvailable?(account.backupEnabled?' · 암호화 클라우드 백업 켜짐':' · 클라우드 백업 꺼짐'):' · 클라우드 백업 연결 전';
      const toggle=account.isOwner&&account.cloudAvailable?btn('cloud-backup',account.backupEnabled?'클라우드 백업 끄기':'암호화 클라우드 백업 켜기','quiet'):'';
      shell('<div class="title"><div><div class="eyebrow">PROJECT LIBRARY</div><h1>내 프로젝트</h1></div>'+btn('new',icon('plus')+' 새 프로젝트','primary')+'</div><div class="section-heading"><span role="status">'+h(storage.notice||'개인 PC 백업 연결됨'+backup)+'</span><div class="actions">'+toggle+btn('refresh','다시 동기화','quiet')+'</div></div>'+'<section class="storage-panel" data-storage-panel></section>'+list(),'내 프로젝트');
      mountListThumbs();
      void window.OfficeStoragePanel.mount(root.querySelector('[data-storage-panel]'),{vault:storage,connection:C,projects,say,refresh:async()=>{projects=await storage.load(projects,id=>runs.has(id));render();}}).catch(e=>say(e.message));
      return;
    }
    if(view==='team')return crewPage();
    if(view==='connections'){
      shell('<section data-figma-account></section>','Figma 계정 연결');
      window.OfficeFigmaAccount.mount(root.querySelector('[data-figma-account]'),{callback:figmaCallback,building:()=>Boolean(runs.size||imageWork.size),
        beforeConnect:async()=>{if(draft.trim())await window.OfficeHome.saveDraft(draft,await C.ensure());}});
      figmaCallback=null;
      return;
    }
    if(view==='kits') {shell('<section id="kit-catalog"></section>','디자인 라이브러리');window.OfficeKitCatalog.mount(root.querySelector('#kit-catalog'));return;}
    if(view==='notifications') {shell('<section id="work-notifications"></section>','완료 알림');window.OfficeNotifications.mount(root.querySelector('#work-notifications'),C.workspace.subject);return;}
    if(view==='members' && C.workspace?.isOwner){
      shell('<div id="studio-members"></div>','작업실 초대');
      window.OfficeMembers.mount(root.querySelector('#studio-members'),C.workspace.subject);
      return;
    }
    const p=project();if(!p){view='library';return render();}
    if(production(p)&&['board','wireframe'].includes(view))return detail(p);
    if(view==='wireframe'&&hasWirePlan(p)){
      shell('<section class="project-wire-preview"><a class="project-wire-back" href="#library">‹ '+t('내 프로젝트','My projects')+'</a><h1 translate="no">'+h(p.name||p.generatedSpec.name||p.brief)+'</h1><div data-project-wire-preview></div></section>',t('와이어프레임 체험','Try wireframe'));
      releaseBoard=window.OfficeBoard.mount(root.querySelector('[data-project-wire-preview]'),p,getSpec(p),design(designPreview(p)),{embedded:true,wireframe:true});
      return;
    }
    if(view==='board'){
      shell('<div class="board-workspace"></div>','디자인 보드');
      releaseBoard=mountProjectBoard(root.querySelector('.board-workspace'),p,Math.min(p.stage,4));
      return;
    }
    detail(p);
  }
  function mountProjectBoard(host,p,step,embedded=false){
    const candidate=step===3;
    const preview=savedPreview(p,step===2);
    const runApp=step>=2&&preview?screen=>mountArtifactFrame(screen,preview):undefined;
    const projectDesign=designPreview(p),selected=design(projectDesign);
    const release=window.OfficeBoard.mount(host,p,getSpec(p),selected,{embedded,wireframe:step===1||(!runApp&&!candidate&&hasWirePlan(p)),candidate,runApp});
    if(candidate){
      const toolbar=(host.querySelector('[data-board-panel="screens"]')||host).querySelector('.board-toolbar');
      if(toolbar){
        const picker=document.createElement('label'),select=document.createElement('select');
        picker.className='board-candidate-picker';select.dataset.boardCandidate='';
        picker.append(t('디자인 후보','Design option'),select);
        const batch=designPages.get(p.id)??Math.floor(selected.id/5);
        const choices=E.designCandidates(projectDesign,batch);
        if(!choices.some(option=>option.id===selected.id))choices.unshift(selected);
        for(const option of choices)select.add(new Option(option.name, String(option.id)));
        select.value=String(selected.id);select.disabled=!canChangeDesign(p);
        select.onchange=async()=>{
          const id=Number(select.value);
          try{
            designPages.set(p.id,Math.floor(id/5));
            await setDesignChoice(p,{designIndex:id,designBatch:Math.floor(id/5)});
          }catch(error){say(error.message);}
        };
        toolbar.before(picker);
      }
    }
    return release;
  }
  function designEvidence(p,step){
    const source=step===2?{...p,generatedHtml:p.prototypeHtml||p.generatedHtml}:p;
    const panel=window.OfficeDesignEvidence.render(source,design(step===2?p:designPreview(p)),locale.lang);
    if(C.workspace?.designReferenceVersion!==0&&C.workspace?.screenComponentVersion!==0&&C.workspace?.stageSkillsVersion!==0)return panel;
    return panel.replace('</section>','<p class="figma-next">'+t('새 실행기를 받으면 화면에 맞는 컴포넌트를 고르고 단계별 스킬도 함께 사용해요.','Update your launcher to use screen components and stage-specific skills.')+' <a href="/assets/naoner-windows.zip" download>Windows</a> · <a href="/assets/naoner-macos.zip" download>macOS</a></p></section>');
  }
  function updateDesignEvidence(p){
    const panel=root.querySelector('[data-design-evidence]');
    if(!panel)return;
    const open=new Set([...panel.querySelectorAll('details[open]')].map(detail=>detail.hasAttribute('data-component-plan')?'components':'sources'));
    panel.outerHTML=designEvidence(p,focused??Math.min(p.stage,4));
    for(const detail of root.querySelectorAll('[data-design-evidence] details'))detail.open=open.has(detail.hasAttribute('data-component-plan')?'components':'sources');
  }
  const wireSections={
    outline:['화면별 기획 메모','Screen notes'],
    references:['디자인 참고 자료','Design references'],
    team:['담당 팀과 검토 결과','Team and review'],
    history:['작업 기록','Activity history']
  };
  function wireFold(section,body=''){
    return '<details class="wire-fold" data-wire-section="'+section+'"><summary>'+t(...wireSections[section])+'</summary>'+body+'</details>';
  }
  const stageFolds={
    requirements:['요구사항 문서','Requirements'],
    team:['제작 팀과 전문가 호출','Team and specialists'],
    history:['작업 기록','Activity history']
  };
  function stageFold(section,body=''){
    return '<details class="wire-fold stage-fold" data-stage-fold="'+section+'"><summary>'+t(...stageFolds[section])+'</summary>'+body+'</details>';
  }
  function wire(p,editable){
    const spec=getSpec(p),screens=[...new Set(spec.screens)];
    const names=[t('상단 탐색','Top navigation'),t('사이드 탐색','Side navigation'),t('카드 중심','Card navigation')];
    const choices=names.map((name,i)=>{
      const selected=(Number(p.wireLayout)||0)===i;
      return btn('wire',name,'option '+(selected?'chosen':''),'data-layout="'+i+'" aria-pressed="'+selected+'" '+(!editable?'disabled':''));
    }).join('');
    const rows=screens.map((name,index)=>{
      const actions=(spec.userFlow||[]).filter(step=>step.screen===name).map(step=>h(step.action));
      return '<li>'+btn('wire-screen','<span class="wire-screen-index" aria-hidden="true">'+String(index+1).padStart(2,'0')+'</span><span><strong>'+h(name)+'</strong>'+
        (actions.length?'<small>'+actions.join('<br>')+'</small>':'')+'</span>'+icon('screen',16),'wire-screen','data-screen-index="'+index+'" aria-controls="project-board"')+'</li>';
    }).join('');
    return '<div class="wire-brief"><h3>'+t('화면 탐색 방식','Navigation layout')+'</h3><div class="options">'+choices+'</div>'+wireFold('outline','<ol>'+rows+'</ol>')+'</div>';
  }
  function checks(p,rows=E.checks(p)){return '<div class="check-list">'+rows.map(c=>'<div><span class="check-icon '+(c.ok?'pass':'pending')+'">'+(c.ok?icon('check',15):'!')+'</span><div><b>'+h(c.label)+'</b><p>'+h(c.detail)+'</p></div>'+badge(c.ok?'확인':c.severity==='block'?'수정 필요':'확인 필요',c.ok?'green':'amber')+'</div>').join('')+'</div>';}
  function sources(p){
    const r=p.research;if(!r)return '';
    const method={'official-documents':'공식 문서 직접 조회','live-search':'실시간 웹 검색',mixed:'웹 검색 및 공식 문서 조회'}[r.researchMethod];
    return '<div class="report"><h3>출시 자료 조사</h3>'+(method?badge(method):'')+'<p>'+h(r.summary||'조사 근거를 확인해 주세요.')+'</p>'+(r.sources||[]).filter(s=>http(s.url)).map(s=>'<p>'+h(s.claim||'')+' <a href="'+h(http(s.url))+'" target="_blank" rel="noopener noreferrer">'+h(s.title||s.url)+'</a></p>').join('')+((r.outstanding||[]).length?'<h3>남은 출시 항목</h3><ul>'+r.outstanding.map(s=>'<li>'+h(s)+'</li>').join('')+'</ul>':'')+(r.reviewedAt?'<small>'+h(new Date(r.reviewedAt).toLocaleString('ko-KR'))+' 기준</small>':'')+'</div>';
  }
  function renderPlanningFlow(p){
    const spec=getSpec(p);
    const storedScreens=Array.isArray(p.generatedSpec?.screens) && p.generatedSpec.screens.some(name=>typeof name==='string' && name.trim());
    const steps=p.planned?spec.userFlow||[]:[];
    const rows=steps.length?steps:p.planned&&storedScreens?spec.screens.map(screen=>({screen})):[];
    let note='';
    if(!steps.length){
      note=rows.length?t('이전 기획에 저장된 화면 순서입니다. 화면별 행동은 아직 기록되지 않았습니다.','These screens are listed in their saved order. The original plan did not record individual actions.'):
        p.planned?t('이 기획에는 아직 저장된 화면이 없습니다.','This plan has no saved screens yet.'):
        t('기획 초안이 준비되면 사용자 동선이 표시됩니다.','The user journey will appear with the first draft.');
    }
    const columns=rows.length===4?2:Math.min(3,rows.length);
    const nodes=rows.map(({screen,action},i)=>{
      // Alternate the direction of each desktop row so every arrow meets the next screen.
      // The underlying list always stays in reading order.
      const row=Math.floor(i/columns), offset=i%columns, reverse=row%2===1;
      const column=reverse?columns-offset:offset+1;
      const direction=offset===columns-1?'down':reverse?'left':'right';
      const last=i===rows.length-1;
      const endpoint=rows.length===1?'':i===0?t('시작','Start'):last?t('도착','End'):'';
      return `<li class="plan-flow-node" style="--flow-row:${row+1};--flow-col:${column}">
        <span class="plan-flow-meta"><span class="plan-flow-step-number" aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${endpoint?'<span>'+endpoint+'</span>':''}</span>
        <div class="plan-flow-copy"><b class="plan-flow-screen">${h(screen)}</b>${action?'<span class="plan-flow-action">'+h(action)+'</span>':''}</div>
        ${last?'':'<i class="plan-flow-edge" data-direction="'+direction+'" aria-hidden="true"></i>'}
      </li>`;
    }).join('');
    const total=rows.length?t(rows.length+'단계',rows.length+(rows.length===1?' step':' steps')):'';
    return `<section class="plan-flow" aria-labelledby="planning-flow-title">
      <div class="plan-flow-titlebar"><h3 class="plan-flow-heading" id="planning-flow-title"><span class="plan-flow-symbol" aria-hidden="true"></span>${t('유저 플로우','User flow')}</h3>${total?'<span class="plan-flow-total">'+total+'</span>':''}</div>
      ${note?'<p class="plan-flow-note">'+note+'</p>':''}
      ${nodes?'<div class="plan-flow-canvas"><ol class="plan-flow-steps" role="list" style="--flow-columns:'+columns+'">'+nodes+'</ol></div>':''}
    </section>`;
  }
  function finalAppFirst(p,step){return p.stage===5&&step===4&&typeof p.generatedHtml==='string'&&Boolean(p.generatedHtml.trim());}
  function mobileReview(spec,deviceRuns,rows){
    if(!Array.isArray(deviceRuns)||!deviceRuns.length)return '';
    const path=spec.userFlow?.map(step=>step.trigger?.label).filter(Boolean)||[];
    const expected=spec.mobileJourney?.steps?.at(-1)?.value;
    const cards=deviceRuns.filter(run=>rows.some(row=>row.label==='에뮬레이터 · '+run.device)).map(run=>{
      const journey=run.scenarios.find(item=>item.kind==='journey');
      const result=run.ok?t('통과','Passed'):t('수정 필요','Needs changes');
      const size=run.width&&run.height?' · '+run.width+' × '+run.height:'';
      const summary=journey?.ok&&expected?[...path,expected].map(h).join(' → '):'';
      const failed=run.scenarios.find(item=>!item.ok);
      return '<div><b>'+h(run.device+size)+'</b>'+badge(result,run.ok?'green':'amber')+
        (journey?'<p>'+h(journey.label)+'</p>':'')+(summary?'<small>'+summary+'</small>':'')+
        (failed?'<p>'+h(failed.detail)+'</p>':'')+'</div>';
    });
    if(!cards.length)return '';
    return '<section data-mobile-review><h3>'+t('에뮬레이터 실행 결과','Mobile emulator results')+'</h3><div class="mobile-review-devices">'+cards.join('')+'</div></section>';
  }
  function androidCandidate(p,phase){
    if(C.workspace?.androidEmulator!==1||!['ios','android'].includes(p.target)||p.mobileReviewVersion!==1
      ||!p.generatedSpec?.mobileJourney?.steps?.length)return null;
    if(phase==='prototype'&&p.stage>=2&&p.prototypeHtml)return {...p,stage:2,generatedHtml:p.prototypeHtml};
    if(phase==='final'&&p.stage>=4&&p.generatedHtml)return {...p};
    return null;
  }
  function androidStatus(candidate,phase){
    const run=androidRun;
    const matches=run?.projectId===candidate.id&&run.subject===C.workspace.subject&&run.phase===phase
      &&run.journeyKey===JSON.stringify(candidate.generatedSpec.mobileJourney)&&run.source===E.renderArtifact(candidate);
    const deviceInUse=run?.status==='running';
    const status=matches?run.status:'';
    const message=matches?run.message:deviceInUse?t('다른 화면을 검사하고 있습니다.','Another screen is being checked.'):'';
    return {deviceInUse,status,message};
  }
  function androidPanel(p,phase){
    const candidate=androidCandidate(p,phase);
    if(!candidate)return '';
    const {deviceInUse,status,message}=androidStatus(candidate,phase);
    const name=phase==='prototype'?t('기능 초안','prototype'):t('최종본','final build');
    return '<section class="android-device-review" data-android-review="'+phase+'"><h3>'+t('Android 가상 기기','Android virtual device')+'</h3>'+
      '<p>'+t('이 PC의 Android 가상 기기에서 Chrome으로 '+name+'을 열고 기획한 동선을 실행합니다.',
        'Open this '+name+' in Chrome on a local Android virtual device and run the planned journey.')+'</p>'+
      btn('android-emulator',t('Android 가상 기기에서 확인','Check on an Android virtual device'),'quiet','data-phase="'+phase+'"'+(deviceInUse?' disabled':''))+
      '<p role="status" data-state="'+status+'">'+h(message)+'</p></section>';
  }
  function refreshAndroidPanel(){
    const panel=root.querySelector('[data-android-review]');
    const p=project();
    if(!panel||!p)return;
    const phase=panel.dataset.androidReview,candidate=androidCandidate(p,phase);
    if(!candidate){panel.remove();return;}
    const {deviceInUse,status,message}=androidStatus(candidate,phase);
    panel.querySelector('button').disabled=deviceInUse;
    const output=panel.querySelector('[role=status]');
    output.dataset.state=status;
    output.textContent=message;
  }
  async function runAndroidEmulator(p,phase){
    const candidate=androidCandidate(p,phase);
    if(!candidate||androidRun?.status==='running')return;
    const journey=p.generatedSpec.mobileJourney;
    const run={subject:C.workspace.subject,projectId:p.id,phase,journeyKey:JSON.stringify(journey),source:E.renderArtifact(candidate),
      status:'running',message:t('Android 가상 기기를 준비하고 Chrome에서 동선을 실행하는 중입니다.','Preparing the Android virtual device and running the journey in Chrome.')};
    androidRun=run;
    refreshAndroidPanel();
    try{
      const font=await window.OfficeProjectFonts?.load(candidate.fontId);
      const html=font?E.renderArtifact(candidate,font):run.source;
      if(!html)throw Error(t('실행할 화면을 열 수 없습니다.','Could not open the generated screen.'));
      if(C.workspace?.subject!==run.subject)throw Error(t('작업 계정이 변경되었습니다.','The workspace account changed.'));
      const result=await C.api('android-emulator',{html,journey});
      const passed=result?.ok===true;
      run.status=passed?'passed':'failed';
      run.message=[passed?t('동선 통과','Journey passed'):t('동선 확인 실패','Journey failed'),result?.device,result?.detail].filter(Boolean).join(' · ');
    }catch(error){
      run.status='failed';
      run.message=t('가상 기기 검사를 마치지 못했습니다. ','The virtual device check could not finish. ')+error.message;
    }
    refreshAndroidPanel();
  }
  function content(p,step,editable){
    if(production(p))return window.OfficeDevelopment.content(p,step,{h,btn,busy:working(p)});
    const s=getSpec(p);
    if(step===0)return planningContent(p,editable);
    const evidence=()=>designEvidence(p,step);
    if(step===1)return wire(p,editable);
    const recheck = btn('recheck','현재 소스로 다시 검수','quiet','data-review="'+(step===2?'prototype':'final')+'" '+(working(p)?'disabled':''));
    if(step===2){
      const rows=p.poChecks||E.checks(p);
      const deviceRuns=p.prototypeDeviceRuns??(p.stage===2?p.browserReview?.deviceRuns:undefined);
      return mobileReview(s,deviceRuns,rows)+androidPanel(p,'prototype')+checks(p,rows)+evidence()+(p.prototypeHtml||p.generatedHtml?'<div class="actions">'+recheck+'</div><details class="disclosure"><summary>기능 초안 미리보기</summary><div class="frame-slot" data-version="prototype"></div></details>':'');
    }
    if(step===3){
      const preview=designPreview(p),selected=design(preview),chosenPage=Math.floor(selected.id/5);
      const batch=designPages.get(p.id)??chosenPage,enabled=canChangeDesign(p);
      const cards=E.designCandidates(preview,batch).map((d,i)=>{
        const picked=selected.id===d.id,tabbable=picked || (batch!==chosenPage && i===0);
        const label=d.layout==='focus'&&!d.name.startsWith('플로우')?t('플로우','Flow')+' · '+d.name:d.name;
        return `<div class="design-option">
          <button type="button" role="radio" aria-checked="${picked}" tabindex="${tabbable?0:-1}" class="design ${picked?'picked':''}" data-act="design" data-index="${d.id}" ${enabled?'':'disabled'}>
            <span class="design-thumb-space" aria-hidden="true"></span><span class="design-foot"><span><b>${h(label)}</b><small>${h(d.style)}</small></span><i aria-hidden="true">${picked?icon('check',13):''}</i></span>
          </button>
          <span class="design-thumb" inert aria-hidden="true" data-candidate-thumb="${d.id}"></span>
        </div>`;
      }).join('');
      const paging='<div class="actions">'+(batch?btn('batch',t('이전 5개','Previous five'),'quiet','data-dir="-1"'):'')+btn('batch',t('다른 5개 보기','Show five more'),'quiet','data-dir="1"')+(batch!==chosenPage?btn('selected-design',t('선택한 후보 보기','Show selected design'),'quiet'):'')+'</div>';
      const apply=p.designDraft && enabled?'<div class="actions design-apply">'+btn('apply-design',t('선택 변경 반영하고 다시 제작','Apply changes and rebuild'),'primary')+btn('cancel-design',t('선택 변경 취소','Discard changes'),'quiet')+'</div>':'';
      const status=!enabled?t('현재 작업이 끝나면 디자인을 변경할 수 있습니다.','Design selection is available when the current job finishes.'):hasFinalDesign(p)?t('선택을 바꾼 뒤 다시 제작을 눌러 결과에 반영하세요.','Choose a design, then apply your changes to rebuild the project.'):'';
      return '<div class="section-heading"><h3 id="design-candidates-title">'+t('디자인 후보','Design options')+'</h3><span class="mono">ROUND '+String(batch+1).padStart(2,'0')+'</span></div><div class="design-grid" role="radiogroup" aria-labelledby="design-candidates-title">'+cards+'</div>'+paging+(status?'<p class="muted">'+status+'</p>':'')+apply+'<div class="tokens"><b>선택한 시안</b><span>'+h(selected.name)+' · '+h(selected.font)+'</span><span>색상 '+selected.colors.map(c=>'<i style="background:'+col(c)+'"></i>'+h(c)).join(' ')+'</span></div>'+evidence();
    }
    const preview=finalAppFirst(p,step)?'':'<div class="section-heading"><h3>최종 미리보기</h3>'+badge(labels[p.target])+'</div><div class="frame-slot"></div>';
    const rows=E.checks(p);
    return storeSubmission(p)+preview+mobileReview(s,p.browserReview?.deviceRuns,rows)+androidPanel(p,'final')+evidence()+checks(p,rows)+'<div class="actions">'+recheck+'</div>'+sources(p)+(p.stage===5?release(p):'');
  }
  function storeSubmission(p){
    const guide=E.storeGuide(p.target,document.documentElement.lang);
    if(!guide)return '';
    const steps=guide.steps.map((s,i)=>`<li><details ${i===0?'open':''}><summary><span aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${h(s.title)}</summary><div><p>${h(s.detail)}</p>${s.commands.length?'<pre><code>'+s.commands.map(h).join('\n')+'</code></pre>':''}<a href="${h(s.url)}" target="_blank" rel="noopener noreferrer">${t('공식 안내 열기','Open official guide')} ↗</a></div></details></li>`).join('');
    return `<section class="store-submission" aria-labelledby="store-steps-title"><h3 id="store-steps-title">${h(guide.title)}</h3><p>${h(guide.intro)}</p><ol role="list">${steps}</ol></section>`;
  }
  function release(p){
    const dest={web:['Vercel','https://vercel.com/login'],ios:['App Store Connect','https://appstoreconnect.apple.com/'],android:['Google Play Console','https://play.google.com/console/']}[p.target];
    return '<div class="delivery"><h3>배포 인계</h3><p>'+h(p.target==='web'?'패키지를 내려받은 뒤 본인의 Vercel 계정에서 프로젝트를 연결하세요.':'개발자 계정에서 번들 식별자, 서명과 심사 정보를 등록하세요.')+'</p><div class="actions">'+btn('export',icon('download')+' 패키지 다운로드','primary')+'<a class="quiet" href="'+dest[1]+'" target="_blank" rel="noopener">'+dest[0]+' 로그인</a></div><label>배포 계정 또는 프로젝트 주소 <input id="destination" value="'+h(p.destination||'')+'" maxlength="250" placeholder="'+(p.target==='web'?'https://vercel.com/내-계정':'개발자 팀 또는 앱 식별자')+'"></label>'+btn('destination','인계 기록 저장','quiet')+'</div>';
  }
  function savedPreview(p,preferPrototype){
    if((preferPrototype||!p.generatedHtml?.trim())&&p.prototypeHtml?.trim())
      return {...p,stage:2,generatedHtml:p.prototypeHtml};
    return p.generatedHtml?.trim()?p:null;
  }
  function mountArtifactFrame(screen,preview){
    const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts allow-forms');f.title=t('생성한 서비스 미리보기','Generated app preview');f.referrerPolicy='no-referrer';
    const source=E.renderArtifact(preview)||(window.OfficeMaps?.prepare(preview.generatedHtml||'',preview)??preview.generatedHtml??'');
    const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'">';
    // Legacy artifacts may omit a head. Apply the preview policy before any project markup.
    const secured=source.replace(/^\s*(?:<!doctype\s+html\s*>)?/i,opening=>opening+(window.OfficeMaps?.policy(policy,source)||policy));
    f.dataset.moPickable='';
    f.addEventListener('load',()=>{if(picking)f.contentWindow?.postMessage({moPick:true},'*');});
    window.OfficeProjectFonts.frame(f,secured.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,meta=>meta+'<script>('+pickInPreview.toString()+')();<\/script>'),preview.fontId);screen.replaceChildren(f);
  }
  // Runs inside the sandboxed preview. While picking is on, the next click reports the element instead of using the app.
  function pickInPreview(){
    let on=false;
    const box=document.createElement('div');
    box.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #2f7cf6;background:#2f7cf622;border-radius:4px;display:none';
    const pick=e=>e.target instanceof Element?e.target.closest('button,a,input,select,textarea,label,[role=button],[role=tab],li,img,svg')||e.target:null;
    const clean=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,80);
    addEventListener('message',e=>{
      if(e.source!==parent||typeof e.data?.moPick!=='boolean')return;
      on=e.data.moPick;document.documentElement.style.cursor=on?'crosshair':'';
      if(on)document.documentElement.append(box);else{box.style.display='none';box.remove();}
    });
    addEventListener('mousemove',e=>{
      const el=on&&pick(e);if(!el)return;
      const r=el.getBoundingClientRect();
      Object.assign(box.style,{display:'block',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    },true);
    for(const type of ['pointerdown','mousedown','pointerup','mouseup','submit'])addEventListener(type,e=>{if(on)e.stopImmediatePropagation();},true);
    addEventListener('click',e=>{
      if(!on)return;
      e.preventDefault();e.stopImmediatePropagation();
      const el=pick(e);if(!el)return;
      const heading=[...document.querySelectorAll('h1,h2')].find(h=>h.checkVisibility?.()&&h.getBoundingClientRect().height>0);
      parent.postMessage({moPicked:{tag:el.tagName.toLowerCase(),role:clean(el.getAttribute('role')),
        label:clean(el.getAttribute('aria-label')||el.getAttribute('alt')||el.getAttribute('placeholder')),text:clean(el.innerText||el.value),heading:clean(heading?.innerText)}},'*');
    },true);
  }
  let picking=false;
  function setPicking(value){
    picking=value;
    for(const f of root.querySelectorAll('iframe[data-mo-pickable]'))f.contentWindow?.postMessage({moPick:value},'*');
    window.OfficeStageEdits.picking(value);
  }
  window.addEventListener('message',e=>{
    const picked=e.data?.moPicked;
    if(!picking||!picked||typeof picked!=='object'||![...root.querySelectorAll('iframe[data-mo-pickable]')].some(f=>f.contentWindow===e.source))return;
    const word=v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f「」]/g,' ').replace(/\s+/g,' ').trim().slice(0,80):'';
    const tag=word(picked.tag),role=word(picked.role);
    const kind=tag==='button'||role==='button'?t('버튼','button'):role==='tab'?t('탭','tab'):tag==='a'?t('링크','link'):['input','select','textarea','label'].includes(tag)?t('입력란','field'):
      ['img','svg'].includes(tag)?t('그림','image'):/^h[1-6]$/.test(tag)?t('제목','heading'):tag==='li'?t('목록 항목','list item'):t('요소','element');
    const name=word(picked.text)||word(picked.label),screen=word(picked.heading);
    setPicking(false);
    window.OfficeStageEdits.attach((screen&&screen!==name?t('‘'+screen+'’ 화면의 ','On “'+screen+'”: '):'')+kind+(name?' 「'+name+'」':''));
  });
  root.addEventListener('mo-pick-request',()=>{
    if(picking)return setPicking(false);
    const p=project();if(!p)return;
    const step=focused===null?Math.min(p.stage,4):Math.min(focused,p.stage,4);
    if(root.querySelector('#project-board')?.hidden)showBoard(p,step,true,true);
    root.querySelector('#project-board [data-board-mode="app"]')?.click();
    if(!root.querySelector('iframe[data-mo-pickable]'))return say(t('실행 화면이 만들어진 뒤에 요소를 고를 수 있어요.','You can pick an element once the app preview exists.'));
    setPicking(true);
    say(t('보드의 앱 화면에서 바꿀 곳을 누르세요. 다시 누르면 취소됩니다.','Click the part to change in the app preview. Press the button again to cancel.'));
  });
  function frame(slot,p){
    const preview=savedPreview(p,slot.dataset.version==='prototype');
    if(!preview){
      slot.textContent=t('제작을 마치면 여기에서 앱을 열어볼 수 있습니다.','Your app will appear here after the build.');
      return;
    }
    if(p.target!=='web'){
      const {shell,screen}=window.OfficeBoard.deviceShell(p.target);
      slot.replaceChildren(shell);
      mountArtifactFrame(screen,preview);
      return;
    }
    const screen=document.createElement('div');
    screen.className='board-runtime-screen';
    slot.classList.add('board-runtime-web');
    slot.replaceChildren(screen);
    mountArtifactFrame(screen,preview);
  }
  function connectionIssue(p){
    if(!p.error)return '';
    if(/^(?:Failed to fetch|Load failed|NetworkError(?: when attempting to fetch resource\.?)?|Network request failed|fetch failed)$/i.test(p.error.trim()))
      return t('작업실 또는 실행기에 연결하지 못했습니다. 인터넷 연결과 실행기 창을 확인하고 브라우저의 로컬 네트워크 접근을 허용한 뒤 다시 연결하세요.','The studio or launcher could not be reached. Check your internet connection, open the launcher, allow local network access, then reconnect.');
    return C.connectionMessage?.(p.errorCode)||'';
  }
  function retryIssue(p){
    if(p.errorCode==='visual_assets_waiting')return '<div class="issue"><b>'+t('이미지 생성 대기','Waiting for artwork')+'</b><p>'+h(p.error)+'</p>'+btn('artwork-settings',t('그림 목록 보기','View artwork list'),'quiet')+
      // Continuing without an approval only raises this same notice again.
      (p.visualAssetApproval?.remaining?btn('retry',t('제작 계속','Continue build'),'quiet'):'')+'</div>';
    // A supervisor review is long and technical. Lead with what the retry does and keep the review one click away.
    if(p.errorCode==='supervision_blocked')return '<div class="issue"><b>'+t('감독이 보완을 요청했어요','The supervisor asked for changes')+'</b><p>'+
      t('다시 시도를 누르면 담당 에이전트가 감독 의견을 반영해 이 단계를 다시 만듭니다.','Retry sends the review back to the assigned agent, which rebuilds this stage.')+'</p>'+
      btn('retry',t('다시 시도','Retry'),'quiet')+'<details class="disclosure"><summary>'+t('감독 의견 보기','Read the review')+'</summary><p>'+h(p.error)+'</p></details></div>';
    const connection=connectionIssue(p);
    const heading=connection?t('작업실 연결을 확인해 주세요','Check your studio connection'):t('이 단계에서 멈췄어요','Review required to continue');
    const action=connection?t('다시 연결하고 이어가기','Reconnect and resume'):t('다시 시도','Retry');
    const help=connection&&p.stage===4&&p.target!=='web'?'<p>'+t('연결되면 저장된 최종 화면의 출시 검수를 이어갑니다. 스토어 제출은 패키지 준비 후 본인의 개발자 계정에서 진행합니다.','Once connected, release review resumes using your saved final screens. Submit through your developer account after the package is ready.')+'</p>':'';
    return '<div class="issue"'+(connection?' data-connection-issue':'')+'><b>'+heading+'</b><p>'+h(connection||p.error)+'</p>'+help+btn('retry',action,'quiet')+'</div>';
  }
  const boardPreferences=new Map();
  function syncWireSelection(){
    const selected=root.querySelector('#project-board [data-layer][aria-pressed="true"]')?.dataset.layer;
    for(const row of root.querySelectorAll('[data-act="wire-screen"]'))row.setAttribute('aria-pressed',String(row.dataset.screenIndex===selected));
  }
  root.addEventListener('mo-wire-selection',syncWireSelection);
  function boardOpen(id,step){
    if(boardPreferences.has(id))return boardPreferences.get(id);
    let saved;
    try{saved=sessionStorage.getItem('mo.board.open.'+id);}catch{}
    return saved===null||saved===undefined?step===1||matchMedia('(min-width: 1000px)').matches:saved==='yes';
  }
  function placeComposer(){
    const composer=root.querySelector('.stage-edits'),anchor=root.querySelector('[data-edit-anchor]'),column=root.querySelector('.board-column');
    if(!composer||!anchor)return;
    const docked=Boolean(column&&!column.hidden);
    (docked?column:anchor).append(composer);
    composer.classList.toggle('docked',docked);
  }
  function showBoard(p,step,open,remember=false){
    const grid=root.querySelector('.project-grid'),host=document.getElementById('project-board'),button=root.querySelector('[data-act="toggle-board"]');
    if(!host||!button)return;
    if(remember){
      boardPreferences.set(p.id,open);
      try{sessionStorage.setItem('mo.board.open.'+p.id,open?'yes':'no');}catch{}
    }
    button.setAttribute('aria-expanded',String(open));
    const label=step===1?(open?t('와이어프레임 접기','Hide wireframes'):t('와이어프레임 보기','Show wireframes')):(open?t('디자인 보드 접기','Hide design board'):t('디자인 보드 보기','Show design board'));
    button.innerHTML=icon('screen',16)+' '+label;
    grid.classList.toggle('with-board',open); host.hidden=!open; host.parentElement.hidden=!open;
    placeComposer();
    if(open&&!host.childElementCount){
      releaseBoard=mountProjectBoard(host,p,step,true);
    }else if(!open&&host.childElementCount){
      releaseBoard?.();releaseBoard=undefined;host.replaceChildren();
    }
    if(step===1)syncWireSelection();
  }
  function detail(p){
    const workflowFocus=window.OfficeWorkflowView.capture(root,p.id);
    const wireSectionsOpen=workflowFocus?[...root.querySelectorAll('[data-wire-section][open]')].map(row=>row.dataset.wireSection):[];
    const stageFoldsOpen=workflowFocus&&root.querySelector('[data-stage-fold]')?[...root.querySelectorAll('[data-stage-fold][open]')].map(row=>row.dataset.stageFold):null;
    const showArtwork=root.querySelector('[data-workflow-project]')?.dataset.workflowProject===p.id&&root.querySelector('[data-visual-items]')?.open;
    const current=Math.min(p.stage,4),step=focused===null?current:Math.min(focused,current),active=p.stage<5,editable=active&&step===current&&p.mode==='guided'&&!working(p);
    const issue=p.error&&!oldAnswerWarning(p);
    const banner=held.includes(p.id)?'<div class="activity"><i class="spin"></i><div><b>'+t('앞선 제작이 끝나기를 기다리고 있어요','Waiting for an earlier build to finish')+'</b><small>'+t('한 번에 '+runLimit+'개까지 함께 만들고, 자리가 나면 자동으로 시작합니다.','Up to '+runLimit+' projects build at once. This one starts when a slot opens.')+'</small></div></div>':working(p)&&doing(p)?'<div class="activity"><i class="spin"></i><div><b>'+h(doing(p))+'</b><small>연결한 컴퓨터에서 작업하고 있어요.</small></div></div>':issue?retryIssue(p):'';
    const canAdvance=editable&&!issue&&(p.planned||production(p));
    const canResume=active&&step===current&&p.mode==='auto'&&!working(p)&&!held.includes(p.id)&&!p.paused&&!p.error;
    const guidedAction=production(p)?['기술 명세 승인','프로젝트 파일 생성','격리 검수 실행','인터페이스 확인','최종 ZIP 검수'][step]:step===0?'<span>'+planningButton(p)+'</span>':['','와이어프레임 승인','검수 확인','이 디자인으로 제작','최종 검수 실행'][step];
    const actions=canAdvance||canResume?'<div class="advance">'+btn('advance',canResume?'제작 계속 진행':icon('check',16)+guidedAction,'primary')+'</div>':'';
    shell('<div class="title"><div><div class="eyebrow">PROJECT WORKSPACE</div><h1>'+h(p.name||p.brief)+'</h1><p>'+h(labels[p.target])+' · '+(p.mode==='auto'?'질문 없이 자동 진행':'질문하며 진행')+'</p></div>'+(p.stage===5?badge('패키지 준비 완료','green'):p.mode==='auto'?btn('pause',icon(paused?'play':'pause',15)+(paused?' 계속 진행':' 단계 후 일시정지'),'quiet'):'')+'</div><div class="steps">'+short.map((s,i)=>'<button class="'+(step===i?'here ':'')+(i<p.stage?'done':'')+'" data-act="step" data-step="'+i+'" '+(i>current?'disabled':'')+'><i>'+(i<p.stage?icon('check',13):i+1)+'</i>'+s+'</button>').join('')+'</div><div class="project-grid"><section class="stage-panel"><header>'+avatar(step)+'<div><small>'+roles[step]+'</small><h2>'+stages[step]+'</h2></div>'+badge(p.stage===5||step<p.stage?'완료':working(p)?'작업 중':p.mode==='guided'?'확인 대기':paused?'일시정지':'진행 중')+'</header>'+banner+content(p,step,editable)+actions+'</section><div class="side-panels"><section class="office-mini"><div class="section-heading"><h3>팀 작업실</h3><i class="lamp"></i></div><div class="office-role-portrait">'+avatar(current,true)+'</div><small>'+h(active?roles[current]+' 담당 단계':'모든 단계 종료')+'</small></section><section class="timeline"><h3>'+icon('log')+' 작업 기록</h3>'+(p.log||[]).slice().reverse().map(l=>'<article><i style="background:'+colors[Math.min(4,l.stage)]+'"></i><small>'+time(l.at)+'</small><b>'+h(l.title)+'</b><p>'+h(l.detail)+'</p></article>').join('')+'</section></div></div>','프로젝트 작업실');
    const workflow=window.OfficeWorkflowView.render(p,{lang:locale.lang,busy:doing(p),storage:storage.status?.(p.id)});
    if(production(p)){
      root.querySelector('.steps').insertAdjacentHTML('afterend',workflow);
      root.querySelector('.timeline').insertAdjacentHTML('afterbegin',window.OfficeModelUsage.receipts(p));
      window.OfficeDevelopment.mount(root,p);
      return;
    }
    if(step===1){
      const grid=root.querySelector('.project-grid'),side=grid.querySelector('.side-panels');
      grid.classList.add('wire-workspace');
      side.insertAdjacentHTML('afterbegin',wireFold('history',workflow)+wireFold('team')+wireFold('references',designEvidence(p,step)));
      side.querySelector('[data-wire-section="history"]').append(side.querySelector('.timeline'));
      side.querySelector('[data-wire-section="team"]').append(side.querySelector('.office-mini'));
      for(const key of wireSectionsOpen)grid.querySelector('[data-wire-section="'+key+'"]').open=true;
    }else{
      root.querySelector('.steps').insertAdjacentHTML('afterend',workflow);
    }
    if(finalAppFirst(p,step)){
      const workflow=root.querySelector('[data-workflow-history]');
      workflow.id='project-workflow-history';workflow.tabIndex=-1;
      const desktop=p.target==='web';
      const name=desktop?t('완성 웹서비스','Finished web app'):t('완성 앱','Finished app');
      workflow.insertAdjacentHTML('beforebegin','<section class="finished-project" data-finished-project data-device="'+(desktop?'web':'phone')+'" aria-labelledby="finished-project-title">'+
        '<header><h2 id="finished-project-title">'+name+'</h2>'+btn('show-workflow',t('제작 과정 보기','View production history'),'quiet','aria-controls="project-workflow-history"')+'</header><div class="frame-slot"></div></section>');
    }
    if(finalAppFirst(p,step)&&C.workspace?.deployVersion===1){
      const deployPanel=document.createElement('section');
      deployPanel.dataset.projectDeploy='';
      root.querySelector('[data-finished-project]').after(deployPanel);
      window.OfficeProjectDeploy?.mount(deployPanel,p);
    }
    releaseWorkflow=window.OfficeWorkflowView.mountComparison?.(root,p);
    window.OfficeWorkflowView.restore(root,workflowFocus);
    if(step!==3&&p.uiMockOrder==='image-first'&&window.OfficeUIMock.validRules(p.uiMockRules,p.uiMockReference?.digest))
      root.querySelector('[data-workflow-history]').append(window.OfficeUIMockPicker.rulesView(p.uiMockRules));
    if(step>=1){
      const title=root.querySelector('.title'),otherAction=title.children[1],boardActions=document.createElement('div');
      boardActions.className='board-project-actions';
      boardActions.innerHTML=btn('toggle-board','','quiet board-toggle','aria-controls="project-board"');
      if(otherAction)boardActions.append(otherAction);
      title.append(boardActions);
      const host=document.createElement('section');
      host.id='project-board';host.setAttribute('aria-label',step===1?t('와이어프레임','Wireframes'):t('디자인 보드','Design board'));
      // The board and the edit request share one column, so the request box stays beside the screen it changes.
      const column=document.createElement('div');column.className='board-column';column.append(host);
      root.querySelector(step===1?'.stage-panel':'.side-panels').before(column);
      showBoard(p,step,boardOpen(p.id,step));
    }
    root.querySelector('.timeline').insertAdjacentHTML('afterbegin',window.OfficeModelUsage.receipts(p));
    const editor=document.createElement('section');editor.dataset.editAnchor='';
    root.querySelector('.stage-panel').append(editor);
    if(step===3){
      if(p.visualAssetsVersion===1){
        editor.insertAdjacentHTML('beforebegin',visualPanel(p));
        const items=root.querySelector('[data-visual-items]');if(showArtwork&&items)items.open=true;
      }
      const slot=document.createElement('section');slot.dataset.uiMockHost='';editor.before(slot);mountUIMock(slot,p);
    }
    const imageStage=window.OfficeDesignImages.stageFor(step);
    if(imageStage&&p.visualAssetsVersion!==1)editor.insertAdjacentHTML('beforebegin',window.OfficeDesignImages.panel(p,imageStage,C.workspace?.imageGenerationAvailable===true,imageWork.has(p.id),working(p)));
    const composer=document.createElement('section');editor.append(composer);
    window.OfficeStageEdits.mount(composer,p,step,(...args)=>submitRevision(p,...args),say,step>=2&&Boolean(savedPreview(p,step===2)));
    if(picking)setPicking(false);
    placeComposer();
    const failedEdit=p.stageRequests?.find(row=>row.state==='failed');
    if(failedEdit && failedEdit.stage!==step){
      const alert=document.createElement('div');alert.className='issue';
      alert.innerHTML='<b>'+h(stages[failedEdit.stage])+' 단계의 수정 요청을 확인해 주세요.</b>'+btn('step','수정 요청 확인','quiet','data-step="'+Number(failedEdit.stage)+'"');
      editor.before(alert);
    }
    if(step===3 && p.generatedHtml && p.stageRequests?.some(row=>row.stage===3&&row.state==='applied')){
      const preview=document.createElement('details');preview.className='disclosure';preview.open=true;
      preview.innerHTML='<summary>수정한 디자인 미리보기</summary><div class="frame-slot"></div>';editor.before(preview);
    }
    for(const slot of root.querySelectorAll('.frame-slot'))frame(slot,p);
    const stageHeader=root.querySelector('.stage-panel > header');
    const team=root.querySelector('[data-wire-section="team"]');
    const crew=window.OfficeSpecialists.panel(p,step,C.workspace?.specialistWorkflowVersion===1,!working(p)&&!imageWork.has(p.id),h)
      +stageCrew(p,step)+window.OfficeSupervisor.report(p,step,h,C.workspace?.agentWorkflowVersion);
    if(team)team.insertAdjacentHTML('beforeend',crew);
    else{
      // Outside the wireframe stage these notes used to fill the column before the stage's own work. Keep them one click away.
      const spec=p.planned?getSpec(p):null;
      stageHeader.insertAdjacentHTML('afterend',(spec&&step>=2?stageFold('requirements',window.OfficeFeaturePlan.requirements(spec,p.brief)):'')+stageFold('team',crew));
      const side=root.querySelector('.side-panels');
      side.insertAdjacentHTML('afterbegin',stageFold('history'));
      side.querySelector('[data-stage-fold="history"]').append(side.querySelector('.timeline'));
      // A blocked review is something the owner must read, so that fold starts open.
      const blocked=Boolean(root.querySelector('.supervision-verdict[data-verdict="blocked"]'));
      for(const fold of root.querySelectorAll('[data-stage-fold]'))fold.open=fold.dataset.stageFold==='team'&&blocked||Boolean(stageFoldsOpen?.includes(fold.dataset.stageFold));
    }
    if(step===3){
      const system=root.querySelector('.tokens');
      const candidate=designPreview(p);
      const batch=designPages.get(p.id)??Math.floor(design(candidate).id/5);
      releaseCandidates=window.OfficeBoard.mountCandidates(root.querySelector('.design-grid'),candidate,getSpec(p),E.designs(candidate,batch));
      window.OfficeKitCatalog.projectControl(system,candidate,design(candidate),canChangeDesign(p)?async value=>{
        try{await setDesignChoice(p,{designKit:value||null});}
        catch(err){say(err.message);}
      }:null);
      const palette=design(candidate).colors,paletteName=paletteLabel(candidate);
      const chips=palette.map(c=>'<i style="background:'+col(c)+'"></i>').join('');
      system.insertAdjacentHTML('beforebegin','<div class="project-key"><span class="project-palette-chips" aria-hidden="true">'+chips+'</span><b>'+t('프로젝트 키컬러','Project key color')+'</b><small>'+h(paletteName)+' · '+h(palette[2])+'</small>'+(canChangeDesign(p)?btn('keycolor',t('색 조합 고르기','Choose palette'),'quiet'):'')+'</div>');
      if(T.applies(T.members[12],p))system.insertAdjacentHTML('afterend',mediaHandoff(p));
      window.OfficeProjectFonts.control(system,candidate,design({...candidate,fontId:null}).font,canChangeDesign(p)?async fontId=>{
        try{await setDesignChoice(p,{fontId});}catch(error){say(error.message);}
      }:null);
    }
    const tokens=root.querySelector('.tokens');
    if(tokens){
      const d=design(designPreview(p)).tokens,grid=window.OfficeDesignLibrary.layoutGrid,metrics=document.createElement('span');
      metrics.textContent=t(
        '키라인 '+d.keyline+'px · 데스크톱 '+grid.desktop.columns+'열 · 모바일 '+grid.mobile.columns+'열 · 콘텐츠 '+d.columns+'열 · 간격 '+d.gap+'px · 모서리 '+d.radius+'px',
        'Keyline '+d.keyline+'px · Desktop '+grid.desktop.columns+' columns · Mobile '+grid.mobile.columns+' columns · Content '+d.columns+' column'+(d.columns===1?'':'s')+' · Gap '+d.gap+'px · Radius '+d.radius+'px');
      tokens.append(metrics);
    }
  }
  const revisionWrites=new Map();
  async function submitRevision(p,stage,text,id=crypto.randomUUID(),action='new',designChoice){
    const change=window.OfficeStageEdits.change(stage,text,id,action,designChoice,p.stage===5&&stage===4&&Boolean(p.generatedHtml));
    const enqueue=async lock=>{
      if(!lock)throw new Error('다른 탭에서 이 프로젝트를 작업 중입니다. 입력한 내용을 보관했습니다.');
      const write=action==='cancel'?storage.write(p,record=>{
        record.stageRequests=change(record.stageRequests||[]);
        if(record.revisionCandidate?.id===id||record.revisionReview?.id===id)delete record.revisionCandidate;
        if(record.revisionReview?.id===id)delete record.revisionReview;
      }):storage.save(p,change);
      revisionWrites.set(p.id,write);
      try{await write;}finally{if(revisionWrites.get(p.id)===write)revisionWrites.delete(p.id);}
    };
    if(working(p) || !navigator.locks)await enqueue(true);
    else await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},enqueue);
    render();
    if(action==='cancel'){
      if(!working(p) && (window.OfficeStageEdits.pending(p)||(p.mode==='auto'&&!p.paused&&!p.error&&!window.OfficeStageEdits.failed(p)&&p.stage<5)))
        void execute(p).catch(e=>say(e.message));
      return;
    }
    say('요청을 저장했습니다. 진행 중인 작업이 끝나면 반영합니다.');
    if(!working(p))void execute(p).catch(e=>say(e.message));
  }
  async function applyRevision(p,row){
    const edits=window.OfficeStageEdits;
    runs.set(p.id,row.newVersion?t('현재 앱의 새 버전을 만들고 있어요','Building a new version of your app'):stages[row.stage]+' 수정 요청을 반영하고 있습니다');render();
    let update;
    try {
      const supervised=C.workspace?.agentWorkflowVersion===1;
      const key=supervised?await window.OfficeSupervisor.fingerprint({input:apiInput(p),row:[row.id,row.text,row.stage,row.designChoice,...(row.newVersion?[true]:[])]}):null;
      const rejected=p.revisionReview?.id===row.id&&p.revisionReview.status==='blocked';
      if(supervised&&!rejected&&p.revisionCandidate?.key===key)update=p.revisionCandidate.update;
      else {
        const feedback=rejected?[p.revisionReview.summary,...p.revisionReview.findings]
          .map(detail=>({label:'감독 보완 요청',ok:false,detail})):[];
        if(row.stage===3)await studyDesign(p);
        const upgraded=row.stage===3&&needsRichPalette(p);
        const candidate=await edits.regenerate(upgraded?{...p,paletteVersion:2}:p,row,{api:(name,input,target=p)=>modelCall(target.appRevision||target.visualAssetsVersion===1?target:p,name,feedback.length?{...input,checks:[...(input.checks||[]),...feedback]}:input),
          input:apiInput,build:storeBuild,verify:verifyAndRepair,review:reviewRelease});
        update=Object.fromEntries(Object.entries(candidate).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(p[k])));
        if(upgraded)update.paletteVersion=2;
        if(supervised){p.revisionCandidate={key,id:row.id,update};delete p.revisionReview;await storage.save(p);}
      }
      if(supervised){
        const candidate={...p,...update,stage:row.stage,stageRequests:[...edits.applied(p.stageRequests),{...row,state:'applied'}]};
        await supervise(candidate,row.stage,{original:p,revisionId:row.id});
      }
    }catch(e){
      const text=e.message||'수정본을 확인하지 못했습니다.';
      p.stageRequests=p.stageRequests.map(r=>r.id===row.id?{...r,state:'failed',error:text}:r);
      await storage.save(p);
      if(view==='project'&&currentId===p.id)focused=row.stage;
      say(text);return false;
    }
    const snapshot=edits.backup(p,update.visualAssetFiles),previous=Object.fromEntries(Object.keys(update).map(key=>[key,p[key]]));
    const lastBackup=p.previousArtifact,previousError=p.error;
    const supervisionBackup={agentReviews:p.agentReviews,revisionCandidate:p.revisionCandidate,revisionReview:p.revisionReview,pendingSupervision:p.pendingSupervision};
    const entry={stage:row.stage,title:row.newVersion?t('새 버전 완성','New version ready'):'수정 요청 반영',detail:row.text,at:Date.now()};
    p.stageRequests=p.stageRequests.map(r=>r.id===row.id?{...r,state:'applied',at:entry.at,error:''}:r);
    Object.assign(p,update,{previousArtifact:snapshot,error:''});p.log=[...(p.log||[]),entry];
    if(C.workspace?.agentWorkflowVersion===1){
      p.agentReviews=Object.fromEntries(Object.entries(p.agentReviews||{}).filter(([stage])=>Number(stage)<row.stage));
      if(p.revisionReview?.id===row.id)p.agentReviews[row.stage]=p.revisionReview;
      delete p.revisionCandidate;delete p.revisionReview;delete p.pendingSupervision;
    }
    try{await storage.save(p);}catch(e){
      Object.assign(p,previous,supervisionBackup,{previousArtifact:lastBackup,error:previousError});
      p.stageRequests=p.stageRequests.map(r=>r.id===row.id?row:r);p.log=p.log.filter(item=>item!==entry);throw e;
    }
    if(row.newVersion&&p.stage===5)void window.OfficeProjectDeploy?.onRelease(p).catch(()=>{});
    if(view==='project'&&currentId===p.id)focused=row.stage;
    announce(entry.title); return true;
  }
  function updateEstimate(){
    const suggestion=root.querySelector('#project-type option[value="auto"]');
    if(suggestion)suggestion.textContent=t('추천','Suggested')+' · '+window.OfficeProjectTypes.names[window.OfficeProjectTypes.suggest(draft)];
    const display=root.querySelector('[data-usage-forecast]');
    if(display)display.textContent=window.OfficeModelUsage.figures(draft,mode,projects);
  }
  async function modelCall(p,kind,input){
    const original=projects.find(item=>item.id===p.id)||p;
    if(['supervise','review'].includes(kind)&&input.html&&p.uiMockOrder==='image-first'&&window.OfficeUIMock.validRules(p.uiMockRules,p.uiMockReference?.digest))
      input={...input,uiMockRules:p.uiMockRules};
    if(kind==='build'&&['final','repair'].includes(input.phase)&&p.uiMockReference){
      if(C.workspace?.uiMockReferenceVersion!==1)throw Error(t('첨부한 시안으로 제작하려면 최신 실행기로 다시 연결해 주세요.','Reconnect with the updated launcher to build from your attached reference.'));
      const rules=p.uiMockOrder==='image-first'?await readMockRules(original):null;
      if(rules&&original!==p)p.uiMockRules=rules;
      input={...input,uiMockReference:p.uiMockReference,...(rules?{uiMockRules:rules}:{})};
    }
    if(C.workspace?.agentWorkflowVersion===0)throw new Error(t('단계별 에이전트 감독을 사용하려면 최신 나오너 실행기로 다시 연결해 주세요.','Reconnect the updated MO launcher to run supervised jobs.'));
    const repair=input.html&&(input.phase==='repair'||input.checks?.some(row=>!row.ok));
    const workerId=kind==='build'?(repair?'repair':input.phase==='prototype'?'prototype':'implementation'):kind==='review'?'release':kind==='supervise'?'supervisor':'plan';
    if(kind==='build'&&['final','repair'].includes(input.phase)&&p.visualAssetsVersion===1){
      const artworkProject=p.appRevision?p:original;
      // A new version owns its files until the verified candidate is committed.
      await plannedArtwork(artworkProject,input.design,p.appRevision?async()=>{}:undefined);
      if(!Array.isArray(input.spec?.visualAssets))input={...input,spec:{...input.spec,visualAssets:visuals.inventory(artworkProject)}};
      if(artworkProject!==p)p.visualAssetFiles=Object.fromEntries(visuals.inventory(artworkProject).map(slot=>[slot.id,visuals.matchingFile(artworkProject,slot,input.design)]));
    }
    const stage=workflowStages.get(original)??p.stage;
    const inspecting=kind==='specialist'&&input.inspectUIMock===true;
    const role=inspecting?t('UI 디자이너 · 시안에서 규칙 읽기','UI designer · read mockup rules'):window.OfficeSupervisor.workerName(workerId);
    const task=inspecting?t('첫 화면의 배치와 크기를 읽고 있어요.','Reading the layout and dimensions of the first screen.'):doing(p)||p.name||p.brief;
    const key=kind+'-'+await window.OfficeSupervisor.fingerprint(input);
    const resume=inspecting&&original.workflowHistory?.some(row=>row.key===key&&row.stage===stage&&(row.state==='working'||row.resumePending));
    const action=history?.start(original,{stage,key,kind:'agent',title:role,detail:task});
    if(action){await storage.save(original);render();}
    let result;
    try{
      result=await withLiveAssignment(p,role,task,()=>window.OfficeVisualAssets.modelRequest(C.api,kind,input,undefined,Boolean(resume),action?.id));
    }catch(error){
      // A disconnected call can still finish on the launcher. Keep its durable ID for a retry.
      history?.finish(action,error.transport?'waiting':'failed',error.message);
      if(action&&error.transport)action.resumePending=true;
      throw error;
    }
    history?.finish(action,kind==='supervise'&&result.passed===false?'failed':'done',
      (inspecting?result.uiMockRules?.observations?.[0]:'')||result.summary||result.usage?.model||task,undefined,result.appliedSkills);
    if(action&&result.usedUIMockReference===true)action.usedUIMockReference=true;
    window.OfficeModelUsage.record(original,kind,result.usage);
    const worker=window.OfficeSupervisor.workerName(result.worker);
    if(worker&&kind!=='supervise')addLog(original,worker+' · '+t('작업 완료','Task completed'),result.usage?.model||'');
    return result;
  }
  async function readMockRules(p){
    const reference=p.uiMockReference,tools=window.OfficeUIMock;
    if(tools.validRules(p.uiMockRules,reference.digest))return p.uiMockRules;
    if(C.workspace?.uiMockProviderVersion!==1)throw Error(t('시안 규칙을 읽으려면 최신 실행기로 다시 연결하세요.','Reconnect the latest launcher to read mockup rules.'));
    const result=await modelCall(p,'specialist',{projectId:p.id,brief:p.brief,target:p.target,roleId:'bora',specialistStage:3,purpose:'첫 화면에서 디자인 규칙 읽기',inspectUIMock:true,uiMockReference:reference});
    if(!tools.validRules(result.uiMockRules,reference.digest))throw Error(t('이 시안에서 읽은 규칙을 확인할 수 없어요.','The design rules could not be verified for this image.'));
    p.uiMockRules=result.uiMockRules;
    await storage.save(p);
    return p.uiMockRules;
  }
  function handoffInput(p,stage){
    const input=apiInput(p);
    const wirePlan=stage===1&&!p.generatedHtml;
    const checks=stage>0&&!wirePlan?E.checks(p):[];
    return {...input,handoffStage:stage,checks,handoffArtifact:wirePlan?'wireframe-plan':undefined,
      releaseEvidence:stage===4?{verified:p.research?.verified===true,sourceCount:p.research?.sources?.length||0,
        blockers:p.research?.blockers||[],sources:(p.research?.sources||[]).map(s=>({title:s.title,url:s.url,claim:s.claim}))}:undefined};
  }
  async function supervise(p,stage,{checkpoint=false,original=p,revisionId}={}){
    if(C.workspace?.agentWorkflowVersion!==1)return;
    const input=handoffInput(p,stage),key=await window.OfficeSupervisor.fingerprint(input);
    const existing=revisionId?original.revisionReview:original.agentReviews?.[stage];
    if(existing?.key===key&&existing.status==='passed'&&(!revisionId||existing.id===revisionId))return;
    if(checkpoint){
      p.pendingSupervision={stage,key};
      await storage.save(p);
    }
    runs.set(p.id,t('감독이 다음 단계로 넘어가도 되는지 확인하고 있어요','The supervisor is checking the handoff'));render();
    const defects=input.checks.filter(c=>!c.ok&&c.severity==='block');
    // The prototype handoff can carry functional defects to the following QA stage.
    // A final artifact or a QA handoff must pass the independent browser checks.
    const localBlock=stage>=2&&defects.length>0;
    const result=localBlock?{passed:false,summary:t('브라우저 검사를 통과하지 못했습니다.','Browser checks failed.'),
      findings:defects.map(c=>c.label+' · '+c.detail)}:await modelCall(original,'supervise',stage===3?{...input,screenCaptureId:await currentCapture(p)}:input);
    if(typeof result.passed!=='boolean'||!result.summary||!Array.isArray(result.findings))throw new Error(t('감독 검토 결과를 확인할 수 없습니다. 다시 시도해 주세요.','The supervisor returned an incomplete review. Retry this handoff.'));
    const receipt={key,stage,status:result.passed?'passed':'blocked',summary:result.summary,findings:result.findings,at:Date.now(),source:localBlock?'browser':'supervisor'};
    if(revisionId)original.revisionReview={...receipt,id:revisionId};
    else original.agentReviews={...original.agentReviews,[stage]:receipt};
    addLog(original,t('감독 · ','Supervisor · ')+(result.passed?t('인계 승인','Handoff approved'):t('보완 요청','Changes requested')),result.summary);
    if(!result.passed)throw Object.assign(new Error([result.summary,...result.findings].join(' · ')),{code:'supervision_blocked'});
  }
  async function planHandoff(p,guided,feedback){
    const rework=feedback.length>0;
    if(!p.planned||rework){
      runs.set(p.id,'요청을 읽고 필요한 기능을 정리하고 있어요');render();
      const result=await modelCall(p,'plan',{...apiInput(p),...(rework?{checks:feedback}:{})});
      if(!result.spec?.features?.length)throw new Error('기획 명세를 받지 못했습니다.');
      p.generatedSpec=result.spec;p.generatedQuestions=Array.isArray(result.questions)?result.questions:E.questions(p);p.recommendations=result.recommendations||{};p.name=result.spec.name;p.planned=true;
      addLog(p,'기획 초안 작성',result.spec.description);
      if(guided&&!rework)return false;
    }
    if(guided){
      const questions=getQs(p),answers={...p.answers};
      for(const q of questions){
        if(hasPlanAnswer(p,q))continue;
        const suggested=recommendedAnswer(p,q);
        if(suggested)answers[q.id]=suggested;
        else delete answers[q.id];
      }
      if(!rework&&questions.some(q=>Boolean(answers[q.id]?.trim()))){
        runs.set(p.id,'고른 답을 기획안에 담고 있어요');render();
        const r=await modelCall(p,'plan',apiInput({...p,answers}));
        if(!r.spec?.features?.length)throw new Error('수정된 기획을 받지 못했습니다.');
        p.generatedSpec=r.spec;p.name=r.spec.name;
      }
      p.answers=answers;
    }else {for(const q of getQs(p))p.answers[q.id]||=p.recommendations?.answers?.find(a=>a.id===q.id)?.value||q.options?.[0]||getSpec(p).audience;}
    addLog(p,guided?'기획 승인':'기획 자동 결정',(!guided&&p.recommendations?.reason)||getSpec(p).audience+' · '+getSpec(p).features.slice(0,2).join(', '));
    p.wireLayout=p.wireLayout??p.recommendations?.wireLayout??(/목록|관리|대시보드/.test(p.brief)?1:/사진|카드|전시/.test(p.brief)?2:0);
  }
  async function makePrototype(p,guided,feedback){
    runs.set(p.id,'화면을 눌러 볼 수 있는 초안을 만들고 있어요');render();
    await buildStageScreen(p,'prototype',feedback);
    addLog(p,guided?'와이어프레임 승인':'화면 구조 자동 선택',['상단 탐색','사이드 탐색','카드 중심'][Number(p.wireLayout)]+' · '+getSpec(p).screens.join(', '));
  }
  async function verifyPrototype(p,guided,feedback){
    runs.set(p.id,'초안에서 기능과 보안을 확인하고 있어요');render();await verifyAndRepair(p,'prototype',feedback);p.poChecks=E.checks(p);
    addLog(p,'기능 검수 기록',E.checks(p).filter(c=>c.ok).length+'개 검사 확인. 세부 결과는 기능·보안 검수에서 볼 수 있습니다.');
  }
  async function implementDesign(p,guided,feedback){
    if(p.automaticUIMock&&!p.uiMockReference){
      if(p.visualAssetsVersion===1&&!mockProviders()[p.uiMockProvider||'openai']&&!visuals.pending(p.imageAttempts?.['ui-mock']))throw artworkWaiting('디자인 단계에서 이미지 계정을 연결해 주세요.','Connect the image account in the design stage.');
      await requestMockImage(p,true);
    }
    if(p.uiMockOrder==='image-first'&&!p.uiMockReference)throw Error(t('UI 시안을 첨부하거나 생성한 뒤 디자인을 적용하세요.','Attach or generate a UI mockup before applying the design.'));
    runs.set(p.id,'고른 디자인으로 화면을 만들고 있어요');render();
    await buildStageScreen(p,'final',feedback);p.research=null;
    await refineFromCaptures(p);
    if(p.uiMockOrder==='image-first')addLog(p,'시안을 기준으로 디자인 구현',p.uiMockRules?.observations?.[0]||p.name);
    else addLog(p,guided?'디자인 선택 반영':'디자인 자동 선택',design(p).name+' · '+design(p).style);
  }
  // The launcher opens the finished screen in a browser without a window and takes pictures of it. A reviewer reads the pictures,
  // and what it finds goes back to the builder together with the pictures. At most two reviews and two repairs for one build.
  const screenShots=new Map();
  async function lookAtScreen(p,previous,captureOnly=false){
    const owner=projects.find(item=>item.id===p.id)||p,stage=workflowStages.get(owner)??p.stage;
    const title=t('화면 캡처 검토','Screen capture review');
    const row=captureOnly?null:history?.start(owner,{stage,key:'screen-look',kind:'validation',title});
    if(row){await storage.save(owner);render();}
    const spec=getSpec(p),selected=design(p);
    const input={projectId:p.id,target:p.target,brief:p.brief,html:p.generatedHtml,captureOnly,
      spec:{name:spec.name,description:spec.description,screens:spec.screens,features:spec.features},
      design:{name:selected.name,style:selected.style,colors:selected.colors},...(previous?.length?{previousFindings:previous}:{})};
    try{
      const result=await withLiveAssignment(p,title,t('완성 화면을 찍어서 살펴보고 있어요.','Photographing the finished screen and reading it.'),()=>C.api('look',input,undefined,false,row?.id));
      if(typeof result.captureId!=='string'||!captureOnly&&(typeof result.summary!=='string'||!Array.isArray(result.findings)))throw Error(t('화면 캡처 검토 결과를 확인할 수 없습니다.','The capture review returned an incomplete result.'));
      history?.finish(row,result.findings?.length?'failed':'done',captureOnly?'':result.summary);
      if(!captureOnly)window.OfficeModelUsage.record(owner,'supervise',result.usage);
      return result;
    }catch(error){history?.finish(row,error.transport?'waiting':'failed',error.message);throw error;}
  }
  async function refineFromCaptures(p){
    if(C.workspace?.screenLookVersion!==1)return;
    const fingerprint=window.OfficeSupervisor.fingerprint;
    let previous=[];
    for(let round=0;round<2;round++){
      const source=await fingerprint(p.generatedHtml);
      if(p.visualReview?.source===source)return;
      runs.set(p.id,t('완성 화면을 찍어서 살펴보고 있어요','Photographing the finished screen and reading it'));render();
      let result;
      try{result=await lookAtScreen(p,previous);}
      catch(error){
        // A lost connection is retried with the stage. Any other failure leaves the design as built.
        if(error.transport)throw error;
        addLog(p,t('화면 캡처 검토 건너뜀','Capture review skipped'),error.message);return;
      }
      const findings=result.findings.map(row=>(row.screen?row.screen+' · ':'')+row.problem+' → '+row.fix);
      addLog(p,t('화면 캡처 검토','Screen capture review'),result.summary+(findings.length?' · '+t('고칠 곳 ','To fix: ')+findings.length:''));
      if(!findings.length){
        screenShots.set(p.id,{source,id:result.captureId});
        p.visualReview={source,rounds:round,summary:result.summary,findings:[],captures:result.captures,at:Date.now()};
        await storage.save(p);return;
      }
      runs.set(p.id,t('캡처에서 찾은 문제를 고치고 있어요','Fixing what the captures showed'));render();
      const fix=await modelCall(p,'build',{...apiInput(p),phase:'final',screenCaptureId:result.captureId,checks:findings.map(detail=>({label:'화면 캡처 검토',ok:false,detail}))});
      if(!fix.html)throw new Error(t('캡처 검토에서 찾은 문제의 수정본을 받지 못했습니다.','No repaired screen was returned for the capture review.'));
      storeBuild(p,fix);
      const repaired=await fingerprint(p.generatedHtml);
      if(p.workflowBuild)p.workflowBuild.source=repaired;
      // After the second repair the build goes to the supervisor, who is shown a fresh picture.
      p.visualReview={source:round?repaired:source,rounds:round+1,summary:result.summary,findings,captures:result.captures,at:Date.now()};
      await storage.save(p);
      p.browserReview=await recordedBrowserCheck(p);
      previous=findings;
    }
  }
  // The design handoff is judged with a picture of the screen as it is now.
  async function currentCapture(p){
    if(C.workspace?.screenLookVersion!==1||!p.generatedHtml)return undefined;
    const source=await window.OfficeSupervisor.fingerprint(p.generatedHtml),kept=screenShots.get(p.id);
    if(kept?.source===source)return kept.id;
    try{
      const {captureId}=await lookAtScreen(p,null,true);
      screenShots.set(p.id,{source,id:captureId});return captureId;
    }catch(error){if(error.transport)throw error;return undefined;}
  }
  async function buildStageScreen(p,phase,feedback){
    const input={...apiInput(p),phase,...(feedback.length?{checks:feedback}:{})};
    if(phase==='final'&&p.visualAssetsVersion===1){
      if(p.uiMockOrder==='image-first'&&p.uiMockReference)await readMockRules(p);
      await plannedArtwork(p,input.design);
      input.spec=getSpec(p);
    }
    // A downloaded result can survive a reload while the browser is testing it.
    // Bind the saved source to the same brief, approved design, feedback and phase.
    const fingerprint=window.OfficeSupervisor.fingerprint;
    const key=await fingerprint({...input,html:undefined});
    if(p.workflowBuild?.key!==key||p.workflowBuild.source!==await fingerprint(p.generatedHtml||'')){
      const result=await modelCall(p,'build',input);
      if(!result.html)throw new Error('실행할 화면을 받지 못했습니다.');
      storeBuild(p,result,phase==='prototype');
      p.workflowBuild={key,source:await fingerprint(p.generatedHtml)};
      await storage.save(p);
    }
    p.browserReview=await recordedBrowserCheck(p);
  }
  async function recordedBrowserCheck(p){
    const owner=projects.find(item=>item.id===p.id)||p,stage=workflowStages.get(owner)??p.stage;
    const row=history?.start(owner,{stage,key:'browser-check',kind:'validation',title:t('브라우저 실행 검사','Browser checks')});
    if(row){await storage.save(owner);render();}
    try{
      const review=await E.verifyArtifact(p);
      const checks=review?.checks||[],blocked=checks.filter(item=>item.severity==='block'&&!item.ok);
      history?.finish(row,blocked.length?'failed':'done',blocked.length?blocked.map(item=>item.label).join(' · '):checks.filter(item=>item.ok).length+' / '+checks.length);
      return review;
    }catch(error){history?.finish(row,'failed',error.message);throw error;}
  }
  async function reviewForRelease(p,guided,feedback){
    runs.set(p.id,'앱을 시험하고 공식 출시 요건을 확인하고 있어요');render();
    await reviewRelease(p,true,feedback);
  }
  const stageWorkers=[planHandoff,makePrototype,verifyPrototype,implementDesign,reviewForRelease];
  function askSpecialist(p,role,purpose,mode,row,stage=p.stage){
    const invoke=(...args)=>withLiveAssignment(p,window.OfficeCast.localized(role.i).role,args[1].purpose,()=>window.OfficeVisualAssets.modelRequest(C.api,...args));
    const callbacks={api:invoke,input:project=>({...apiInput(project),...(project.generatedHtml?{checks:E.checks(project)}:{})}),save:project=>storage.save(project),record:window.OfficeModelUsage.record,
      show:(member,task)=>{runs.set(p.id,member.title+' · '+task);render();}};
    return window.OfficeSpecialists.run(p,stage,role,purpose,mode,callbacks,row);
  }
  async function callStageSpecialist(p){
    if(C.workspace?.specialistWorkflowVersion!==1)return;
    const previous=window.OfficeSpecialists.eligible(p,p.stage);
    const pending=previous.find(row=>row.status==='pending');
    if(pending)await askSpecialist(p,window.OfficeSpecialists.find(pending.roleId),pending.purpose,pending.mode,pending);
    const role=T.autoSpecialist(p,p.stage);
    if(role&&!previous.some(row=>row.mode==='auto'||row.roleId===role.id)){
      const task=(p.generatedSpec?.features?.[0]||p.brief).slice(0,180);
      await askSpecialist(p,role,'「'+task+'」 · '+role.assignment,'auto');
    }
    if(p.stage===3){
      await richPalette(p);
      await studyDesign(p);
    }
  }
  // Older automatic projects were planned with black ink on a white page. Before their design is built, move them to the
  // palette derived from their accent. Saved artwork was drawn for the old colours, so those projects keep what they have.
  const needsRichPalette=p=>p.colorMode==='topic'&&p.paletteVersion!==2&&!p.colorPalette&&!Object.keys(p.visualAssetFiles||{}).length;
  async function richPalette(p){
    if(!needsRichPalette(p)||hasFinalDesign(p))return;
    p.paletteVersion=2;
    try{await storage.save(p);}catch(error){delete p.paletteVersion;throw error;}
  }
  // Before a design is built or rebuilt, the designer reads the platform's published design guidance, which the launcher fetches.
  // One study per project. A failed study never stops the build.
  async function studyDesign(p){
    if(C.workspace?.specialistWorkflowVersion!==1||C.workspace?.designResearchVersion!==2)return;
    const purpose='디자인 지침 조사 · 공식 디자인 지침이 핵심 화면과 결과 순간을 어떻게 디자인하라고 하는지';
    const earlier=window.OfficeSpecialists.eligible(p,3).find(row=>row.roleId==='bora'&&row.purpose===purpose);
    // A finished study is kept. A failed one is tried again the next time the design is built.
    if(earlier?.status==='done')return;
    try{await askSpecialist(p,window.OfficeSpecialists.find('bora'),purpose,'research',earlier,3);}
    catch(error){if(error.transport)throw error;}
  }
  async function requestMockImage(p,insideRun=false,provider=p.uiMockProvider||'openai'){
    const work=async lock=>{
      if(!lock||imageWork.has(p.id)||(!insideRun&&working(p)))throw Error(t('진행 중인 작업이 끝난 뒤 다시 시도하세요.','Try again after the current operation finishes.'));
      const previous=p.imageAttempts?.['ui-mock'];
      const resume=previous&&['working','interrupted'].includes(previous.status);
      const priorProvider=previous?.request?.provider||'openai';
      if(resume&&!insideRun&&priorProvider!==provider)throw Error(t('먼저 이전에 선택한 모델로 요청 결과를 확인하세요.','Check the pending request with its original model first.'));
      if(resume)provider=priorProvider;
      const model=provider==='codex'?t('ChatGPT 구독 이미지 생성','ChatGPT subscription images'):provider==='higgsfield'?'Nano Banana Pro':'GPT Image 2';
      if(C.workspace?.uiMockReferenceVersion!==1||provider!=='openai'&&C.workspace.uiMockProviderVersion!==1||!(resume||mockProviders()[provider]))throw Error(t(model+'을 개인 실행기에 연결하거나 UI 시안을 직접 첨부하세요.','Connect '+model+' to your launcher or attach a UI reference.'));
      const request=resume?previous.request:{...mockRequest(p),...(C.workspace.uiMockProviderVersion===1?{provider}:{})};
      const event=history.start(p,{stage:3,key:'ui-mock',kind:'image',title:t('첫 화면 시안 생성','First screen mockup')+' · '+model,detail:request.screen});
      const operationId=resume?previous.operationId:event.id;
      function update(status){p.imageAttempts={...p.imageAttempts,'ui-mock':{status,operationId,request}};}
      imageWork.add(p.id);
      try{
        update('working');await storage.save(p);render();
        const asset=await C.api('design-image',request,p.id,Boolean(resume),operationId);
        const mime=typeof asset?.dataUrl==='string'&&/^data:(image\/(?:png|jpeg));base64,/.exec(asset.dataUrl);
        if(!mime||asset.stage!=='ui-mock'||asset.model!==visuals.modelId(provider))throw Error(t('선택한 모델의 시안 이미지를 확인할 수 없어요.','The selected model did not return a usable mockup.'));
        const bytes=Uint8Array.from(atob(asset.dataUrl.slice(mime[0].length)),c=>c.charCodeAt(0));
        const budget=Math.floor((3*1024*1024-1024-new TextEncoder().encode(JSON.stringify({...p,uiMockReference:undefined})).length)*.75);
        const reference=await window.OfficeUIMockPicker.prepare(new File([bytes],'first-screen',{type:mime[1]}),budget);
        const prior=p.uiMockReference,rules=p.uiMockRules;
        p.uiMockReference=reference;if(rules?.digest!==reference.digest)delete p.uiMockRules;
        update('saved');history.finish(event,'done',request.screen);
        try{await storage.save(p);}catch(error){p.uiMockReference=prior;p.uiMockRules=rules;throw error;}
      }catch(error){
        const interrupted=Boolean(error.transport);
        update(interrupted?'interrupted':'failed');history.finish(event,interrupted?'waiting':'failed',error.message);
        if(interrupted)event.resumePending=true;
        await storage.save(p);throw error;
      }finally{imageWork.delete(p.id);render();}
    };
    if(insideRun||!navigator.locks)return work(true);
    return navigator.locks.request('little-office-'+p.id,{ifAvailable:true},work);
  }
  window.addEventListener('mo-mock-error',e=>{if(typeof e.detail==='string')say(e.detail);});
  window.addEventListener('mo-image-account-connected',()=>render());
  function visualProvider(p){
    return visualProviders.get(p.id)||p.visualAssetApproval?.provider||(visuals.available(C.workspace,'codex')?'codex':visuals.available(C.workspace,'openai')&&!visuals.available(C.workspace,'higgsfield')?'openai':'higgsfield');
  }
  function visualPanel(p){
    return visuals.panel(p,design(designPreview(p)),C.workspace,Boolean(working(p)||imageWork.has(p.id)),visualProvider(p));
  }
  function artworkWaiting(ko,en){
    return Object.assign(new Error(t(ko,en)),{code:'visual_assets_waiting'});
  }
  async function saveArtwork(p,slot,d,provider,manual,persist=project=>storage.save(project)){
    const key=visuals.attemptKey(slot.id),previous=p.imageAttempts?.[key],resume=visuals.pending(previous);
    const request=resume?previous.request:visuals.request(p,slot,d,provider);
    const designKey=resume?previous.designKey:visuals.signature(slot,d,p);
    provider=request.provider;
    if(!resume&&!visuals.available(C.workspace,provider))throw artworkWaiting('디자인 단계에서 선택한 이미지 계정을 연결해 주세요.','Connect the selected image account in the design stage.');
    if(!resume&&!manual&&(p.visualAssetApproval?.remaining<1||p.visualAssetApproval?.provider!==provider||previous?.status==='failed'))
      throw artworkWaiting('디자인 단계에서 남은 그림과 사용할 모델을 확인하고 생성을 눌러 주세요.','Review the remaining artwork and model in the design stage, then choose Generate.');
    const draft=hasFinalDesign(p)&&designKey!==visuals.signature(slot,design(p),p);
    const collection=draft?'visualAssetDraftFiles':'visualAssetFiles';
    const budget=visuals.budget(p,slot,visuals.inventory(p),collection);
    const event=history.start(p,{stage:3,key,kind:'image',title:slot.subject+' · '+visuals.model(provider),detail:slot.screen});
    const operationId=resume?previous.operationId:event.id;
    const attempt={status:'working',request,operationId,designKey};
    const originalAllowance=p.visualAssetApproval;
    if(!resume&&!manual)p.visualAssetApproval={...originalAllowance,remaining:originalAllowance.remaining-1};
    p.imageAttempts={...p.imageAttempts,[key]:attempt};
    try{await persist(p);}catch(error){
      p.visualAssetApproval=originalAllowance;p.imageAttempts[key]=previous;history.finish(event,'failed',error.message);throw error;
    }
    render();
    let received=false,prior=p[collection];
    try{
      const asset=await withLiveAssignment(p,visuals.model(provider),slot.screen+' · '+slot.subject,()=>C.api('design-image',request,p.id,Boolean(resume),operationId));
      const mime=/^data:(image\/(?:png|jpeg|webp));base64,/.exec(asset?.dataUrl||'');
      if(!mime||asset.assetId!==slot.id||asset.stage!=='visual-asset'||asset.provider!==provider||asset.model!==visuals.modelId(provider)||provider==='higgsfield'&&asset.workspaceType!=='private')throw Error(t('생성 모델과 개인 작업실을 확인할 수 없습니다.','Could not verify the image model and workspace.'));
      received=true;
      const bytes=Uint8Array.from(atob(asset.dataUrl.slice(mime[0].length)),c=>c.charCodeAt(0));
      const output=await window.OfficeUIMockPicker.prepare(new File([bytes],slot.id,{type:mime[1]}),budget,true);
      const file={...output,assetId:slot.id,stage:'visual-asset',model:asset.model,provider,alt:slot.alt,screen:slot.screen,designKey,
        ...(provider==='higgsfield'?{workspaceType:'private'}:{}),createdAt:Date.now(),operationId};
      if(!globalThis.OfficeVisualAssets.validFile(file,slot.id))throw Error(t('생성된 그림을 열 수 없습니다.','The generated artwork could not be opened.'));
      if(!draft&&prior?.[slot.id]&&p.previousArtifact?.visualAssetDigests?.[slot.id]===prior[slot.id].digest)
        (p.previousArtifact.visualAssetFiles||={})[slot.id]=prior[slot.id];
      p[collection]={...prior,[slot.id]:file};attempt.status='saved';history.finish(event,'done',slot.screen+' · '+file.alt);
      if(manual&&!draft&&p.stage>=4){
        p.stage=4;p.research=null;p.releaseReview=null;p.browserReview=null;
        delete p.pendingSupervision;delete p.releaseRepair;delete p.workflowBuild;
        p.agentReviews=Object.fromEntries(Object.entries(p.agentReviews||{}).filter(([stage])=>Number(stage)<3));
      }
      await persist(p);
    }catch(error){
      const interrupted=Boolean(received||error.transport);
      p[collection]=prior;attempt.status=interrupted?'interrupted':'failed';attempt.error=error.message;
      history.finish(event,interrupted?'waiting':'failed',error.message);
      if(interrupted)event.resumePending=true;
      await persist(p);throw error;
    }
    render();
  }
  async function plannedArtwork(p,d,persist=project=>storage.save(project)){
    if(C.workspace?.visualAssetsVersion!==1)throw artworkWaiting('화면별 그림을 만들려면 최신 실행기로 다시 연결해 주세요.','Reconnect the latest launcher to create screen artwork.');
    let slots=visuals.inventory(p);
    // Projects planned on an older launcher have no inventory. Keep their approved screens and requirements.
    if(!slots&&p.generatedSpec&&!Object.hasOwn(p.generatedSpec,'visualAssets')){
      const result=await modelCall(p,'plan',{...apiInput(p),html:undefined,
        checks:[{label:'화면별 이미지 목록',detail:'Keep every approved screen name and feature. Inventory the large design assets needed on those screens.'}]});
      const screens=p.generatedSpec.screens,next=result.spec;
      if(Array.isArray(screens)&&Array.isArray(next?.screens)&&screens.length===next.screens.length&&screens.every(s=>next.screens.includes(s))&&
        globalThis.OfficeVisualAssets.validSlots(next.visualAssets,screens)){
        p.generatedSpec={...p.generatedSpec,visualAssets:next.visualAssets};slots=next.visualAssets;
        await persist(p);
      }
    }
    if(!slots)throw artworkWaiting('기획 단계에서 화면별 이미지 목록을 요청해 주세요.','Request a screen artwork list in the planning stage.');
    // With no image settings chosen, pictures are drawn on the ChatGPT subscription, six per build at most.
    const unattended=visuals.automatic(C.workspace);
    if(unattended&&(!p.visualAssetApproval||p.visualAssetApproval.auto===true)&&slots.some(slot=>!visuals.saved(p,slot,d))){p.visualAssetApproval=unattended;await persist(p);}
    for(const slot of slots){
      if(visuals.saved(p,slot,d)&&!visuals.pending(p.imageAttempts?.[visuals.attemptKey(slot.id)]))continue;
      if(!visuals.pending(p.imageAttempts?.[visuals.attemptKey(slot.id)])&&!p.visualAssetApproval?.remaining)
        throw artworkWaiting('디자인 단계에서 사용할 모델을 고르고 필요한 그림의 생성을 승인해 주세요.','Choose a model and approve the remaining artwork in the design stage.');
      try{await saveArtwork(p,slot,d,p.visualAssetApproval?.provider,false,persist);}
      catch(error){error.code='visual_assets_waiting';throw error;}
      if(!visuals.saved(p,slot,d))throw artworkWaiting('이전 요청을 저장했어요. 현재 디자인에 맞게 다시 생성해 주세요.','The previous request was saved. Generate an image for the current design.');
    }
    if(p.visualAssetApproval?.remaining>0){p.visualAssetApproval={...p.visualAssetApproval,remaining:0};await persist(p);}
  }
  async function manualArtwork(p,id){
    const run=async lock=>{
      if(!lock||working(p)||imageWork.has(p.id))return say(t('진행 중인 작업이 끝난 뒤 다시 시도해 주세요.','Try again after the current task finishes.'));
      const d=design(designPreview(p)),slots=visuals.inventory(p)||[],provider=visualProvider(p);
      const selected=id?slots.filter(s=>s.id===id):slots.filter(s=>!visuals.saved(p,s,d)).slice(0,visuals.limit);
      if(!selected.length)return;
      imageWork.add(p.id);
      try{
        if(p.uiMockOrder==='image-first'){
          if(!p.uiMockReference)throw artworkWaiting('먼저 첫 화면 시안을 첨부하거나 생성해 주세요.','Attach or generate the first screen mockup first.');
          await readMockRules(p);
        }
        for(const slot of selected)await saveArtwork(p,slot,d,provider,true);
        if(p.errorCode==='visual_assets_waiting'){p.error='';delete p.errorCode;}
        await storage.save(p);
      }finally{imageWork.delete(p.id);render();}
    };
    if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},run);else await run(true);
    if(p.mode==='auto'&&!p.paused&&!p.error&&!p.designDraft&&[3,4].includes(p.stage)&&!window.OfficeStageEdits.failed(p))await execute(p);
  }
  async function createDesignImage(p,stage,instruction,automatic=false){
    const images=window.OfficeDesignImages,previous=p.imageAttempts?.[stage];
    if(imageWork.has(p.id)||!C.workspace?.imageGenerationAvailable)return;
    if(automatic&&(!p.automaticImages||p.mode!=='auto'||previous||p.designImages?.[stage]||!images.useful(p)))return;
    const resume=['working','interrupted'].includes(previous?.status);
    const request=resume&&previous.request?previous.request:images.prompt(p,stage,getSpec(p),design(p),instruction);
    const event=history?.start(p,{stage:stage==='design'?3:1,key:'image-'+stage,kind:'image',title:t('화면 이미지 생성','Screen image generation'),detail:request.screen});
    const operationId=resume?previous.operationId:event?.id;
    const update=(status,error='')=>{p.imageAttempts={...p.imageAttempts,[stage]:{status,request,error,...(operationId?{operationId}:{})}};};
    imageWork.add(p.id);
    try{
      update('working');await storage.save(p);render();
      let asset;
      try{
        const response=await withLiveAssignment(p,'GPT Image 2',request.screen+' · '+t('화면 이미지 생성','Generating screen artwork'),()=>C.api('design-image',request,p.id,resume,operationId));
        if(response.stage!==stage||!images.valid(response))throw new Error(t('JPEG 이미지 응답을 확인해 주세요.','The image response was invalid.'));
        asset={model:response.model,stage,dataUrl:response.dataUrl,alt:String(response.alt||request.screen).slice(0,500),screen:request.screen,usage:response.usage,createdAt:Date.now()};
      }catch(error){
        update(error.transport?'interrupted':'failed',error.message||t('이미지 생성에 실패했습니다.','Image generation failed.'));
        history?.finish(event,error.transport?'waiting':'failed',error.message);
        if(event&&error.transport)event.resumePending=true;
        await storage.save(p);return;
      }
      const prior=p.designImages;
      p.designImages={...prior,[stage]:asset};update('saved');
      history?.finish(event,'done',asset.alt);
      if(stage==='design'&&p.stage>=4&&p.generatedHtml){
        p.stage=4;p.research=null;p.releaseReview=null;delete p.releaseRepair;delete p.pendingSupervision;
        p.agentReviews=Object.fromEntries(Object.entries(p.agentReviews||{}).filter(([step])=>Number(step)<3));
        p.browserReview=await E.verifyArtifact(p);
      }
      try{await storage.save(p);}catch(error){p.designImages=prior;throw error;}
    }finally{imageWork.delete(p.id);render();}
  }
  function applyDevelopment(p,d) {
    if(!d||d.schema!==1||!Array.isArray(d.requirements)||d.projectType!==p.projectType)throw Error('개발 기록의 유형과 명세를 확인해 주세요.');
    p.development=d;p.stage=d.next;p.planned=true;
    p.generatedQuestions=[];
    p.generatedSpec={name:p.name,description:p.brief,audience:'프로젝트 사용자',features:d.requirements.map(r=>r.name),
      screens:({'pdf-rag':['PDF 업로드와 질문'],'issue-agent':['GitHub Issue와 소스 검토']})[d.adapterId]||[]};
    for(const usage of d.modelUsage||[])window.OfficeModelUsage.record(p,usage.kind==='plan'?'plan':'build',usage);
  }
  async function developmentCall(p,action,extra={}){
    const payload={projectId:p.id,action,version:p.development?.version||0,mode:p.mode,...extra};
    const signature=await window.OfficeSupervisor.fingerprint(payload);
    const id=p.pendingDevelopment?.signature===signature?p.pendingDevelopment.id:crypto.randomUUID();
    p.pendingDevelopment={signature,id};p.developmentOperation=id;
    await storage.save(p);render();
    try {
      const result=await C.api('development',{...payload,requestId:id},undefined,false,id);
      applyDevelopment(p,result.development);
      delete p.pendingDevelopment;
    }catch(error){
      if(!error.transport)delete p.pendingDevelopment;
      if(['workspace_conflict','development_stage'].includes(error.code)){
        const {development}=await C.api('development',{projectId:p.id,action:'status'});
        if(development)applyDevelopment(p,development);
      }
      throw error;
    }finally{delete p.developmentOperation;}
    await storage.save(p);
  }
  async function advanceDevelopment(p){
    if(C.workspace?.developmentVersion!==1)throw Error('멀티파일 프로젝트를 열려면 최신 개인 실행기를 연결해 주세요.');
    if(!p.development||p.restoreDevelopment){
      const backup=p.restoreDevelopment?.files?p.restoreDevelopment:null;
      await developmentCall(p,'plan',{brief:p.brief,projectType:p.projectType,...(backup?.proposal?{restoreProposal:backup.proposal}:{})});
      if(backup&&Object.keys(backup.files||{}).length){
        await developmentCall(p,'restore',{files:backup.files,changes:backup.changes||[]});
        delete p.restoreDevelopment;return true;
      }
      delete p.restoreDevelopment;
      if(p.mode==='guided')return false;
    }
    const action=['approve','scaffold','verify','design','deliver'][p.stage];
    if(!action)return false;
    const before=p.stage;
    runs.set(p.id,['기술 명세 확인','프로젝트 파일 생성','격리 환경에서 실행·검수','인터페이스 확인','내려받을 ZIP 검수'][before]);render();
    try{await developmentCall(p,action,action==='design'&&p.developmentAccent?{accent:p.developmentAccent}:{});}
    catch(error){
      if(error.code==='development_missing'&&p.development){
        p.restoreDevelopment=portableSources(p.development);
        await storage.save(p);return advanceDevelopment(p);
      }
      throw error;
    }
    if(before===p.stage){
      const d=p.development,run=action==='deliver'?d.delivery:d.check;
      const missing=(d.releaseVerdict||d.verdict)?.features.filter(row=>row.required&&row.status!=='IMPLEMENTED_AND_VERIFIED').map(row=>row.name);
      p.error=run?.status==='unavailable'?'격리 실행 환경을 열 수 없습니다. Docker와 프로젝트의 Python 이미지를 확인해 주세요.':
        run?.status==='cancelled'?'이번 실행을 중단했습니다. 저장한 소스에서 다시 시작할 수 있습니다.':
        (run?.status==='failed'?('실행 검사 실패 · '+(run.results.find(r=>!r.passed)?.log||'실행 기록을 확인해 주세요.').slice(-500)):
        '필수 기능 검증 대기 · '+(missing?.join(', ')||'ZIP 검수 기록을 확인해 주세요.'));
      return false;
    }
    if(p.stage===5)addLog(p,'출시용 ZIP 검증 완료',p.development.delivery.archiveSha256);
    return true;
  }
  async function execute(p,reconnect=false){
    if(imageWork.has(p.id))return;
    if(designWrites.has(p))await designWrites.get(p);
    if(working(p))return;
    const edits=window.OfficeStageEdits;
    if(p.stage===5&&!edits.pending(p))return;
    if(runs.size>=runLimit){hold(p);return;}
    unhold(p);runs.set(p.id,'');
    let ran=false;
    const work=async lock=>{
      if(!lock){say('이 프로젝트가 다른 탭에서 진행 중입니다.');return;}
      ran=true;
      let stepRecord;
      try {
        if(reconnect){runs.set(p.id,t('작업실과 실행기를 다시 연결하고 있습니다','Reconnecting to your launcher'));render();await C.ensure(true);}
        do {
          const pending=edits.pending(p);
          if(pending){
            workflowStages.set(p,pending.stage);
            const revision=history?.start(p,{stage:pending.stage,key:'revision-'+pending.id,kind:'revision',title:stages[pending.stage]+' 수정',detail:pending.text});
            if(revision){await storage.save(p);render();}
            const applied=await applyRevision(p,pending);
            if(revision){
              const fail=p.stageRequests?.find(item=>item.id===pending.id)?.error;
              history.finish(revision,applied?'done':'failed',applied?pending.text:fail,applied?history.artifact(p,pending.stage,design(p),window.OfficeScreenComponents):undefined);
              await storage.save(p);
            }
            workflowStages.delete(p);
            if(!applied)break;
            runs.set(p.id,'');render();
            continue;
          }
          if(edits.failed(p))break;
          p.error='';delete p.errorCode;const stage=p.stage, guided=p.mode==='guided';
          stepRecord=history?.start(p,{stage,key:'stage',kind:'stage',title:stages[stage]});
          if(stepRecord){await storage.save(p);render();}
          if(production(p)){
            const advance=await advanceDevelopment(p);
            history?.finish(stepRecord,advance?'done':'waiting',p.error||p.development?.adapterId);
            await storage.save(p);
            stepRecord=null;focused=null;runs.set(p.id,'');render();
            if(!advance)break;
            continue;
          }
          if(C.workspace?.agentWorkflowVersion===0)throw new Error(t('새 실행기를 연결한 뒤 이 단계에서 다시 시도하세요.','Connect the updated launcher and retry this stage.'));
          const pendingReview=p.pendingSupervision;
          const sameHandoff=pendingReview?.stage===stage && pendingReview.key===await window.OfficeSupervisor.fingerprint(handoffInput(p,stage));
          const prior=p.agentReviews?.[stage];
          const rework=sameHandoff&&prior?.key===pendingReview.key&&prior.status==='blocked';
          const feedback=rework?[prior.summary,...prior.findings].map(detail=>({label:'독립 감독 보완 요청',ok:false,detail})):[];
          // A build the supervisor sent back must be rebuilt. Without this the same feedback finds the stored build and retry only repeats the review.
          if(rework)delete p.workflowBuild;
          if(!sameHandoff||rework){
            await callStageSpecialist(p);
            const imageStage=window.OfficeDesignImages.stageFor(stage);
            if(imageStage&&p.visualAssetsVersion!==1)await createDesignImage(p,imageStage,'',true);
            const ready=await stageWorkers[stage](p,guided,feedback);
            if(ready===false){history?.finish(stepRecord,'waiting',t('기획 확인 대기','Awaiting plan approval'),history?.artifact(p,stage));await storage.save(p);break;}
          }
          try{await supervise(p,stage,{checkpoint:true});}
          catch(err){
            if(err.code!=='supervision_blocked'||guided||p.paused||p.autoSupervisorRetryStage===stage)throw err;
            p.autoSupervisorRetryStage=stage;
            addLog(p,t('담당 에이전트에 수정 요청','Sent back to the assigned agent'),err.message);
            await storage.save(p);
            continue;
          }
          if(stage===2&&!guided){
            const hint=/어두운|다크|개발|테크/.test(p.brief)?3:/차분|일기|기록|책/.test(p.brief)?1:/강렬|스포츠|운동/.test(p.brief)?2:0;
            p.designIndex=(E.designs(p,0)[p.recommendations?.designSlot]||E.designs(p,0)[hint]).id;
          }
          if(stage===4)addLog(p,'출시 패키지 준비',p.research.sources.length+'개 자료를 검토했습니다.');
          const artifact=history?.artifact(p,stage,design(p),window.OfficeScreenComponents);
          history?.finish(stepRecord,'done',p.agentReviews?.[stage]?.summary||artifact?.summary,artifact);
          delete p.pendingSupervision;delete p.autoSupervisorRetryStage;delete p.workflowBuild;p.stage=stage+1;
          await storage.save(p);
          stepRecord=null;
          const writing=revisionWrites.get(p.id);if(writing)await writing.catch(()=>{});
          if(stage===4 && p.stage===5 && !edits.pending(p) && !p.paused){
            void window.OfficeNotifications?.completed({subject:C.workspace.subject,id:p.id,revision:p.revision,name:p.name}).catch(()=>{});
            void window.OfficeProjectDeploy?.onRelease(p).catch(()=>{});
          }
          if(project()===p)focused=null;
          runs.set(p.id,'');render();
          if(p.mode==='auto'&&!p.paused&&p.stage<5)await new Promise(r=>setTimeout(r,50));
        }while(edits.pending(p)||(p.mode==='auto'&&!p.paused&&!edits.failed(p)&&p.stage<5));
      }catch(e){p.error=e.message||'작업을 완료할 수 없습니다.';p.errorCode=e.code||'';const waiting=e.code==='visual_assets_waiting';history?.finish(stepRecord,waiting?'waiting':'failed',p.error);addLog(p,waiting?'이미지 생성 대기':'작업 확인 필요',p.error);try{await storage.save(p);}catch(ex){say(ex.message);}}
      finally{workflowStages.delete(p);}
    };
    try{if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},work);else await work(true);}
    finally{runs.delete(p.id);render();if(storage.needsMerge.size)scheduleRefresh();if(ran)tellOutcome(p);startHeld();}
  }
  async function reviewRelease(p,checkpoint=false,feedback=[]){
    await verifyAndRepair(p,'final');
    const input={...apiInput(p),checks:[...E.checks(p),...feedback]};
    let fingerprint,prior;
    if(checkpoint){
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
      fingerprint=btoa(String.fromCharCode(...new Uint8Array(digest)));
      if(p.releaseRepair?.fingerprint===fingerprint)prior=p.releaseRepair;
      else delete p.releaseRepair;
    }
    let r=prior||await modelCall(p,'review',input);
    if(r.blockers?.length){
      if(checkpoint&&!prior){
        p.releaseRepair={fingerprint,blockers:r.blockers};
        await storage.save(p);
      }
      runs.set(p.id,'출시 검사에서 찾은 문제를 고치고 있어요');render();
      const fix=await modelCall(p,'build',{...apiInput(p),phase:'final',checks:r.blockers.map(detail=>({label:'출시 검수',ok:false,detail}))});
      if(!fix.html)throw new Error('출시 검수에서 발견한 결함의 수정본을 받지 못했습니다.');
      storeBuild(p,fix);
      if(checkpoint){delete p.releaseRepair;await storage.save(p);}
      await verifyAndRepair(p,'final');
      r=await modelCall(p,'review',{...apiInput(p),checks:E.checks(p)});
    }
    p.research={summary:r.summary,sources:r.sources||[],blockers:r.blockers||[],outstanding:[...(r.blockers||[]),...(r.outstanding||[])],researchMethod:r.researchMethod,verified:r.verified,reviewedAt:r.reviewedAt||new Date().toISOString()};p.releaseReview=p.research;
    if(r.blockers?.length)throw new Error('최종 검수에서 보완이 필요합니다. '+r.blockers.join(' · '));
    if(!r.verified||!p.research.sources.some(s=>http(s.url)))throw new Error('실제 검색 출처를 확보하지 못했습니다. 검색 가능한 계정 상태에서 최종 검수를 다시 실행해 주세요.');
  }
  async function verifyAndRepair(p,phase,feedback=[]){
    p.browserReview=await recordedBrowserCheck(p);
    const failures=()=>{
      const rows=E.checks(p);
      if(phase==='prototype'){
        p.poChecks=rows;
        if(p.mobileReviewVersion===1)p.prototypeDeviceRuns=p.browserReview?.deviceRuns||[];
      }
      const environment=rows.find(row=>row.environment);
      if(environment)throw new Error(environment.detail);
      return rows.filter(c=>!c.ok&&c.severity==='block');
    };
    // The self-check is strict, so a repair gets a second attempt before the stage stops.
    let open=[...failures(),...feedback];
    for(let attempt=0;open.length;attempt++){
      if(attempt===2)throw new Error('검수에서 수정을 요청했습니다. '+open.map(c=>c.label).join(', '));
      const fix=await modelCall(p,'build',{...apiInput(p),phase,checks:open});
      if(fix.html){storeBuild(p,fix,phase==='prototype');p.browserReview=await recordedBrowserCheck(p);}
      open=failures();
    }
  }
  async function recheckSource(p,prototype){
    if(working(p))return;
    const work=async lock=>{
      if(!lock){say('다른 탭에서 이 프로젝트를 검사하고 있습니다.');return;}
      runs.set(p.id,'저장된 소스로 브라우저 검수를 다시 실행하고 있습니다');render();
      try{
        const html=prototype?(p.prototypeHtml||p.generatedHtml):p.generatedHtml;
        const acceptanceTests=prototype?(p.prototypeAcceptanceTests??(html===p.generatedHtml?p.acceptanceTests:[])):p.acceptanceTests;
        const candidate={...p,stage:prototype?2:p.stage,generatedHtml:html,acceptanceTests};
        candidate.browserReview=await E.verifyArtifact(candidate);
        const rows=E.checks(candidate), blockers=rows.filter(row=>!row.ok&&row.severity==='block');
        const update={};
        if(prototype){
          update.poChecks=rows;
          if(p.mobileReviewVersion===1)update.prototypeDeviceRuns=candidate.browserReview.deviceRuns||[];
        }
        if(!prototype||(p.stage<=3&&html===p.generatedHtml))update.browserReview=candidate.browserReview;
        if(!blockers.length&&(prototype?p.stage===2:p.stage===4)&&/^(검수에서 수정을 요청했습니다|모바일 검수 창의 크기|검사 프레임에서 제한 시간)/.test(p.error||'')){
          update.error='';
        }
        const previous=Object.fromEntries(Object.keys(update).map(key=>[key,p[key]]));
        Object.assign(p,update);
        try{await storage.save(p);}catch(error){Object.assign(p,previous);throw error;}
        say(blockers.length?'다시 검수했습니다. 수정이 필요한 항목 '+blockers.length+'개를 확인해 주세요.':'현재 소스로 검수를 마쳤습니다.');
      }finally{runs.delete(p.id);render();if(storage.needsMerge.size)scheduleRefresh();startHeld();}
    };
    if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},work);else await work(true);
    if(window.OfficeStageEdits.pending(p)&&!working(p))await execute(p);
  }
  async function openProject(p){
    if(!p)return;currentId=p.id;view='project';focused=null;paused=Boolean(p.paused);location.hash='project/'+encodeURIComponent(p.id);render();
    if(production(p)&&p.development&&!working(p)&&C.workspace?.developmentVersion===1){
      try{
        const {development,unchanged}=await C.api('development',{action:'status',projectId:p.id,known:p.restoreDevelopment?undefined:p.development.checkpoint});
        if(!unchanged && development&&!(p.restoreDevelopment&&!development.version)){
          applyDevelopment(p,development);delete p.restoreDevelopment;
          await storage.save(p);
        }else if(!unchanged&&!p.restoreDevelopment){
          p.restoreDevelopment=portableSources(p.development);p.stage=0;p.planned=false;
          await storage.save(p);
        }
        if(!unchanged)render();
      }catch(error){p.error=error.message;render();return;}
    }
    if(window.OfficeStageEdits.pending(p)||(!window.OfficeStageEdits.failed(p)&&!p.error&&!paused&&p.stage<5&&(p.mode==='auto'||!p.planned)))await execute(p);
  }
  function portableSources(d){
    return window.OfficeProjectFiles.portableDevelopmentSources(d);
  }
  function navigate(v){view=v;navOpen=false;location.hash=v;render();}
  function route(){
    const [v,id]=location.hash.slice(1).split('/');
    if(v==='team'&&view==='team'&&selectedMember===(T.members.find(m=>m.id===id)?.i??0))return;
    if(['board','project','wireframe'].includes(v)&&id&&!projects.some(p=>p.id===id)){currentId=id;view='missing';navOpen=false;render();return;}
    if((v==='board'||v==='wireframe')&&projects.some(p=>p.id===id)){currentId=id;view=v;navOpen=false;render();}
    else if(v==='project'&&projects.some(p=>p.id===id)){if(view==='project'&&currentId===id)return;void openProject(projects.find(p=>p.id===id));}
    else{
      view=['library','team','kits','connections','notifications'].includes(v)||(v==='members'&&C.workspace?.isOwner)?v:'home';
      if(view==='team')selectedMember=T.members.find(m=>m.id===id)?.i??0;
      navOpen=false;render();
      if(v==='home'&&id==='shelf')(root.querySelector('.mo-recent-projects')||root.querySelector('.mo-shelf'))?.scrollIntoView({block:'start'});
    }
  }
  function updatePlanControls(p){
    const progress=root.querySelector('.plan-progress'),caption=root.querySelector('.advance [data-act="advance"] span');
    if(progress)progress.textContent=answerProgress(p,getQs(p));
    if(caption)caption.textContent=planningButton(p);
  }
  root.addEventListener('input',e=>{
    if(e.target.matches('[data-feature-choice]')){
      const graph=e.target.closest('[data-feature-plan]').querySelector('[data-feature-graph]');
      graph.innerHTML=globalThis.OfficeFeaturePlan.visual(getSpec(project()),Number(e.target.value));return;
    }
    if(e.target.id==='brief'){draft=e.target.value;updateEstimate();}
    if(e.target.dataset.custom===undefined)return;
    const p=project(),q=getQs(p)[Number(e.target.dataset.custom)];
    p.answers||={};
    p.answers[q.id]=e.target.value;
    for(const option of e.target.closest('fieldset').querySelectorAll('.option')){
      const selected=option.dataset.option===e.target.value;
      option.classList.toggle('chosen',selected);option.setAttribute('aria-pressed',String(selected));
    }
    updatePlanControls(p);
  });
  root.addEventListener('change',async e=>{
    if(e.target.id==='project-type')draftType=e.target.value;
    if(e.target.id==='development-accent'&&project()){
      project().developmentAccent=e.target.value;
      try{await storage.save(project());}catch(err){say(err.message);}
    }
    if(e.target.id==='target')target=e.target.value;
    if(e.target.hasAttribute('data-visual-provider')&&project()){
      visualProviders.set(project().id,e.target.value);
      const host=e.target.closest('[data-visual-panel]');
      host.querySelector('[data-image-price]').textContent=visuals.price(e.target.value);
      for(const button of host.querySelectorAll('[data-needs-provider]'))button.disabled=!visuals.available(C.workspace,e.target.value);
    }
    if(e.target.dataset.custom!==undefined)try{await storage.save(project());}catch(err){say(err.message);}
  });
  root.addEventListener('change',e=>{
    const id=e.target.dataset.selectProject;
    if(!id||deletingProjects)return;
    if(e.target.checked)selectedProjects.add(id);else selectedProjects.delete(id);
    const button=root.querySelector('[data-act="delete-selected"]');
    if(button){button.textContent=deleteLabel(selectedProjects.size);button.disabled=!selectedProjects.size;}
  });
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      const account=root.querySelector('.studio-account[open]');
      if(account){account.open=false;account.querySelector('summary').focus({preventScroll:true});event.preventDefault();return;}
    }
    const current=event.target.closest('.design[role="radio"]');
    if(!current || current.disabled)return;
    const options=[...current.closest('.design-grid').querySelectorAll('.design')],index=options.indexOf(current);
    const direction={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
    const next=direction!=null?(index+direction+options.length)%options.length:event.key==='Home'?0:event.key==='End'?options.length-1:null;
    if(next==null)return;
    event.preventDefault();options[next].focus({preventScroll:true});options[next].click();
  });
  root.addEventListener('submit',async e=>{
    if(e.target.matches('[data-account-name-form]')){
      e.preventDefault();
      const form=e.target,field=form.elements.nickname,save=form.querySelector('[type="submit"]');
      if(save.disabled)return;
      const nickname=field.value.trim(),subject=C.workspace?.subject;
      const status=()=>root.querySelector('.studio-account [data-account-result]');
      if(Array.from(nickname).length>40){
        status().textContent=t('표시 이름을 40자 이내로 입력해 주세요.','Use up to 40 characters for your display name.');
        field.focus();return;
      }
      save.disabled=true;field.readOnly=true;
      try{
        await C.setNickname(nickname);
        if(C.workspace?.subject===subject&&status())status().textContent=t('표시 이름을 저장했습니다.','Display name saved.');
      }catch(error){
        if(C.workspace?.subject===subject&&status())status().textContent=error.message;
      }finally{save.disabled=false;field.readOnly=false;}
      return;
    }
    if(e.target.id!=='brief-form')return;e.preventDefault();
    const brief=draft.trim();if(!brief){document.getElementById('brief').focus();return;}
    const stuck=projects.filter(needsCare).length;
    if(stuck)say(t('확인이 필요한 프로젝트가 '+stuck+'개 있습니다. 새 제작과 함께 진행되니, 멈춘 프로젝트도 내 프로젝트에서 이어가 주세요.',stuck+' project(s) need attention. They keep their place while this one builds.'));
    const choice=draftType==='auto'?window.OfficeProjectTypes.suggest(brief):draftType;
    if(choice!=='app'&&C.workspace?.developmentVersion!==1){say(t('프로젝트 소스를 만들려면 최신 개인 실행기를 연결해 주세요.','Connect the updated launcher to generate project source.'));return;}
    if(choice!=='app'&&['ios','android'].includes(target)){say(t('서버 프로젝트는 출시 대상을 웹으로 선택해 주세요.','Select Web for a server project.'));return;}
    const p=Object.assign(E.createProject(brief,mode,choice==='app'?targetForBrief(brief,target):'web'),draftColors);
    if(choice!=='app')p.projectType=choice;
    if(p.target==='ios'||p.target==='android'){
      if(C.workspace?.mobileReviewVersion===0){say(t('모바일 동선을 기획하고 검수하려면 최신 나오너 실행기를 연결해 주세요.','Connect the latest launcher to plan and verify a mobile journey.'));return;}
      if(C.workspace?.mobileReviewVersion===1)p.mobileReviewVersion=1;
    }
    if(C.workspace?.sampleDataVersion===0){say(t('예시 목록을 검수하려면 최신 나오너 실행기를 연결해 주세요.','Connect the updated MO launcher to test sample collections.'));return;}
    if(!production(p)&&C.workspace?.sampleDataVersion===1)p.sampleDataVersion=1;
    if(!production(p)){p.visualAssetsVersion=1;p.uiMockOrder='rules-first';}
    const defaults=mode==='auto'&&!production(p)?visuals.defaults(C.workspace):null;
    if(defaults)Object.assign(p,visuals.approval(defaults));
    p.log=[];p.answers||={};p.planned=false;p.updated=Date.now();addLog(p,'프로젝트 접수',mode==='auto'?'최초 요청을 기준으로 팀에 결정을 위임했습니다.':'단계별 선택과 승인을 시작합니다.');
    try{await storage.save(p);projects=projects.filter(item=>item.id!==p.id);projects.push(p);draft='';draftColors=null;draftType='auto';await openProject(p);}catch(err){say(err.message);}
  });
  root.addEventListener('click',async e=>{
    const disclosure=root.querySelector('.studio-account[open]');
    if(disclosure&&!disclosure.contains(e.target))disclosure.open=false;
    if(e.target.closest('#project-board [data-layer],#project-board [data-frame]'))syncWireSelection();
    const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,p=project();
    if(a==='feature-diagram'&&p)return globalThis.OfficeFeaturePlan?.download(getSpec(p));
    if(a==='requirements-doc'&&p)return globalThis.OfficeFeaturePlan?.downloadRequirements(getSpec(p),p.brief);
    try{
      if(production(p)&&a==='development-download'){
        const result=await C.api('development',{action:'archive',projectId:p.id,version:p.development.version});
        return await window.OfficeDevelopment.download(result);
      }
      if(production(p)&&a==='development-cancel'&&p.developmentOperation){
        await C.api('development-cancel',{projectId:p.id,operationId:p.developmentOperation});
        return;
      }
      if(production(p)&&['development-edit','development-rollback'].includes(a)&&!working(p)){
        const instruction=root.querySelector('#development-instruction')?.value.trim();
        if(a==='development-edit'&&!instruction)return;
        runs.set(p.id,'파일 변경을 확인하고 있습니다.');render();
        try{
          await developmentCall(p,a==='development-edit'?'edit':'rollback',a==='development-edit'?{instruction}:{restoreVersion:Number(b.dataset.version)});
          p.error='';p.errorCode='';await storage.save(p);
        }finally{runs.delete(p.id);render();}
        if(p.stage===2)await execute(p);
        return;
      }
      if(a==='refresh-account'){
        const subject=C.workspace?.subject;b.disabled=true;
        try{await C.ensure(true);}
        catch(error){
          const status=root.querySelector('.studio-account [data-account-result]');
          if(status&&C.workspace?.subject===subject)status.textContent=error.message;
        }finally{b.disabled=false;}
        return;
      }
      if(a==='refresh')return await refreshProjects();
      if(a==='cloud-backup'){
        b.disabled=true;
        try{
          const enabled=await C.setCloudBackup(!C.workspace.backupEnabled);
          storage.setCloud(enabled?C.cloud:null,C.cloud);
          await refreshProjects();render();
        }finally{b.disabled=false;}
        return;
      }
      if(a==='menu'){navOpen=!navOpen;return render();}
      if(a==='logout')return await C.logout();
      if(a==='nav')return navigate(b.dataset.view);
      if(a==='member'){selectedMember=T.members.find(m=>m.id===b.dataset.member)?.i??0;view='team';navOpen=false;location.hash='team/'+T.members[selectedMember].id;render();root.querySelector('.crew-feature')?.scrollIntoView({block:'nearest'});return;}
      if(a==='new'){navigate('home');document.getElementById('brief')?.focus();return;}
      if(a==='mode'){
        mode=b.dataset.mode;render();
        root.querySelector('.mo-mode-group [aria-pressed="true"]')?.focus({preventScroll:true});
        return;
      }
      if(a==='draft-colors'){
        pickProjectColors(draftProject(),fields=>{
          draftColors=fields;
          b.innerHTML=icon('grid',14)+' '+t('키컬러','Accent')+' · '+h(paletteLabel(draftProject()));
        });
        return;
      }
      if(a==='open')return await openProject(projects.find(x=>x.id===b.dataset.id));
      if(a==='delete-selected')return await deleteProjects(projects.filter(p=>selectedProjects.has(p.id)));
      if((a==='call-specialist'||a==='retry-specialist')&&p&&p.stage<5&&!working(p)){
        const row=a==='retry-specialist'?p.specialistRuns?.find(r=>r.id===b.dataset.request&&r.stage===p.stage&&r.status!=='done'):null;
        if(a==='retry-specialist'&&!row)return;
        const role=window.OfficeSpecialists.find(row?.roleId||root.querySelector('[data-specialist-role]')?.value);
        if(!role||C.workspace?.specialistWorkflowVersion!==1)return;
        const purpose=row?.purpose||root.querySelector('[data-specialist-purpose]')?.value.trim()||role.assignment;
        const invoke=async lock=>{
          if(!lock||working(p)||imageWork.has(p.id))return say(t('이 프로젝트에서 다른 작업이 진행 중입니다.','Another job is running in this project.'));
          runs.set(p.id,'');
          try{await askSpecialist(p,role,purpose,row?.mode||'manual',row);}
          finally{runs.delete(p.id);render();startHeld();}
        };
        if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},invoke);else await invoke(true);
        return;
      }
      if(a==='delete-project')return await deleteProjects(projects.filter(p=>p.id===b.dataset.id));
      if(a==='forget-design-defaults'&&p){
        if(!visuals.setDefaults(C.workspace,null))throw Error(t('이 브라우저의 저장 설정을 확인해 주세요.','Check your browser storage settings.'));
        render();return say(t('다음 자동 프로젝트부터 디자인 단계에서 다시 선택합니다.','Future automatic projects will ask in the design stage.'));
      }
      if(a==='authorize-artwork'&&p){
        const form=b.closest('[data-visual-panel]'),subject=C.workspace?.subject;
        const settings={provider:form.querySelector('[data-visual-provider]').value,limit:Number(form.querySelector('[data-visual-limit]').value),
          mock:form.querySelector('[data-visual-mock]').checked};
        if(!visuals.available(C.workspace,settings.provider)||!visuals.validDefaults(settings))throw Error(t('선택한 이미지 계정을 연결하세요.','Connect the selected image account.'));
        const remember=form.querySelector('[data-remember-design]').checked;
        let changed=false;
        const apply=async lock=>{
          if(!lock||working(p)||imageWork.has(p.id)||project()!==p||C.workspace?.subject!==subject)return;
          const before={automaticUIMock:p.automaticUIMock,uiMockProvider:p.uiMockProvider,visualAssetApproval:p.visualAssetApproval,error:p.error,errorCode:p.errorCode};
          Object.assign(p,visuals.approval(settings));
          if(p.errorCode==='visual_assets_waiting'){p.error='';delete p.errorCode;}
          try{await storage.save(p);}catch(e){Object.assign(p,before);throw e;}
          if(C.workspace?.subject===subject)visuals.setDefaults(C.workspace,remember?settings:null);
          changed=true;
        };
        b.disabled=true;
        try{if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},apply);else await apply(true);}
        finally{b.disabled=false;}
        if(!changed)return say(t('진행 중인 작업이 끝난 뒤 다시 시도하세요.','Try again after the current job finishes.'));
        render();
        if(p.mode==='auto'&&p.stage===3&&!p.paused&&!p.error)return await execute(p);
        return say(t('이 프로젝트에 이미지 설정을 저장했습니다.','Saved image settings for this project.'));
      }
      if(a==='visual-mock'&&p)return await requestMockImage(p,false,visualProvider(p));
      if(a==='artwork-settings'&&p){focused=3;render();root.querySelector('[data-visual-panel]')?.scrollIntoView({block:'center'});return;}
      if(['visual-batch','visual-generate'].includes(a)&&p)return await manualArtwork(p,b.dataset.slot);
      if(a==='generate-image'&&p&&!working(p)){
        const instruction=root.querySelector('[data-image-instruction]')?.value||'';
        const start=async lock=>{if(!lock)return say(t('다른 탭에서 작업 중입니다.','This project is busy in another tab.'));return createDesignImage(p,b.dataset.stage,instruction);};
        if(navigator.locks)await navigator.locks.request('little-office-'+p.id,{ifAvailable:true},start);else await start(true);
        return;
      }
      if(!p)return;
      if(a==='toggle-board'||a==='wire-screen'){
        const step=focused??Math.min(p.stage,4),host=document.getElementById('project-board');
        if(!host||step<1)return;
        const open=a==='wire-screen'||host.hidden;
        showBoard(p,step,open,true);
        if(a==='wire-screen'){
          host.querySelector('[data-board-view="native"]')?.click();
          host.querySelector('[data-layer="'+Number(b.dataset.screenIndex)+'"]')?.click();
          if(!matchMedia('(min-width: 1000px)').matches)host.scrollIntoView({block:'start'});
        }
        return;
      }
      if(a==='copy-media'){
        const text=b.closest('details')?.querySelector('pre')?.textContent||'';
        await navigator.clipboard.writeText(text);say('제작 브리프를 복사했습니다.');return;
      }
      if(a==='show-workflow'){
        const workflow=root.querySelector('[data-workflow-history]');
        workflow?.focus({preventScroll:true});workflow?.scrollIntoView({block:'start'});return;
      }
      if(a==='step'){
        focused=Number(b.dataset.workflowStage??b.dataset.step);render();
        if(b.hasAttribute('data-workflow-stage')){
          const heading=root.querySelector('.stage-panel > header h2');
          if(heading){heading.tabIndex=-1;heading.focus();}
        }
        return;
      }
      if(a==='batch'||a==='selected-design'){
        const selectedPage=Math.floor(design(designPreview(p)).id/5),page=designPages.get(p.id)??selectedPage;
        designPages.set(p.id,a==='selected-design'?selectedPage:Math.max(0,Math.min(10000000,page+Number(b.dataset.dir))));
        render();
        root.querySelector('.design[tabindex="0"]:not(:disabled)')?.focus({preventScroll:true});return;
      }
      if(a==='design'){
        const id=Number(b.dataset.index);
        if(Number.isSafeInteger(id) && id>=0 && id<=50000004){
          designPages.set(p.id,Math.floor(id/5));
          await setDesignChoice(p,{designIndex:id,designBatch:Math.floor(id/5)},e.detail>0);
        }
        return;
      }
      if(a==='apply-design' || a==='cancel-design'){
        if(!canChangeDesign(p)||!p.designDraft)return;
        if(a==='cancel-design'){
          designPages.delete(p.id);
          await setDesignChoice(p,Object.fromEntries(Object.keys(p.designDraft).map(key=>[key,p[key]??null])));
          return;
        }
        b.disabled=true;
        try{
          if(designWrites.has(p))await designWrites.get(p);
          if(window.OfficeStageEdits.failed(p))throw Error(t('실패한 수정 요청을 취소하거나 다시 반영한 뒤 디자인 변경을 적용하세요.','Retry or cancel the failed change before applying a new design.'));
          if(!canChangeDesign(p)||!p.designDraft)return;
          const preview=designPreview(p),picked=design(preview);
          const label=t('디자인 선택 변경 · ','Change design · ')+picked.name+' · '+picked.font+' · '+picked.colors.join(' / ');
          await submitRevision(p,3,label,crypto.randomUUID(),'new',preview);
        }finally{b.disabled=false;}
        return;
      }
      if(a==='pause'){
        paused=!paused;p.paused=paused;if(!working(p))await storage.save(p);render();if(!paused&&!working(p)&&!p.error)await execute(p);return;
      }
      if(a==='retry'||a==='advance')return await execute(p,a==='retry'&&Boolean(connectionIssue(p)));
      if(a==='recheck')return await recheckSource(p,b.dataset.review==='prototype');
      if(a==='android-emulator')return await runAndroidEmulator(p,b.dataset.phase);
      if(working(p))return;
      if(a==='keycolor'){
        if(!canChangeDesign(p))return;
        pickProjectColors(designPreview(p),fields=>setDesignChoice(p,fields));
        return;
      }
      if(a==='answer'){
        const field=b.closest('fieldset'),q=getQs(p)[Number(b.dataset.q)];
        p.answers||={};
        p.answers[q.id]=b.dataset.option;
        field.querySelector('[data-custom]').value='';
        for(const option of field.querySelectorAll('.option')){
          option.classList.toggle('chosen',option===b);option.setAttribute('aria-pressed',String(option===b));
        }
        updatePlanControls(p);
        await storage.save(p);return;
      }
      else if(a==='wire')p.wireLayout=Number(b.dataset.layout);
      else if(a==='destination'){p.destination=document.getElementById('destination').value.trim();say('배포 인계 기록을 저장했습니다.');}
      else if(a==='export'){await E.exportProject(p);return;}
      else return;
      p.error='';await storage.save(p);render();
    }catch(err){say(err.message);}
  });
  async function boot(){
    root.innerHTML='<div class="starting"><img src="/assets/mark.svg" alt=""><h1>작업실을 여는 중입니다</h1><p>개인 실행기와 저장된 프로젝트를 확인합니다.</p></div>';
    try{
      const session=await C.ensure();
      await storage.open(session.vaultKey,session.isOwner?undefined:session.subject);
      storage.setCloud(session.cloudAvailable && session.backupEnabled?C.cloud:null,session.cloudAvailable?C.cloud:null);
      changes?.close();
      changes=window.BroadcastChannel?new BroadcastChannel(session.isOwner?'naoner-projects-v1':'naoner-projects-'+session.subject):null;
      if(changes)changes.onmessage=scheduleRefresh;
      await storage.sync();projects=await storage.load();
      const gateDraft=await window.OfficeHome.takeDraft(session);
      if(gateDraft)draft=gateDraft;
      loading=false;route();
    }
    catch(err){root.innerHTML='<div class="starting"><img src="/assets/mark.svg" alt=""><h1>실행기 연결이 필요합니다</h1><p>'+h(err.message)+'</p><button id="again" class="primary">다시 연결</button><button id="exit" class="quiet">로그인 화면</button></div>';document.getElementById('again').onclick=boot;document.getElementById('exit').onclick=C.logout;}
  }
  window.addEventListener('mo-languagechange',()=>{
    if(loading)return;
    const active=document.activeElement, id=active?.id;
    const field=root.querySelector('#brief');
    const selection=field&&active===field?[field.selectionStart,field.selectionEnd]:null;
    if(view==='home'){
      if(field)draft=field.value;
      home();
    }else if(view==='team'){
      const toolHelp=root.querySelector('.crew-tools')?.open,supervisorHelp=root.querySelector('.crew-supervisor')?.open;
      crewPage();root.querySelector('.crew-tools').open=Boolean(toolHelp);root.querySelector('.crew-supervisor').open=Boolean(supervisorHelp);
    }else if(['board','wireframe','library','connections','kits'].includes(view)){
      render();
    }else{
      renderChrome();
      const flow=root.querySelector('.planning-view .plan-flow');
      const guide=root.querySelector('[data-workflow-history] [data-flow-guide]');
      if(view==='project'&&guide){
        const state=globalThis.OfficeWorkflowGuide.capture(root);
        guide.outerHTML=globalThis.OfficeWorkflowGuide.render(locale.lang);
        globalThis.OfficeWorkflowGuide.restore(root,state);
      }
      if(view==='project'&&flow)flow.outerHTML=renderPlanningFlow(project());
      const brief=root.querySelector('.wire-brief');
      if(view==='project'&&brief){
        const open=brief.querySelector('details').open,p=project();
        brief.outerHTML=wire(p,p.stage===1&&p.mode==='guided'&&!working(p));
        root.querySelector('.wire-brief details').open=open;
        for(const section of root.querySelectorAll('[data-wire-section]')){
          section.querySelector('summary').textContent=t(...wireSections[section.dataset.wireSection]);
        }
      }
      if(view==='project')updateDesignEvidence(project());
      const supervisor=root.querySelector('.work-supervision'),submission=root.querySelector('.store-submission');
      const imagePanel=root.querySelector('.project-image-panel');
      const visualPanelNode=root.querySelector('[data-visual-panel]');
      if(view==='project'&&visualPanelNode)visualPanelNode.outerHTML=visualPanel(project());
      if(view==='project'&&imagePanel){
        const p=project(),stage=imagePanel.querySelector('[data-act="generate-image"]').dataset.stage;
        const typed=imagePanel.querySelector('input').value;
        imagePanel.outerHTML=window.OfficeDesignImages.panel(p,stage,C.workspace?.imageGenerationAvailable===true,imageWork.has(p.id),working(p));
        root.querySelector('[data-image-instruction]').value=typed;
      }
      if(view==='project'&&supervisor)supervisor.outerHTML=window.OfficeSupervisor.report(project(),focused??Math.min(project().stage,4),h,C.workspace?.agentWorkflowVersion);
      if(view==='project'&&submission){
        const open=Array.from(submission.querySelectorAll('details'),row=>row.open);
        submission.outerHTML=storeSubmission(project());
        root.querySelectorAll('.store-submission details').forEach((row,i)=>row.open=open[i]);
      }
      const board=root.querySelector('#project-board');
      if(view==='project' && board && !board.hidden){
        releaseBoard?.();releaseBoard=undefined;board.replaceChildren();
        const p=project();showBoard(p,focused??Math.min(p.stage,4),true);
      }
      const usage=root.querySelector('.mo-usage-history');
      if(view==='project' && usage){
        const expanded=usage.open,summaryFocused=usage.querySelector('summary')===active;
        usage.outerHTML=window.OfficeModelUsage.receipts(project());
        const updated=root.querySelector('.mo-usage-history');
        updated.open=expanded;
        if(summaryFocused)updated.querySelector('summary').focus({preventScroll:true});
      }
      const issue=root.querySelector('[data-connection-issue]');
      if(view==='project'&&issue&&project()?.error)issue.outerHTML=retryIssue(project());
      if(view==='kits')window.OfficeKitCatalog.mount(root.querySelector('#kit-catalog'));
    }
    if(active?.isConnected)return;
    const current=id&&document.getElementById(id);
    if(current){
      current.focus({preventScroll:true});
      if(selection)current.setSelectionRange(...selection);
    }else{
      for(const attr of ['data-mo-lang','data-view','data-mode','data-shelf','data-starter','data-member','data-kit','data-kit-tab']){
        if(!active?.hasAttribute(attr))continue;
        root.querySelector('['+attr+'="'+CSS.escape(active.getAttribute(attr))+'"]')?.focus({preventScroll:true});
        break;
      }
    }
  });
  window.addEventListener('hashchange',()=>{if(!loading)route();});boot();
})();
