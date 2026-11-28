(() => {
  'use strict';
  // Replays the public bookshop in the studio's five stages. The plan and wireframe come from
  // wireframe.js, the apps from app-a.txt and app-f.txt, and the checks from the studio's engine.
  const spec=globalThis.OfficeBookshopWireSample.spec,engine=globalThis.OfficeEngine,board=globalThis.OfficeBoard;
  const stages=[...document.querySelectorAll('[data-stage]')],tabs=[...document.querySelectorAll('[data-go]')];
  const play=document.querySelector('[data-play]'),prev=document.querySelector('[data-prev]'),next=document.querySelector('[data-next]');
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names={a:'동네책방 A',f:'동네책방 F'};
  // Each scenario saves the first new release and reads it back from the shelf.
  const scenarios={
    a:[{label:'신간을 책장에 담기',steps:[
      {action:'click',selector:'#open-new'},{action:'click',selector:'#save-book'},{action:'click',selector:'#tab-shelf'},
      {action:'assertText',selector:'#shelf-list',value:'골목을 걷는 문장들'}]}],
    f:[{label:'서점을 골라 신간을 책장에 담기',steps:[
      {action:'click',selector:'[data-open-store]'},{action:'click',selector:'#new-list [data-save-book]'},{action:'click',selector:'#tab-shelf'},
      {action:'assertText',selector:'#shelf-list',value:'골목을 걷는 문장들'}]}]
  };
  const projects=new Map();
  function project(id){
    if(!projects.has(id))projects.set(id,fetch('app-'+id+'.txt',{credentials:'omit',redirect:'error'}).then(response=>{
      if(!response.ok)throw Error('Sample app unavailable');
      return response.text();
    }).then(html=>({id:'public-bookshop-'+id,target:'ios',stage:2,generatedHtml:html,acceptanceTests:scenarios[id]})));
    return projects.get(id);
  }
  function phone(host,title,sandbox){
    const {shell,screen}=board.deviceShell('ios'),frame=document.createElement('iframe');
    frame.title=title;frame.setAttribute('sandbox',sandbox);frame.referrerPolicy='no-referrer';
    screen.append(frame);host.append(shell);
    return frame;
  }

  function showPlan(stage){
    const flow=spec.userFlow.map(step=>'<li>'+esc(step.screen)+' · '+esc(step.action)+'</li>').join('');
    stage.querySelector('[data-plan]').innerHTML=[
      ['요청',spec.description],['대상',spec.audience],['기능',spec.features.join(', ')],
      ['예시 데이터',spec.sampleData.reason]
    ].map(([term,value])=>'<dt>'+term+'</dt><dd>'+esc(value)+'</dd>').join('')+'<dt>사용자 동선</dt><dd><ol>'+flow+'</ol></dd>';
    const cards=spec.userFlow.map((step,index)=>'<li style="animation-delay:'+(index*.9+.3)+'s"><small>화면 '+(index+1)+'</small><h2>'+esc(step.screen)+
      '</h2><p>'+esc(step.action)+'</p>'+(step.trigger.label?'<span>'+esc(step.trigger.label)+'</span>':'')+'</li>').join('');
    // A script-free outline of the planned screens. Nothing here is an app screen yet.
    phone(stage.querySelector('[data-plan-phone]'),'기획에서 정한 화면 세 개','').srcdoc='<!doctype html><html lang="ko"><head><meta charset="utf-8">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>동네책방 기획</title><style>'+
      'body{margin:0;padding:20px 16px;background:#f6f6f3;color:#1d1f1e;font:15px/1.6 -apple-system,"Segoe UI","Malgun Gothic",sans-serif}'+
      'h1{margin:0 0 4px;font-size:22px;letter-spacing:-.04em}body>p{margin:0 0 18px;color:#5d625f;font-size:13px;word-break:keep-all}'+
      'ol{margin:0;padding:0;list-style:none;display:grid;gap:12px}'+
      'li{padding:14px;border:1.5px dashed #9aa19d;border-radius:10px;background:#fff;opacity:0;animation:appear .5s ease-out forwards}'+
      'small{color:#6a706c;font-size:12px}h2{margin:2px 0 4px;font-size:17px;letter-spacing:-.03em}li p{margin:0;font-size:13px;color:#444946;word-break:keep-all}'+
      'span{display:inline-block;margin-top:9px;padding:3px 9px;border:1px solid #9aa19d;border-radius:99px;font-size:12px;color:#444946}'+
      '@keyframes appear{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}'+
      '@media (prefers-reduced-motion:reduce){li{animation:none;opacity:1}}'+
      '</style></head><body><h1>'+esc(spec.name)+'</h1><p>'+esc(spec.description)+'</p><ol>'+cards+'</ol></body></html>';
  }
  function showWireframe(stage){
    board.mount(stage.querySelector('#process-board'),{id:'public-bookshop-process',target:'ios',wireLayout:0},spec,
      {platform:'ios',kitId:'ionic'},{embedded:true,wireframe:true});
  }
  async function showApp(host){
    const id=host.dataset.app,frame=phone(host,names[id]+' 실행','allow-scripts');
    try{frame.srcdoc=engine.renderArtifact(await project(id));}
    catch{host.insertAdjacentHTML('beforeend','<p role="alert">앱 파일을 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>');}
  }
  async function runChecks(host){
    const id=host.dataset.checks;
    host.innerHTML='<div class="process-checks-head"><p role="status">'+names[id]+'를 검사하는 중입니다.</p>'+
      '<button type="button" class="process-rerun" disabled>다시 검사</button></div><ul aria-label="'+names[id]+' 검사 결과"></ul>';
    const status=host.querySelector('[role=status]'),again=host.querySelector('button');
    again.addEventListener('click',()=>runChecks(host));
    try{
      const item=await project(id);
      const rows=[...engine.checks(item,false),...(await engine.verifyArtifact(item)).checks];
      const kind=row=>row.ok?'pass':row.severity==='block'?'fail':'manual';
      const count=name=>rows.filter(row=>kind(row)===name).length;
      host.querySelector('ul').innerHTML=rows.map(row=>'<li data-result="'+kind(row)+'"><i>'+
        ({pass:'통과',fail:'실패',manual:'사람이 확인'})[kind(row)]+'</i><b>'+esc(row.label)+'</b><span>'+esc(row.detail)+'</span></li>').join('');
      status.textContent='검사 '+rows.length+'개 중 '+count('pass')+'개 통과'+(count('fail')?' · 실패 '+count('fail')+'개':'')+
        (count('manual')?' · 사람이 확인할 항목 '+count('manual')+'개':'');
      host.dataset.done=String(rows.length);
    }catch{status.textContent='검사를 실행하지 못했습니다. 페이지를 새로고침해 주세요.';}
    again.disabled=false;
  }
  async function showRelease(stage){
    const link=stage.querySelector('[data-download]');
    try{
      const {generatedHtml}=await project('f');
      link.href=URL.createObjectURL(new Blob([generatedHtml],{type:'application/octet-stream'}));
      link.download='동네책방-F.html';link.hidden=false;
    }catch{}
  }
  const setup=[showPlan,showWireframe,null,null,showRelease];

  let current=-1,timer=0;
  function stop(){clearTimeout(timer);timer=0;play.setAttribute('aria-pressed','false');play.textContent='처음부터 자동 재생';}
  function show(index,focus){
    index=Math.max(0,Math.min(stages.length-1,index));
    if(index===current)return;
    current=index;
    stages.forEach((stage,i)=>{stage.hidden=i!==index;});
    tabs.forEach((tab,i)=>{
      if(i===index){tab.setAttribute('aria-current','step');tab.dataset.seen='';}else tab.removeAttribute('aria-current');
    });
    prev.disabled=index===0;next.disabled=index===stages.length-1;
    const stage=stages[index];
    if(!stage.dataset.ready){
      stage.dataset.ready='1';
      setup[index]?.(stage);
      for(const host of stage.querySelectorAll('[data-app]'))showApp(host);
      for(const host of stage.querySelectorAll('[data-checks]'))runChecks(host);
    }
    history.replaceState(null,'','#'+(index+1));
    if(focus)stage.querySelector('h2').focus({preventScroll:true});
  }
  function advance(){
    if(current>=stages.length-1){stop();return;}
    show(current+1);
    timer=setTimeout(advance,9000);
  }
  for(const tab of tabs)tab.addEventListener('click',()=>{stop();show(Number(tab.dataset.go),true);});
  prev.addEventListener('click',()=>{stop();show(current-1,true);});
  next.addEventListener('click',()=>{stop();show(current+1,true);});
  play.addEventListener('click',()=>{
    if(timer){stop();return;}
    play.setAttribute('aria-pressed','true');play.textContent='자동 재생 멈춤';
    current=-1;show(0);
    timer=setTimeout(advance,6000);
  });
  const asked=Number(location.hash.slice(1));
  show(Number.isInteger(asked)&&asked>=1&&asked<=stages.length?asked-1:0);
})();
