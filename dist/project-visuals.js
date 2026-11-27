(() => {
  'use strict';
  const t=(ko,en)=>globalThis.OfficeLocale?.t(ko,en)??ko;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const model=id=>id==='higgsfield'?'Higgsfield · Nano Banana Pro':'OpenAI · GPT Image 2';
  const limit=6;
  const planLimit=48;
  const kinds={icon:['큰 아이콘','Large icon'],photo:['사진','Photo'],illustration:['일러스트','Illustration']};
  const available=(w,id)=>w?.visualAssetsVersion===1&&(id==='higgsfield'?w.higgsfieldImageAvailable===true:w.imageGenerationAvailable===true);
  const connect=w=>!w?.higgsfieldImageAvailable&&w?.personalImageLoginVersion===1?'<button type="button" class="quiet" data-personal-image-connect>'+t('Higgsfield 개인 계정 연결','Connect personal Higgsfield')+'</button>':'';
  const price=id=>id==='higgsfield'?t('Higgsfield 개인 워크스페이스의 크레딧을 씁니다.','Uses credits from your personal Higgsfield workspace.'):t('실행기에 연결한 OpenAI API 계정에 청구됩니다.','Billed to the OpenAI API account connected to your launcher.');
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
  function signature(slot,d,p){
    return JSON.stringify([slot.id,slot.kind,slot.subject,slot.aspect,slot.screen,slot.alt,rules(d,p),d.colors]);
  }
  function saved(p,slot,d){
    return Boolean(matchingFile(p,slot,d));
  }
  function matchingFile(p,slot,d){
    const key=signature(slot,d,p);
    return [p.visualAssetFiles?.[slot.id],p.visualAssetDraftFiles?.[slot.id]].find(file=>file?.designKey===key&&globalThis.OfficeVisualAssets.validFile(file,slot.id));
  }
  function options(w,selected){
    return ['higgsfield','openai'].map(id=>'<option value="'+id+'" '+(selected===id?'selected ':'')+(available(w,id)?'':'disabled')+'>'+model(id)+(available(w,id)?'':t(' · 미연결',' · disconnected'))+'</option>').join('');
  }
  function home(w,provider,allowance){
    return '<details class="design-image-options"><summary>'+t('큰 아이콘·이미지 제작','Large icons and artwork')+'</summary><label>'+t('자동 생성','Automatic generation')+
      ' <select id="visual-preapproval"><option value="" '+(!provider?'selected':'')+'>'+t('디자인 단계에서 결정','Decide at the design stage')+'</option>'+options(w,provider)+'</select></label><label>'+t('미리 승인할 수량','Preauthorized images')+
      ' <select id="visual-allowance" '+(!provider?'disabled':'')+'><option value="6" '+(allowance===limit?'selected':'')+'>'+t('첫 6장까지','First six images')+'</option><option value="48" '+(allowance===planLimit?'selected':'')+'>'+t('기획에 필요한 그림 전체 · 최대 48장','All artwork in the plan · up to 48 images')+'</option></select></label><small>'+
      t('모델을 고르면 선택한 한도 안에서 그림 한 장마다 생성을 요청합니다. 추가 생성은 디자인 단계에서 선택하세요.','Choosing a model authorizes an image request for each planned asset up to this limit. Approve extras in the design stage.')+
      ' '+price('higgsfield')+' '+price('openai')+'</small>'+connect(w)+'</details>';
  }
  function workflow(w,provider,attached=false){
    const cost=attached?t('첨부한 시안을 쓰고 그림만 최대 48장 요청합니다.','Uses your attached mockup and requests up to 48 assets.'):
      t('첫 화면 시안 1장과 기획에 필요한 그림 최대 48장을 요청합니다.','Requests one screen mockup and up to 48 planned assets.');
    return '<section class="visual-workflow"><label for="visual-workflow">'+t('규칙 먼저 · 디자인 전체 자동 제작','Rules first · automate the full design')+'</label>'+
      '<select id="visual-workflow"><option value="" '+(!provider?'selected':'')+'>'+t('자동 제작 모델 선택','Choose an automation model')+'</option>'+options(w,provider)+'</select>'+
      '<p>'+t('그리드와 키라인을 정하고 첫 화면 시안과 큰 아이콘·이미지를 만든 뒤 앱을 구현하고 검수합니다.','Set the grid and keylines, create a mockup and artwork, then build and test the app.')+' '+cost+
      ' '+(provider?price(provider):t('Higgsfield 개인 크레딧 또는 실행기의 OpenAI API 요금이 그림마다 듭니다.','Each generated image uses personal Higgsfield credits or OpenAI API billing.'))+'</p>'+connect(w)+'</section>';
  }
  function panel(p,d,w,locked,provider){
    const slots=inventory(p),wrap=body=>'<section class="asset-studio" data-visual-panel><h3>'+t('화면에 쓸 아이콘과 이미지','Icons and images for your screens')+'</h3>'+body+'</section>';
    if(!slots)return wrap('<p>'+t('화면별 이미지 목록이 아직 없어요. 최신 실행기를 연결한 뒤 기획 단계에서 이미지 목록을 요청해 주세요.','A screen-by-screen artwork list is missing. Connect the latest launcher and request an artwork list in the planning stage.')+'</p>');
    if(!slots.length)return wrap('<p>'+t('이번 기획에는 새로 그릴 큰 아이콘이나 이미지가 없습니다.','This plan calls for no new large icons or artwork.')+'</p>');
    const rows=slots.map(slot=>{
      const file=matchingFile(p,slot,d),ready=Boolean(file),attempt=p.imageAttempts?.[attemptKey(slot.id)];
      const check=pending(attempt);
      const action=check?t('요청 결과 확인','Check result'):ready?t('다시 생성 · 1장','Regenerate · 1 image'):t('생성 · 1장','Generate · 1 image');
      const state=check?t('요청 결과 대기','Awaiting result'):attempt?.status==='failed'?attempt.error:ready?model(file.provider):t('생성 대기','Awaiting generation');
      return '<li>'+(ready?'<img src="'+esc(file.dataUrl)+'" alt="'+esc(slot.alt)+'" loading="lazy">':'')+'<div><strong>'+esc(slot.subject)+'</strong><small>'+esc(slot.screen)+' · '+t(...kinds[slot.kind])+' · '+esc(state)+'</small></div><button type="button" class="quiet" data-act="visual-generate" data-slot="'+esc(slot.id)+'" '+(locked||!check&&!available(w,provider)?'disabled':'')+'>'+action+'</button></li>';
    }).join('');
    const count=slots.filter(s=>!saved(p,s,d)).length;
    const controls='<label>'+t('생성 모델','Image model')+' <select data-visual-provider '+(locked?'disabled':'')+'>'+options(w,provider)+'</select></label>'+
      '<small>'+price(provider)+'</small>'+connect(w);
    const batch=count?'<button type="button" class="quiet" data-act="visual-batch" '+(locked||!available(w,provider)?'disabled':'')+'>'+t('다음 '+Math.min(limit,count)+'장 생성','Generate next '+Math.min(limit,count))+'</button>':'';
    return wrap('<p>'+t('선택한 시안의 색상과 그리드에 맞춰 그림을 만듭니다.','Artwork follows the palette and grid of the selected design.')+' '+t('총 '+slots.length+'장 중 '+(slots.length-count)+'장 저장됨',(slots.length-count)+' of '+slots.length+' saved')+'</p>'+controls+batch+'<ul>'+rows+'</ul>');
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
  globalThis.OfficeProjectVisuals={limit,planLimit,model,workflow,home,panel,inventory,saved,matchingFile,signature,available,request,budget,pending,attemptKey};
})();
