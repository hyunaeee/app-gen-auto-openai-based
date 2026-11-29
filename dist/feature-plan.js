(() => {
  'use strict';
  const release='https://github.com/79841/dosik/releases/tag/v0.1.0';
  const downloads='https://github.com/79841/dosik/releases/download/v1.0.0/Dosik_1.0.0_';
  const t=(ko,en)=>globalThis.OfficeLocale?.t(ko,en)??ko;
  const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const names={
    api:['공식 API','Official API'],feed:['공식 피드','Official feed'],'permitted-crawl':['허용 범위 내 수집','Permitted crawl'],
    upload:['파일 가져오기','File import'],manual:['직접 입력','Manual entry'],unresolved:['방법 확인 필요','Method to confirm'],
    sample:['예시 데이터','Sample data'],'connection-needed':['외부 연동 대기','Connection needed'],'user-input':['사용자가 제공','User supplied'],verified:['실행기가 확인한 실제 자료','Verified by the launcher']
  };
  const label=key=>Object.hasOwn(names,key)?t(...names[key]):t('확인 필요','To confirm');
  const records=(spec,key)=>Array.isArray(spec?.[key])?spec[key].filter(x=>x&&typeof x==='object').slice(0,20):[];
  const items=value=>Array.isArray(value)?value.filter(x=>typeof x==='string'):[];
  // The diagram grammar is authored here. User strings are plain single-line labels.
  const plain=value=>String(value??'').normalize('NFC').replace(/[^\p{L}\p{N}\p{M} .,·:/_–—-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,130)||'…';
  function diagram(spec){
    const features=records(spec,'featureDetails'),sources=records(spec,'dataSources'),lines=['flowchart LR'];
    const node=(id,text)=>lines.push('  '+id+'["'+plain(text)+'"]');
    sources.forEach((source,i)=>{
      node('S'+i,source.name+' · '+label(source.status));node('M'+i,label(source.method));node('V'+i,source.validation);
      lines.push('  S'+i+' --> M'+i+' --> V'+i);
    });
    features.forEach((f,i)=>{
      node('F'+i,f.name);node('U'+i,f.screen+' · '+f.outcome);lines.push('  F'+i+' --> U'+i);
      for(const id of items(f.sourceIds)){
        const n=sources.findIndex(s=>s.id===id);if(n>=0)lines.push('  V'+n+' --> F'+i);
      }
    });
    return lines.join('\n')+'\n';
  }
  function render(spec){
    const features=records(spec,'featureDetails'),sources=records(spec,'dataSources');
    if(!features.length)return '';
    const line=(caption,value)=>'<div><dt>'+caption+'</dt><dd>'+h(value)+'</dd></div>';
    const detail=(feature)=>'<details class="plan-scope"><summary>'+h(feature.name)+'</summary><dl>'+
      line(t('화면','Screen'),feature.screen)+line(t('이용자','Actor'),feature.actor)+line(t('전제 조건','Precondition'),feature.precondition)+
      line(t('사용자 행동','Action'),feature.action)+line(t('변경되는 상태','Result'),feature.outcome)+
      '<div><dt>'+t('완료 기준','Acceptance criteria')+'</dt><dd><ul>'+items(feature.acceptance).map(c=>'<li>'+h(c)+'</li>').join('')+'</ul></dd></div>'+
      (items(feature.sourceIds).length?line(t('데이터 출처','Data sources'),sources.filter(s=>items(feature.sourceIds).includes(s.id)).map(s=>s.name).join(' · ')):'')+'</dl></details>';
    const sourceCard=s=>'<details class="plan-scope"><summary>'+h(s.name)+' · '+h(label(s.status))+'</summary><dl>'+
      line(t('수집 방법','Collection'),label(s.method))+(s.url?line(t('출처 주소','Source URL'),s.url):'')+
      line(t('필드','Fields'),items(s.fields).join(' · '))+line(t('이용 조건·확인 과제','Usage terms and permission checks'),s.policy)+
      line(t('갱신 주기','Refresh'),s.refresh)+line(t('중복 처리','Deduplication'),s.dedup)+line(t('검증','Validation'),s.validation)+line(t('실패 시 처리','Fallback'),s.fallback)+'</dl></details>';
    const first=Math.max(0,features.findIndex(f=>items(f.sourceIds).length));
    const selector=features.length>1?'<select data-feature-choice aria-label="'+t('흐름을 볼 기능','Feature to inspect')+'">'+features.map((f,i)=>'<option value="'+i+'"'+(i===first?' selected':'')+'>'+h(f.name)+'</option>').join('')+'</select>':'';
    const samples=globalThis.OfficeSampleData?.valid(spec.sampleData,spec.screens)?spec.sampleData.collections:[];
    // A list the launcher matched against OpenStreetMap holds real places, so it is not called an example.
    const real=new Set(sources.some(s=>s.id==='osm-places'&&s.status==='verified')?features.filter(f=>items(f.sourceIds).includes('osm-places')).map(f=>f.screen):[]);
    const previews=samples.map(group=>'<details class="plan-scope"><summary>'+h(group.screen)+' · '+(real.has(group.screen)?t('실제 장소 '+group.records.length+'곳 · OpenStreetMap',group.records.length+' real places · OpenStreetMap'):t('예시 '+group.records.length+'개',group.records.length+' examples'))+
      '</summary><dl>'+group.records.map(row=>line(row.name,[row.detail,...row.children].join(' · '))).join('')+'</dl></details>').join('');
    return '<section class="plan-summary" data-feature-plan><h3>'+t('기능 정의','Feature definitions')+'</h3>'+features.map(detail).join('')+
      (sources.length?'<h4>'+t('데이터 연결 계획','Data connection plan')+'</h4>'+sources.map(sourceCard).join(''):'')+
      (previews?'<h4>'+t('테스트할 목록','Lists to test')+'</h4>'+previews:'')+
      '<div class="fp-flow"><div class="fp-head"><h4>'+t('기능·데이터 흐름','Feature and data flow')+'</h4>'+selector+'</div><div data-feature-graph aria-live="polite">'+visual(spec,first)+'</div></div>'+
      '<details class="plan-scope"><summary>'+t('Dosik에서 흐름도 열기','Open the flowchart in Dosik')+'</summary><p>'+t('Mermaid 파일을 내려받고 텍스트를 복사해 Dosik의 From Mermaid에 붙여넣으세요.','Download the Mermaid file, copy its text, and paste it into From Mermaid in Dosik.')+'</p>'+
      '<button type="button" class="quiet" data-act="feature-diagram">'+t('흐름도 받기 (.mmd)','Download flowchart (.mmd)')+'</button><p>'+t('Dosik v1.0.0 다운로드','Download Dosik v1.0.0')+'</p><ul class="fp-downloads">'+
      [['Windows x64','x64-setup.exe'],['Mac · Apple Silicon','aarch64.dmg'],['Mac · Intel','x64.dmg']].map(([name,file])=>'<li><a href="'+downloads+file+'">'+name+'</a></li>').join('')+
      '</ul><a href="'+release+'" target="_blank" rel="noopener">'+t('Mermaid 가져오기 · Dosik v0.1.0 릴리스','Mermaid import · Dosik v0.1.0 release')+'</a></details></section>';
  }
  function visual(spec,index){
    const f=records(spec,'featureDetails')[index];if(!f)return '';
    const sources=records(spec,'dataSources').filter(s=>items(f.sourceIds).includes(s.id));
    const row=steps=>'<ol class="fp-nodes">'+steps.map(([title,value])=>'<li><small>'+h(title)+'</small><b>'+h(value)+'</b></li>').join('')+'</ol>';
    if(!sources.length)return row([[t('사용자','Actor'),f.actor],[t('행동','Action'),f.action],[f.screen,f.outcome]]);
    return sources.map(s=>row([[label(s.status),s.name],[t('수집 방법','Collection'),label(s.method)],[t('검증','Validation'),s.validation],[f.screen,f.outcome]])).join('');
  }
  function save(name,text){
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.download=name;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function download(spec){save('feature-data-flow.mmd',diagram(spec));}
  // One document assembled from the approved plan: what is built, for whom, and how each feature is judged done.
  function requirementSections(spec,brief){
    const features=records(spec,'featureDetails'),flow=records(spec,'userFlow'),sources=records(spec,'dataSources');
    const named=features.length?features:items(spec?.features).map(name=>({name}));
    return {
      overview:[[t('서비스','Service'),spec?.name],[t('대상 사용자','Audience'),spec?.audience],[t('설명','Summary'),spec?.description],[t('최초 요청','Original request'),brief]].filter(row=>row[1]),
      features:named.map((f,i)=>({id:'FR-'+String(i+1).padStart(2,'0'),name:f.name,screen:f.screen,action:f.action,outcome:f.outcome,acceptance:items(f.acceptance)})),
      screens:items(spec?.screens),
      flow:flow.filter(step=>step.screen).map(step=>step.screen+(step.action?' — '+step.action:'')),
      data:sources.length?sources.map(s=>s.name+' · '+label(s.status)+' · '+label(s.method)):[t('외부 연동 없이 이 기기에만 저장합니다.','Stored on this device only, with no external connection.')]
    };
  }
  function requirements(spec,brief){
    const doc=requirementSections(spec,brief);
    const list=(rows,tag='ul')=>rows.length?'<'+tag+'>'+rows.map(row=>'<li>'+h(row)+'</li>').join('')+'</'+tag+'>':'';
    return '<article class="req-doc" data-requirements><dl>'+doc.overview.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+h(v)+'</dd></div>').join('')+'</dl>'+
      '<h4>'+t('기능 요구사항','Functional requirements')+'</h4>'+doc.features.map(f=>'<section><h5><span>'+f.id+'</span>'+h(f.name)+(f.screen?'<small>'+h(f.screen)+'</small>':'')+'</h5>'+
        (f.action?'<p>'+h(f.action)+(f.outcome?' → '+h(f.outcome):'')+'</p>':'')+(f.acceptance.length?'<ul class="req-checks">'+f.acceptance.map(c=>'<li>'+h(c)+'</li>').join('')+'</ul>':'')+'</section>').join('')+
      (doc.flow.length?'<h4>'+t('사용자 동선','User flow')+'</h4>'+list(doc.flow,'ol'):doc.screens.length?'<h4>'+t('화면','Screens')+'</h4>'+list(doc.screens):'')+
      '<h4>'+t('데이터','Data')+'</h4>'+list(doc.data)+
      '<button type="button" class="quiet" data-act="requirements-doc">'+t('문서 받기 (.md)','Download (.md)')+'</button></article>';
  }
  function requirementsMarkdown(spec,brief){
    const doc=requirementSections(spec,brief),line=value=>String(value??'').replace(/\s+/g,' ').trim();
    return ['# '+line(spec?.name||t('요구사항 문서','Requirements')),'',...doc.overview.map(([k,v])=>'- **'+k+'**: '+line(v)),'','## '+t('기능 요구사항','Functional requirements'),
      ...doc.features.flatMap(f=>['','### '+f.id+' '+line(f.name)+(f.screen?' ('+line(f.screen)+')':''),...(f.action?[line(f.action)+(f.outcome?' → '+line(f.outcome):'')]:[]),...f.acceptance.map(c=>'- [ ] '+line(c))]),
      ...(doc.flow.length?['','## '+t('사용자 동선','User flow'),...doc.flow.map((row,i)=>(i+1)+'. '+line(row))]:doc.screens.length?['','## '+t('화면','Screens'),...doc.screens.map(row=>'- '+line(row))]:[]),
      '','## '+t('데이터','Data'),...doc.data.map(row=>'- '+line(row)),''].join('\n');
  }
  function downloadRequirements(spec,brief){save('requirements.md',requirementsMarkdown(spec,brief));}
  globalThis.OfficeFeaturePlan=Object.freeze({render,visual,diagram,download,requirements,requirementsMarkdown,downloadRequirements});
})();
