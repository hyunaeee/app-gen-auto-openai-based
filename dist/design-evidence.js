(() => {
  'use strict';
  const library=globalThis.OfficeDesignLibrary;
  const gallery=globalThis.OfficeGalleryReferences;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const componentSelector='.mo-button,.mo-field,.mo-card,.mo-list,.mo-tabs,.mo-toolbar,.mo-chip,.mo-dialog,.mo-switch,.mo-app-nav';
  const galleryRoles=['grid','row','summary','heading','toolbar','measure','content','item','caption'];

  function inspect(html){
    if(!html)return null;
    // Template contents remain inert, including scripts, custom elements and image URLs.
    const template=document.createElement('template');
    template.innerHTML=html;
    const nodes=template.content;
    for(const el of nodes.querySelectorAll('template,noscript,textarea,pre,code'))el.remove();
    const sheet=nodes.querySelector('style[data-mo-kit]');
    const gallerySheet=nodes.querySelector('style[data-mo-gallery]');
    const ref=gallery.get(gallerySheet?.dataset.moGallery);
    const kit=library.get(sheet?.dataset.moKit);
    const touch=sheet?.textContent.match(/--mo-platform-touch\s*:\s*(\d+)px\b/)?.[1];
    const applicable=galleryRoles.filter(role=>gallerySheet?.textContent.includes('.mo-ref-'+role+'{'));
    const roleSelector=applicable.map(role=>'.mo-ref-'+role).join(',');
    for(const el of nodes.querySelectorAll('script,style,title,iframe,object,embed'))el.remove();
    return {kit,ref,touch,components:kit?nodes.querySelectorAll(componentSelector).length:0,
      refElements:ref&&roleSelector?nodes.querySelectorAll(roleSelector).length:0};
  }
  const link=(url,label)=>'<a class="kit-source" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';

  function render(project,selected,lang='ko'){
    const t=(ko,en)=>lang==='en'?en:ko;
    const kit=library.get(selected?.kitId);
    const actual=inspect(project.generatedHtml);
    const frame=project.figmaReference?.url===project.figmaUrl&&/^https:\/\/www\.figma\.com\/design\//.test(project.figmaUrl)?project.figmaReference:null;
    const bindings=globalThis.OfficeScreenComponents?.plan(project)||[];
    if(!kit&&!actual?.kit&&!actual?.ref&&!frame&&!bindings.length)return '';
    const profile=library.mobileProfile?.(project.target);
    const ref=gallery.get(selected?.galleryId);
    const sources=kit?globalThis.OfficeWebReferences.select(project).map(row=>globalThis.OfficeKitCatalog.displayReference(row,lang)):[];
    const rows=[];
    if(frame){
      const metrics=[];
      if(frame.width&&frame.height)metrics.push(frame.width+' × '+frame.height);
      if(frame.colors?.length)metrics.push(t('색상','Colors')+' '+frame.colors.slice(0,3).join(', '));
      if(frame.fonts?.length)metrics.push(t('글꼴','Fonts')+' '+frame.fonts.slice(0,2).join(', '));
      if(frame.spacing?.length)metrics.push(t('간격','Spacing')+' '+frame.spacing.slice(0,4).join(' / ')+'px');
      rows.push('<li data-design-frame><b>'+link(frame.url,'Figma · '+frame.name)+'</b><p>'+esc(metrics.join(' · '))+'</p></li>');
    }
    if(kit)rows.push('<li><b>'+link(kit.homepage,kit.name+' '+kit.version)+'</b><p>'+esc(t('기본 컴포넌트와 아이콘','Base components and icons'))+' · '+esc(library.icons(kit.id).name)+'</p></li>');
    if(kit&&profile)rows.push('<li><b>'+link(profile.touchSource,profile.name)+'</b><p>'+esc(t('터치 영역 기준','Touch target guideline'))+' · '+esc(profile.touchTarget)+(project.target==='ios'?' pt':' dp')+'</p></li>');
    if(ref){
      const pattern=lang==='en'?Object.entries(ref.layout).map(([role,rule])=>role+' '+rule.value).join(' · '):ref.pattern;
      rows.push('<li><b>'+link(ref.preview,t('내 디자인 갤러리','My Design Gallery')+' · '+ref.title)+'</b><p>'+esc(pattern)+'</p></li>');
    }
    for(const row of sources){
      rows.push('<li data-design-pattern="'+esc(row.id)+'"><b>'+link(row.url,row.name+' · '+row.topic)+'</b><p>'+esc(row.pattern)+'</p></li>');
    }
    const summary=[kit?.name,ref?.title,frame?.name].filter(Boolean).map(esc).join(' · ');
    let status=t('화면이 생성되면 사용한 요소가 여기에 표시됩니다.','Used elements will appear here after a screen is generated.');
    if(actual){
      const parts=[];
      if(actual.kit){
        parts.push(actual.kit.name+' · '+t('UI 요소 '+actual.components+'개',actual.components+' UI element'+(actual.components===1?'':'s')));
        if(actual.touch)parts.push(t('터치 영역 CSS 기준 '+actual.touch+'px','CSS touch target '+actual.touch+'px'));
      }
      if(actual.ref)parts.push(actual.ref.title+' · '+t('갤러리 스타일과 연결된 요소 '+actual.refElements+'개',actual.refElements+' element'+(actual.refElements===1?'':'s')+' with gallery styles'));
      status=parts.join(' / ')||t('저장된 화면에서 라이브러리 스타일을 찾지 못했습니다.','No library styles were found in the saved screen.');
    }
    const perScreen=bindings.length?'<details data-component-plan><summary>'+t('화면별 자동 컴포넌트','Automatic screen components')+'</summary><ul>'+bindings.map(item=>
      '<li><b>'+esc(item.screen||t('시작 화면','Start screen'))+'</b><p>'+esc(lang==='en'?item.kind.replace(/-/g,' '):item.label)+'</p></li>').join('')+'</ul><a class="kit-source" href="/samples/component-comparison/index.html" target="_blank" rel="noopener">'+t('완성 화면 전후 비교','Compare finished screens')+' ↗</a></details>':'';
    return '<section class="design-evidence" data-design-evidence><h3>'+t('디자인 참고 자료','Design references')+'</h3>'+
      (rows.length?'<details><summary>'+t('선택한 자료','Selected sources')+'<small>'+summary+'</small></summary>'+
      '<p>'+t('기획·제작에 전달하는 저장된 패턴입니다.','Saved patterns used to brief the planning and build agents.')+'</p><ul>'+rows.join('')+'</ul></details>':'')+
      perScreen+'<p class="design-evidence-result" data-design-result><b>'+t('저장된 화면 HTML','Saved screen HTML')+'</b><span>'+esc(status)+'</span></p></section>';
  }
  globalThis.OfficeDesignEvidence=Object.freeze({render});
})();
