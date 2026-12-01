(() => {
  'use strict';
  const t=(ko,en)=>globalThis.OfficeLocale?.t(ko,en)??ko;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const model=id=>id==='codex'?t('ChatGPT 구독 · 이미지 생성','ChatGPT subscription · image generation'):id==='higgsfield'?'Higgsfield · Nano Banana Pro':'OpenAI · GPT Image 2';
  const modelId=id=>id==='codex'?'chatgpt-image':id==='higgsfield'?'nano_banana_pro':'gpt-image-2';
  const providers=['codex','higgsfield','openai'];
  const limit=6;
  const planLimit=48;
  const kinds={icon:['큰 아이콘','Large icon'],photo:['사진','Photo'],illustration:['일러스트','Illustration']};
  const available=(w,id)=>w?.visualAssetsVersion===1&&(id==='codex'?w.subscriptionImageVersion===1:id==='higgsfield'?w.higgsfieldImageAvailable===true:w.imageGenerationAvailable===true);
  // The subscription adds no charge, so a project that has no image settings yet uses it without asking.
  const automatic=w=>available(w,'codex')?{provider:'codex',limit,remaining:limit,auto:true}:null;
  const connect=w=>!w?.higgsfieldImageAvailable&&w?.personalImageLoginVersion===1?'<button type="button" class="quiet" data-personal-image-connect>'+t('Higgsfield 개인 계정 연결','Connect personal Higgsfield')+'</button>':'';
  const price=id=>id==='codex'?t('추가 요금 없이 연결한 ChatGPT 구독의 사용 한도를 씁니다.','Uses the connected ChatGPT subscription allowance at no extra charge.'):id==='higgsfield'?t('Higgsfield 개인 워크스페이스의 크레딧을 씁니다.','Uses credits from your personal Higgsfield workspace.'):t('실행기에 연결한 OpenAI API 계정에 청구됩니다.','Billed to the OpenAI API account connected to your launcher.');
  const pending=attempt=>['working','interrupted'].includes(attempt?.status);
  const attemptKey=id=>'visual-'+id;
  function inventory(p){
    const slots=p.generatedSpec?.visualAssets;
    return globalThis.OfficeVisualAssets?.validSlots(slots,p.generatedSpec?.screens)?slots:null;
  }
  function rules(d,p){
    const grid=globalThis.OfficeDesignLibrary.layoutGrid;
    return JSON.stringify({layout:d.layout,font:d.font,kit:d.kitId,component:d.tokens,style:d.style,
      screenGrid:p.target==='web'?grid.desktop:grid.mobile,baselinePx:grid.unit,
      ...(p.uiMockOrder==='image-first'&&p.uiMockRules?{reference:p.uiMockRules.digest}: {})}).slice(0,750);
  }
  // Artwork does not depend on the typeface. Leaving the font out keeps saved images valid when a project's font changes,
  // and keys saved before this rule (which include the font) still match once it is removed from them.
  const fontless=key=>typeof key==='string'?key.replace(/\\"font\\":.*?,(?=\\"kit\\")/,''):key;
  function signature(slot,d,p){
    return fontless(JSON.stringify([slot.id,slot.kind,slot.subject,slot.aspect,slot.screen,slot.alt,rules(d,p),d.colors]));
  }
  function saved(p,slot,d){
    return Boolean(matchingFile(p,slot,d));
  }
  function matchingFile(p,slot,d){
    const key=signature(slot,d,p);
    return [p.visualAssetFiles?.[slot.id],p.visualAssetDraftFiles?.[slot.id]].find(file=>fontless(file?.designKey)===key&&globalThis.OfficeVisualAssets.validFile(file,slot.id));
  }
  function options(w,selected){
    return providers.map(id=>'<option value="'+id+'" '+(selected===id?'selected ':'')+(available(w,id)?'':'disabled')+'>'+model(id)+(available(w,id)?'':t(' · 미연결',' · disconnected'))+'</option>').join('');
  }
  const prefKey=w=>w?.subject?'mo.design-defaults.v1.'+w.subject:null;
  const validDefaults=value=>value&&providers.includes(value.provider)&&[limit,planLimit].includes(value.limit)&&typeof value.mock==='boolean';
  function defaults(w){
    try{
      const key=prefKey(w),saved=key&&JSON.parse(localStorage.getItem(key));
      return validDefaults(saved)?saved:null;
    }catch{return null;}
  }
  function setDefaults(w,value){
    const key=prefKey(w);if(!key)return false;
    try{
      if(value===null)localStorage.removeItem(key);
      else if(validDefaults(value))localStorage.setItem(key,JSON.stringify({provider:value.provider,limit:value.limit,mock:value.mock}));
      else return false;
      return true;
    }catch{return false;}
  }
  function approval(value){
    return {uiMockProvider:value.provider,automaticUIMock:value.mock,visualAssetApproval:{provider:value.provider,limit:value.limit,remaining:value.limit}};
  }
  function panel(p,d,w,locked,provider){
    const slots=inventory(p),wrap=body=>'<section class="asset-studio" data-visual-panel><h3>'+t('이미지 제작 설정','Image settings')+'</h3>'+body+'</section>';
    if(!slots)return wrap('<p>'+t('화면별 이미지 목록이 아직 없어요. 최신 실행기를 연결한 뒤 기획 단계에서 이미지 목록을 요청해 주세요.','A screen-by-screen artwork list is missing. Connect the latest launcher and request an artwork list in the planning stage.')+'</p>');
    const rows=slots.map(slot=>{
      const file=matchingFile(p,slot,d),ready=Boolean(file),attempt=p.imageAttempts?.[attemptKey(slot.id)];
      const check=pending(attempt);
      const action=check?t('요청 결과 확인','Check result'):ready?t('다시 생성 · 1장','Regenerate · 1 image'):t('생성 · 1장','Generate · 1 image');
      const state=check?t('요청 결과 대기','Awaiting result'):attempt?.status==='failed'?attempt.error:ready?model(file.provider):t('생성 대기','Awaiting generation');
      return '<li>'+(ready?'<img src="'+esc(file.dataUrl)+'" alt="'+esc(slot.alt)+'" loading="lazy">':'')+'<div><strong>'+esc(slot.subject)+'</strong><small>'+esc(slot.screen)+' · '+t(...kinds[slot.kind])+' · '+esc(state)+'</small></div><button type="button" class="quiet" data-act="visual-generate" '+(check?'':'data-needs-provider')+' data-slot="'+esc(slot.id)+'" '+(locked||!check&&!available(w,provider)?'disabled':'')+'>'+action+'</button></li>';
    }).join('');
    const count=slots.filter(s=>!saved(p,s,d)).length;
    const pref=defaults(w);
    const selectedLimit=p.visualAssetApproval?.limit||pref?.limit||planLimit;
    const generatingMock=p.automaticUIMock??pref?.mock??true;
    const disabled=locked?'disabled':'';
    const buttonDisabled=locked||!available(w,provider)?'disabled':'';
    const controls='<label>'+t('이미지 모델','Image model')+' <select data-visual-provider '+disabled+'>'+options(w,provider)+'</select></label>'+
      '<small data-image-price>'+price(provider)+'</small>'+connect(w)+
      '<label>'+t('그림 생성 한도','Artwork allowance')+' <select data-visual-limit '+disabled+'><option value="6" '+(selectedLimit===limit?'selected':'')+'>'+t('최대 6장','Up to 6 images')+'</option><option value="48" '+(selectedLimit===planLimit?'selected':'')+'>'+t('기획한 그림 전체 · 최대 48장','All planned artwork · up to 48 images')+'</option></select></label>'+
      '<label><input type="checkbox" data-visual-mock '+(generatingMock?'checked ':'')+disabled+'> '+t('첨부 시안이 없으면 첫 화면 시안 1장도 생성','Also generate one first-screen mockup if none is attached')+'</label>'+
      '<label><input type="checkbox" data-remember-design '+(pref?'checked ':'')+disabled+'> '+t('이 브라우저에서 내 다음 자동 프로젝트에도 사용','Use for my future automatic projects in this browser')+'</label>'+
      (pref?'<button type="button" class="quiet" data-act="forget-design-defaults" '+disabled+'>'+t('저장한 기본값 해제','Forget saved defaults')+'</button>':'')+
      '<button type="button" class="primary" data-act="authorize-artwork" data-needs-provider '+buttonDisabled+'>'+
      (p.mode==='auto'&&p.stage===3?t('이 설정으로 제작 계속','Continue with these settings'):t('이미지 설정 적용','Apply image settings'))+'</button>';
    const batch=count?'<button type="button" class="quiet" data-act="visual-batch" data-needs-provider '+buttonDisabled+'>'+t('다음 '+Math.min(limit,count)+'장 생성','Generate next '+Math.min(limit,count))+'</button>':'';
    const mock='<button type="button" class="quiet" data-act="visual-mock" data-needs-provider '+buttonDisabled+'>'+t('첫 화면 시안만 생성 · 1장','Generate only the first screen · 1 image')+'</button>';
    const status=slots.length?t('기획한 그림 '+slots.length+'장 중 '+(slots.length-count)+'장을 저장했습니다.',(slots.length-count)+' of '+slots.length+' planned images saved.'):
      t('기획한 화면에 필요한 큰 아이콘과 그림이 없습니다.','The planned screens do not require any large icons or artwork.');
    return wrap('<p>'+status+'</p>'+controls+'<details data-visual-items><summary>'+t('그림별 확인·다시 생성','Inspect or regenerate individual images')+'</summary>'+mock+batch+'<ul>'+rows+'</ul></details>');

  }
  function request(p,slot,d,provider){
    return {stage:'visual-asset',provider,asset:{...slot},projectName:String(p.generatedSpec?.name||p.name||'MO').slice(0,180),target:p.target,screen:slot.screen,
      brief:String(p.generatedSpec?.description||p.brief).slice(0,3600),instruction:(p.uiMockOrder==='image-first'&&p.uiMockRules?p.uiMockRules.observations.join(' '):'').slice(0,1200),
      palette:d.colors,layout:rules(d,p)};
  }
  // Reserve space for source, test results and encrypted backup metadata before spending credits.
  function budget(p,slot,slots,collection){
    const other={...p[collection]};delete other[slot.id];
    const size=new TextEncoder().encode(JSON.stringify({...p,[collection]:other})).length;
    const remaining=slots.filter(s=>!other[s.id]).length;
    const room=Math.floor((3*1024*1024-480*1024-size)*.72/Math.max(1,remaining));
    if(room<12*1024)throw Error(t('그림을 저장할 공간이 부족합니다. 프로젝트 저장 공간을 확인해 주세요.','There is too little space for this image. Check your project storage.'));
    return Math.min(240*1024,room);
  }
  globalThis.OfficeProjectVisuals={limit,planLimit,model,modelId,automatic,defaults,setDefaults,validDefaults,approval,price,panel,inventory,saved,matchingFile,signature,available,request,budget,pending,attemptKey};
})();
