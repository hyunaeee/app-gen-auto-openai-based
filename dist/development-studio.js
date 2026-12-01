(() => {
  'use strict';
  const labels={
    IMPLEMENTED_AND_VERIFIED:'실행 검증 완료',IMPLEMENTED_UNVERIFIED:'실행 검증 전',PROTOTYPE_ONLY:'프로토타입',
    INTEGRATION_REQUIRED:'외부 연동 대기',MANUAL_VERIFICATION_REQUIRED:'별도 검증 필요',FAILED:'검사 실패',
    passed:'통과',failed:'실패',unavailable:'실행 환경 확인 필요',cancelled:'중단'
  };
  const json=value=>JSON.stringify(value,null,2);
  function content(p,step,{h,btn,busy}) {
    const d=p.development, name=globalThis.OfficeProjectTypes.names[p.projectType];
    const header='<h3>'+h(name)+'</h3><p>'+h(p.brief)+'</p>';
    const cancel=busy&&p.developmentOperation?btn('development-cancel','실행 중단','quiet'):'';
    if(!d)return '<div data-development-project>'+header+cancel+'</div>';
    const box=(title,body)=>'<details class="disclosure"><summary>'+h(title)+'</summary>'+body+'</details>';
    const reqs=(d.releaseVerdict?.features||d.verdict?.features||d.requirements||[]).map(row=>'<li>'+h(row.name)+' · <strong>'+h(labels[row.status]||row.status)+'</strong></li>').join('');
    const arch=d.architecture||{};
    const items=values=>'<ul>'+values.map(v=>'<li>'+h(v)+'</li>').join('')+'</ul>';
    const requirementRows=(d.requirements||[]).map(row=>'<details><summary>'+h(row.name)+'</summary>'+
      items(row.acceptance||[])+(row.files?.length?'<p>'+row.files.map(path=>'<code>'+h(path)+'</code>').join(' · ')+'</p>':'')+'</details>').join('');
    const architecture=box('기술 명세와 인수 조건','<p>'+h(Object.values(arch.stack||{}).filter(Boolean).join(' · '))+'</p>'+
      items(arch.api||[])+'<p>'+h(arch.authorization)+'</p>'+requirementRows+
      (arch.openQuestions?.length?box('확인할 요구사항',items(arch.openQuestions)):'')+
      box('전체 기술 명세','<pre>'+h(json(arch))+'</pre>'));
    const source=d.files||{},paths=Object.keys(source);
    const sources=paths.length?box('소스 파일 '+paths.length+'개','<label>파일 찾기 <input type="search" data-source-search></label><div data-source-list>'+paths.map(path=>
      '<details data-source-file="'+h(path)+'"><summary>'+h(path)+'</summary></details>').join('')+'</div>'):'';
    const events=box('개발 기록','<ol>'+(d.events||[]).map(r=>'<li>'+h(r.id)+' · '+h(labels[r.status]||r.status)+' · v'+h(r.version)+'<br>'+h(r.detail)+'</li>').join('')+'</ol>');
    const changes=box('파일 변경 내역',(d.history||[]).map(row=>'<details><summary>v'+h(row.version)+' · '+h(row.metadata?.reason)+'</summary>'+row.diff.map(diff=>'<b>'+h(diff.path)+'</b><pre>'+h(diff.preview)+'</pre>').join('')+'</details>').join(''));
    const run=step===4?d.delivery||d.check:d.check;
    const results=run?box('실행 결과 · '+(labels[run.status]||run.status),'<p>'+h(run.image)+' · SHA-256 <code>'+h(run.archiveSha256)+'</code></p>'+
      (run.results||[]).map(row=>'<details><summary>'+h(row.evidenceId||row.stage)+' · '+h(row.passed?'통과':'실패')+'</summary><p>종료 코드 '+h(row.exitCode??'—')+'</p><pre>'+h(row.log)+'</pre></details>').join('')):'';
    const disable=busy?'disabled':'';
    const download=paths.length?btn('development-download',d.next===5?'검증한 ZIP 받기':'작업 중인 소스 ZIP 받기','quiet',disable):'';
    const release=d.lastRelease?.version;
    const restore=release&&d.next!==5?btn('development-rollback','검증한 출시 버전 v'+h(release)+'의 소스와 요구사항 복구','quiet',disable+' data-version="'+h(release)+'"'):
      d.lastPassingVersion&&d.lastPassingVersion!==d.version?btn('development-rollback','검사를 통과한 v'+h(d.lastPassingVersion)+' 복구','quiet',disable+' data-version="'+h(d.lastPassingVersion)+'"'):'';
    const edit=paths.length?box('파일 수정 요청','<label>바꿀 파일과 동작 <textarea id="development-instruction" maxlength="2000" rows="2"></textarea></label>'+
      btn('development-edit','수정 요청','quiet',disable)+restore):'';
    const accent=source['frontend/style.css']?.match(/--accent\s*:\s*(#[a-f\d]{6})/i)?.[1];
    const design=step===3?(accent?'<label>화면 강조색 <input id="development-accent" type="color" value="'+h(p.developmentAccent||accent)+'" '+(busy||p.stage!==3?'disabled':'')+'></label>':'<p>사용자가 호출할 HTTP API와 입출력 형식을 기술 명세에서 확인하세요.</p>'):'';
    const preview=[1,3].includes(step)&&source['frontend/index.html']?'<div data-source-preview></div>':'';
    const issueGuide=source['backend/github_source.py']?'<p>Issue를 가져오려면 소스 ZIP을 풀고 <code>python -m backend.server</code>를 실행하세요. 내 PC에서 <code>http://127.0.0.1:8000</code>을 열면 코드를 확인하고 본인 OpenAI API 키로 수정안을 요청할 수 있습니다.</p>':'';
    return '<section data-development-project>'+header+issueGuide+'<ul>'+reqs+'</ul>'+design+preview+architecture+sources+results+changes+events+edit+
      '<div class="actions">'+download+cancel+'</div></section>';
  }
  function mount(root,p) {
    const files=p.development?.files||{};
    const search=root.querySelector('[data-source-search]');
    search?.addEventListener('input',()=>{for(const row of root.querySelectorAll('[data-source-file]'))row.hidden=!row.dataset.sourceFile.toLowerCase().includes(search.value.toLowerCase());});
    for(const row of root.querySelectorAll('[data-source-file]'))row.addEventListener('toggle',()=>{
      if(!row.open||row.querySelector('pre'))return;
      const pre=document.createElement('pre');
      const value=files[row.dataset.sourceFile];
      pre.textContent=value.length<=24000?value:value.slice(0,24000)+'\n… 전체 내용은 ZIP에 있습니다.';
      row.append(pre);
    });
    const host=root.querySelector('[data-source-preview]');
    if(!host)return;
    // Parse in an inert template. Rebuild a text/form-only wireframe without
    // scripts, links or resource URLs from a generated file.
    const template=document.createElement('template');
    template.innerHTML=files['frontend/index.html'];
    const safe=document.createElement('div');
    const permitted=new Set('MAIN HEADER SECTION ARTICLE DIV FORM FIELDSET LEGEND LABEL DETAILS SUMMARY P SPAN H1 H2 H3 H4 BUTTON INPUT OUTPUT TEXTAREA UL LI'.split(' '));
    function copy(parent,node) {
      if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
      if(!permitted.has(node.tagName)||node.hasAttribute('hidden'))return;
      const el=document.createElement(node.tagName.toLowerCase());
      if(node.tagName==='INPUT' && ['file','text','url','password'].includes(node.getAttribute('type')))el.type=node.type;
      for(const child of node.childNodes)copy(el,child);
      parent.append(el);
    }
    for(const node of template.content.childNodes)copy(safe,node);
    const frame=document.createElement('iframe');
    frame.title='생성한 화면 배치';frame.setAttribute('sandbox','');frame.setAttribute('inert','');
    frame.style.cssText='width:100%;height:18rem;border:0';
    const color=files['frontend/style.css']?.match(/--accent\s*:\s*(#[a-f\d]{6})/i)?.[1]||'#325a78';
    frame.srcdoc='<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'"><style>body{font:16px system-ui;padding:1rem}label,output{display:block;margin:.8rem 0}button{background:'+color+';color:white;padding:.5rem;border:0}</style>'+safe.innerHTML;
    host.append(frame);
  }
  async function download(result) {
    const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==result.sha256)throw Error('받은 ZIP과 실행기가 기록한 SHA-256이 다릅니다.');
    const link=document.createElement('a'), url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
    link.href=url;link.download='mo-'+(result.verified?'verified':'draft')+'-v'+result.version+'.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  globalThis.OfficeDevelopment=Object.freeze({content,mount,download});
})();
