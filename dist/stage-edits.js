(() => {
  'use strict';
  const drafts = new Map();
  const inputsInFlight = new Set();
  const artifactKeys = ['stage','planned','name','generatedSpec','generatedQuestions','recommendations','answers',
    'wireLayout','generatedHtml','prototypeHtml','acceptanceTests','prototypeAcceptanceTests','browserReview',
    'poChecks','prototypeDeviceRuns','research','releaseReview','composition'];
  const designKeys=['designIndex','designBatch','designKit','keyColor','colorPalette','colorMode','fontId'];
  const states = {pending:'반영 대기', applied:'반영 완료', failed:'반영 실패', cancelled:'취소됨'};
  const stageNames = ['기획','와이어프레임','기능·보안 검수','디자인','출시 검수'];

  function change(stage, text, id, action = 'new', designChoice, newVersion = false) {
    const value = String(text || '').trim();
    if (!Number.isInteger(stage) || stage < 0 || stage > 4 || !value || value.length > 1200)
      throw new Error('수정 요청은 1~1,200자로 입력해 주세요.');
    const created = Date.now();
    return rows => {
      if (action === 'new') {
        if (rows.some(row => row.id === id)) return rows;
        if (rows.length >= 50) throw new Error('프로젝트별 수정 요청은 최대 50개까지 저장합니다.');
        const row={id,stage,text:value,state:'pending',created};
        if(stage===4 && newVersion)row.newVersion=true;
        if(stage===3 && designChoice)row.designChoice=Object.fromEntries(designKeys.map(key=>[key,designChoice[key]??null]));
        return [...rows,row];
      }
      const old = rows.find(row => row.id === id);
      if (!old || old.state !== 'failed') throw new Error('현재 요청 상태를 확인한 뒤 다시 시도해 주세요.');
      return rows.map(row => row.id === id ? {...row,state:action === 'cancel' ? 'cancelled' : 'pending',error:''} : row);
    };
  }
  const pending = p => p.stageRequests?.find(row => row.state === 'pending' && row.stage <= p.stage);
  const failed = p => p.stageRequests?.some(row => row.state === 'failed');
  const applied = rows => (rows || []).filter(row => !row.state || row.state === 'applied')
    .sort((a,b)=>(a.at||a.created||0)-(b.at||b.created||0));
  function backup(p,nextFiles=p.visualAssetFiles) {
    const snapshot = {at:Date.now(),brief:p.brief,target:p.target,designIndex:p.designIndex,designBatch:p.designBatch,
      designKit:p.designKit,keyColor:p.keyColor,colorPalette:p.colorPalette,colorMode:p.colorMode,fontId:p.fontId,
      mode:p.mode,stageRequests:applied(p.stageRequests).map(({stage,text})=>({stage,text}))};
    for (const key of artifactKeys) if (p[key] !== undefined) snapshot[key] = structuredClone(p[key]);
    if(p.visualAssetsVersion===1&&p.visualAssetFiles){
      snapshot.visualAssetDigests=Object.fromEntries(Object.entries(p.visualAssetFiles).map(([id,file])=>[id,file.digest]));
      snapshot.visualAssetFiles=Object.fromEntries(Object.entries(p.visualAssetFiles).filter(([id,file])=>nextFiles?.[id]?.digest!==file.digest));
    }
    return snapshot;
  }
  async function regenerate(p, row, {api,input,build,verify,review}) {
    const target = structuredClone({...p,previousArtifact:undefined,log:undefined});
    const redesign=row.stage===3 && row.designChoice;
    if(redesign)for(const key of designKeys)target[key]=redesign[key]??null;
    target.stage = row.stage;
    target.stageRequests = [...applied(p.stageRequests), {...row,state:'applied',at:Date.now()}];
    target.research = target.releaseReview = null;
    const newVersion = row.stage === 4 && row.newVersion === true;
    if(newVersion){
      if(!p.generatedHtml?.trim() || !p.generatedSpec)throw new Error('새 버전을 만들려면 이전 버전의 기획과 최종 화면이 필요합니다.');
      target.appRevision=true;
    }
    if (row.stage <= 1 || newVersion) {
      const result = await api('plan',input(target),target);
      if (!result.spec?.name || !result.spec.features?.length || !result.spec.screens?.length)
        throw new Error('요청을 반영한 기획과 화면 구성을 받지 못했습니다.');
      if(newVersion && ['ios','android'].includes(p.target) && p.mobileReviewVersion===1 && !result.spec.mobileJourney)
        throw new Error('새 기획에 모바일 검수 동선이 빠졌습니다.');
      const wire = Number(result.recommendations?.wireLayout ?? p.wireLayout ?? 0);
      if (row.stage === 1 && JSON.stringify([p.generatedSpec?.name,p.generatedSpec?.features,p.generatedSpec?.screens,p.generatedSpec?.userFlow,p.generatedSpec?.mobileJourney,p.wireLayout]) ===
          JSON.stringify([result.spec.name,result.spec.features,result.spec.screens,result.spec.userFlow,result.spec.mobileJourney,wire]))
        throw new Error('화면 구성의 변경을 확인할 수 없습니다. 요청을 다시 반영해 주세요.');
      if (row.stage === 0 && JSON.stringify(p.generatedSpec) === JSON.stringify(result.spec) &&
          JSON.stringify(p.generatedQuestions) === JSON.stringify(result.questions))
        throw new Error('기획의 변경을 확인할 수 없습니다. 요청을 다시 반영해 주세요.');
      target.planned = true;
      target.name = result.spec.name;
      target.generatedSpec = result.spec;
      if(!newVersion){
        if (Array.isArray(result.questions)) target.generatedQuestions = result.questions;
        target.recommendations = result.recommendations || p.recommendations || {};
        if(p.recommendations?.topicKeyColor)target.recommendations={...target.recommendations,topicKeyColor:p.recommendations.topicKeyColor};
        target.wireLayout = [0,1,2].includes(wire) ? wire : 0;
        target.answers = Object.fromEntries((target.generatedQuestions || []).filter(q => p.answers?.[q.id]).map(q => [q.id,p.answers[q.id]]));
        for (const key of ['generatedHtml','prototypeHtml','browserReview','prototypeDeviceRuns','poChecks','composition']) target[key] = null;
        target.acceptanceTests = []; target.prototypeAcceptanceTests = [];
      }
    }
    if(row.stage>=2){
      const prototype = row.stage === 2, phase = prototype ? 'prototype' : 'final';
      const previous = (prototype && p.prototypeHtml) || p.generatedHtml || '';
      target.generatedHtml = previous;
      const result = await api('build',{...input(target),phase},target);
      if (!result.html?.trim()) throw new Error('요청을 반영한 실행 화면을 받지 못했습니다.');
      build(target,result,prototype);
      if (target.generatedHtml === previous) throw new Error('실행 화면의 변경을 확인할 수 없습니다. 요청을 다시 반영해 주세요.');
      if (row.stage === 4) await review(target);
      else await verify(target,phase);
      if (target.generatedHtml === previous) throw new Error('검수된 화면에서 변경을 확인할 수 없습니다.');
      if(newVersion)target.stage=5;
    }
    const updated=Object.fromEntries(artifactKeys.map(key => [key,target[key]]));
    if(target.visualAssetsVersion===1){
      const ids=new Set((target.generatedSpec?.visualAssets||[]).map(slot=>slot.id));
      updated.visualAssetFiles=Object.fromEntries(Object.entries(target.visualAssetFiles||{}).filter(([id])=>ids.has(id)));
      if(newVersion){updated.visualAssetApproval=target.visualAssetApproval;updated.imageAttempts=target.imageAttempts;}
      if(redesign||row.stage<=1)updated.visualAssetDraftFiles={};
    }
    if(redesign){
      for(const key of designKeys)updated[key]=target[key];
      updated.designDraft=null;
      updated.stage=4;
    }
    return updated;
  }

  async function download(snapshot,currentFiles) {
    const {generatedHtml,prototypeHtml,visualAssetFiles,visualAssetDigests,...plan} = snapshot;
    const files = {'project.json':JSON.stringify(plan,null,2)};
    const fonts=window.OfficeProjectFonts,asset=await fonts?.load(snapshot.fontId);
    const decorate=html=>asset?fonts.decorate(html,snapshot.fontId,asset):html;
    if (generatedHtml){
      const media=Object.fromEntries(Object.entries(visualAssetDigests||{}).map(([id,digest])=>[id,visualAssetFiles?.[id]||(currentFiles?.[id]?.digest===digest?currentFiles[id]:null)]));
      files['index.html']=decorate(visualAssetDigests&&plan.generatedSpec?.visualAssets?window.OfficeVisualAssets.decorate(generatedHtml,plan.generatedSpec.visualAssets,media):generatedHtml);
    }
    if (prototypeHtml) files['prototype.html'] = decorate(prototypeHtml);
    if(asset)files['licenses/'+snapshot.fontId+'-OFL.txt']=asset.license;
    for (const source of [generatedHtml,prototypeHtml].filter(Boolean))
      Object.assign(files,window.OfficeDesignLibrary?.licenses(source) || {},window.OfficeGalleryReferences?.licenses(source) || {});
    const url = URL.createObjectURL(window.OfficeEngine.archive(files)), link = document.createElement('a');
    link.href = url; link.download = 'mo-previous-revision.zip';
    document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function element(tag,text = '') {
    const el = document.createElement(tag); el.textContent = text; return el;
  }
  // The element the owner pointed at in the preview, kept per stage until the request is sent or cleared.
  const selections = new Map();
  function showSelection(key) {
    const chip = document.querySelector('[data-edit-selection]');
    if (!chip || chip.dataset.key !== key) return;
    const text = selections.get(key);
    chip.hidden = !text;
    chip.firstElementChild.textContent = text ? '고른 곳 · ' + text : '';
  }
  function attach(text) {
    const key = document.getElementById('stage-edit-text')?.dataset.key;
    if (!key || typeof text !== 'string' || !text.trim()) return;
    selections.set(key,text.trim().slice(0,200));
    showSelection(key);
    document.getElementById('stage-edit-text').focus({preventScroll:true});
  }
  function picking(on) {
    const button = document.querySelector('[data-edit-pick]');
    if (!button) return;
    button.setAttribute('aria-pressed',String(on));
    button.textContent = on ? '고르기 취소' : '화면에서 고르기';
  }
  function mount(host,p,stage,submit,report,canPick=false) {
    const newVersion=p.stage===5 && stage===4 && Boolean(p.generatedHtml);
    const t=window.OfficeLocale.t;
    const key = p.id + ':' + stage, form = element('form'), title = element('h3',newVersion?t('완성 앱 개선','Improve this app'):stageNames[stage]+' 수정 요청');
    host.className = 'stage-edits';
    const label = element('label','변경할 내용'), input = element('textarea'), send = element('button',newVersion?t('새 버전 만들기','Build a new version'):'수정 요청 반영');
    input.id = 'stage-edit-text'; label.htmlFor = input.id; input.maxLength = 1200; input.rows = 3; input.required = true;
    input.placeholder = ['예: 대상 사용자를 동네 주민으로 바꿔 주세요.','예: 검색 화면을 첫 화면으로 옮겨 주세요.',
      '예: 빈 제목을 저장하면 입력 안내를 보여 주세요.','예: 기본 버튼 모서리를 둥글게 바꿔 주세요.',
      '예: 모바일에서 결제 안내가 잘리지 않도록 수정 후 검수해 주세요.'][stage];
    if(newVersion){
      input.placeholder=t('추가할 기능이나 고치고 싶은 동작을 적어 주세요.','Describe a feature to add or a behavior to change.');
      form.append(element('p',t('현재 기획과 코드에 요청을 반영합니다. 새 버전이 검수를 통과할 때까지 현재 앱을 계속 쓸 수 있습니다.','The new version starts from your current plan and code. Your current app stays available while the new version is checked.')));
    }
    input.value = drafts.get(key) || '';
    input.oninput = () => { if (input.value) drafts.set(key,input.value); else drafts.delete(key); };
    send.type = 'submit'; send.className = 'primary'; send.disabled = inputsInFlight.has(key);
    form.onsubmit = async event => {
      event.preventDefault();
      if (inputsInFlight.has(key)) return;
      const original = input.value, selected = selections.get(key);
      inputsInFlight.add(key); send.disabled = true;
      try {
        await submit(stage,selected ? '고른 곳: ' + selected + '\n' + original : original);
        if (selections.get(key) === selected) {selections.delete(key); showSelection(key);}
        if (drafts.get(key) === original) {drafts.delete(key); if (input.value === original) input.value = '';}
      } catch (error) {report(error.message);}
      finally {inputsInFlight.delete(key); const current = document.getElementById('stage-edit-text'); if (current?.dataset.key === key) {current.form.querySelector('button[type=submit]').disabled = false; current.value = drafts.get(key) || '';}}
    };
    input.dataset.key = key;
    const chip = element('p'), clear = element('button','지우기');
    chip.className = 'edit-selection'; chip.dataset.editSelection = ''; chip.dataset.key = key;
    clear.type = 'button'; clear.className = 'quiet'; clear.onclick = () => {selections.delete(key); showSelection(key);};
    chip.append(element('span'),clear);
    const tools = element('div'); tools.className = 'edit-tools';
    if (canPick) {
      const pick = element('button','화면에서 고르기');
      pick.type = 'button'; pick.className = 'quiet'; pick.dataset.editPick = ''; pick.setAttribute('aria-pressed','false');
      pick.title = '보드의 앱 화면에서 바꿀 곳을 눌러 요청에 붙입니다.';
      pick.onclick = () => host.dispatchEvent(new CustomEvent('mo-pick-request',{bubbles:true}));
      tools.append(pick);
    }
    tools.append(send);
    form.append(label,chip,input,tools); host.append(title,form);
    showSelection(key);
    const requests = (p.stageRequests || []).filter(row=>row.stage===stage);
    if (requests.length) {
      const history = element('details'), list = element('ol');
      history.open = requests.some(row=>row.state === 'pending'||row.state==='failed');
      history.append(element('summary','수정 이력 '+requests.length+'건'));
      for (const row of requests.slice().reverse()) {
        const item = element('li'), state = element('b',states[row.state] || '반영 완료');
        item.append(state,element('p',row.text));
        if (row.state === 'failed') {
          item.append(element('small',row.error || '변경 전 결과가 보존되었습니다.'));
          for (const [action,caption] of [['retry','다시 반영'],['cancel','요청 취소']]) {
            const button = element('button',caption); button.type='button'; button.className='quiet';
            button.onclick=async()=>{button.disabled=true;try{await submit(stage,row.text,row.id,action);}catch(e){report(e.message);}finally{button.disabled=false;}};
            item.append(button);
          }
        }
        list.append(item);
      }
      history.append(list); host.append(history);
    }
    if (p.previousArtifact) {
      const button = element('button','수정 전 버전 다운로드'); button.type='button';button.className='quiet';
      button.onclick=async()=>{button.disabled=true;try{await download(p.previousArtifact,p.visualAssetFiles);}catch(error){report(error.message);}finally{button.disabled=false;}};
      host.append(button);
    }
  }
  window.OfficeStageEdits = Object.freeze({change,pending,failed,applied,backup,regenerate,mount,attach,picking});
})();
