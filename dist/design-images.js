(() => {
  'use strict';
  const model='gpt-image-2',prefix='data:image/jpeg;base64,';
  const t=(ko,en)=>globalThis.OfficeLocale?.t(ko,en)??ko;
  const escape=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const stageFor=step=>step===1?'wireframe':step===3?'design':null;
  function valid(image){
    const url=image?.dataUrl;
    return image?.model===model&&['wireframe','design'].includes(image.stage)&&typeof url==='string'&&url.length<=prefix.length+4*Math.ceil(650000/3)&&/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]*={0,2}$/i.test(url);
  }
  function decorate(html,image){
    if(typeof html!=='string'||!valid(image)||html.includes('data-mo-generated-image='))return html;
    const tags=/<!--[\s\S]*?-->|<(script|style|template|textarea|title|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>|<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    let slot=0,lead=0,screen=0,main=0,body=0,cover=false;
    for(const match of html.matchAll(tags)){
      const tag=match[0],end=match.index+tag.length;
      if(!/^<(?:div|section|article|header|main|body)\b/i.test(tag))continue;
      const target=tag.match(/\sdata-mo-image-slot\s*=\s*(["'])(wireframe|design)\1/i);
      if(target?.[2]===image.stage){slot=end;cover=/\sdata-mo-image-fit\s*=\s*(["'])cover\1/i.test(tag);break;}
      if(!lead&&/\sdata-mo-region\s*=\s*(["'])lead\1/i.test(tag))lead=end;
      if(!screen&&/\sdata-office-screen\s*=\s*(["'])0\1/i.test(tag))screen=end;
      if(!main&&/^<main\b/i.test(tag))main=end;
      if(!body&&/^<body\b/i.test(tag))body=end;
    }
    const at=slot||lead||screen||main||body;if(!at)return html;
    const imageStyle=cover?'width:100%;height:var(--mo-image-height,auto);aspect-ratio:var(--mo-image-ratio,3/2);object-fit:cover;object-position:var(--mo-image-position,center)':'width:100%;height:auto;max-height:clamp(9rem,30vh,21rem);object-fit:contain';
    const figure='<figure data-mo-generated-image="'+image.stage+'" style="margin:'+(cover?'0':'0 0 1rem')+';max-width:100%"><img src="'+image.dataUrl+'" alt="'+escape(image.alt)+'" style="display:block;'+imageStyle+'"></figure>';
    return html.slice(0,at)+figure+html.slice(at);
  }
  function useful(p){return /사진|그림|삽화|일러스트|갤러리|포트폴리오|룩북|전시|패션|여행|풍경|식물|반려|동물|요리|레시피|메뉴판|웹툰|동화|캐릭터|포스터|표지|미술|상품\s*(사진|카탈로그)|\b(?:photos?|gallery|portfolio|illustrations?|lookbook|recipes?|artwork|landscapes?|exhibition|storybook)\b/i.test(p.brief||'');}
  function prompt(p,stage,spec,design,instruction){
    return {stage,projectName:String(spec.name||p.name||'MO').slice(0,180),screen:String(spec.screens?.[0]||spec.name||'Home').slice(0,500),brief:String(spec.description||p.brief).slice(0,10000),instruction:String(instruction||'').slice(0,1800),palette:(stage==='wireframe'?['#ffffff','#191919']:design.colors||[]).filter(c=>/^#[\da-f]{6}$/i.test(c)).slice(0,8),layout:String(design.layout||'').slice(0,750)};
  }
  function note(){return t('GPT Image 2 · 개인 실행기의 OpenAI API 사용료가 별도로 청구됩니다. 이 모델의 지원 종료 예정일은 2027년 2월 10일입니다.','GPT Image 2 uses separately billed OpenAI API credits on your launcher. The model is scheduled to retire on February 10, 2027.');}
  function settings(){return t('개인 실행기에 OPENAI_API_KEY를 설정하고 실행기를 다시 시작한 뒤 작업실에 다시 연결하세요.','Set OPENAI_API_KEY on your launcher, restart it, then reconnect to the studio.');}
  function home(available,opted,mock=false,canGuide=false,providers={openai:available,higgsfield:false},selected='openai',legacy=true){
    const models=[['higgsfield','Higgsfield · Nano Banana Pro'],['openai','OpenAI · GPT Image 2']];
    const options=models.map(([id,name])=>'<option value="'+id+'" '+(selected===id?'selected ':'')+(providers[id]?'':'disabled')+'>'+name+(providers[id]?'':t(' · 미연결',' · disconnected'))+'</option>').join('');
    return '<details class="design-image-options"><summary>'+t('이미지 생성 설정','Image generation settings')+'</summary>'+(legacy?'<label><input id="auto-design-images" type="checkbox" '+(opted?'checked ':'')+(available?'':'disabled')+'>'+t('시각 자료가 필요한 프로젝트에만 자동 생성','Generate automatically for visually oriented projects')+'</label><small>'+t('와이어프레임과 디자인 단계에서 각각 최대 한 장을 생성합니다.','Generates at most one image per wireframe and design stage.')+' '+note()+(available?'':' '+settings())+'</small>':'')+'<label><input id="auto-ui-mock" type="checkbox" '+(mock?'checked ':'')+(mock||canGuide&&providers[selected]?'':'disabled')+'>'+t('최종 화면을 만들기 전에 UI 시안 한 장을 생성해요','Generate one UI mockup before building the final screens')+'</label><label>'+t('시안 생성 모델','Mockup image model')+' <select id="auto-ui-provider" '+(canGuide&&models.some(([id])=>providers[id])?'':'disabled')+'>'+options+'</select></label><small>'+t('선택한 모델로 한 장을 만든 뒤 그 시안으로 앱을 제작합니다. Higgsfield 크레딧이나 OpenAI API 사용료가 들며, 첨부한 시안이 있으면 그 파일을 사용합니다.','Generates one reference with the selected model and uses it to build the app. This uses Higgsfield credits or OpenAI API billing. An attached reference takes precedence.')+'</small></details>';
  }
  function panel(p,stage,available,working,locked=false){
    const asset=p.designImages?.[stage],attempt=p.imageAttempts?.[stage];
    const resume=['working','interrupted'].includes(attempt?.status),has=valid(asset);
    const action=resume?t('이전 요청 상태 확인','Check previous request'):has?t('새 이미지 생성','Generate a replacement'):t('이미지 생성','Generate image');
    const state=working?t('이미지를 만드는 중입니다.','Generating image…'):resume?t('이전 요청의 결과를 확인할 수 있습니다.','Check the previous image request for its result.'):attempt?.status==='saved'?t('프로젝트에 저장됨','Saved to project'):'';
    return '<section class="project-image-panel" aria-label="'+t('프로젝트 이미지','Project image')+'"><h3>'+t(stage==='wireframe'?'와이어프레임 이미지':'디자인 이미지',stage==='wireframe'?'Wireframe image':'Design image')+'</h3>'+(has?'<img class="project-image-result" src="'+asset.dataUrl+'" alt="'+escape(asset.alt)+'">':'')+'<label>'+t('이미지 요청 사항','Image instructions')+'<input data-image-instruction maxlength="1800" placeholder="'+t('예: 동네책방의 창가 풍경','For example, a neighborhood bookshop window')+'" value="'+escape(attempt?.request?.instruction||'')+'" '+(working||resume?'disabled':'')+'></label><button type="button" class="quiet" data-act="generate-image" data-stage="'+stage+'" '+(!available||working||locked?'disabled':'')+'>'+action+'</button><small>'+note()+(available?'':' '+settings())+'</small><span role="status">'+escape(attempt?.error||state)+'</span></section>';
  }
  window.OfficeDesignImages=Object.freeze({model,valid,decorate,useful,prompt,home,panel,stageFor});
})();
