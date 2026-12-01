(() => {
  'use strict';
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  const channels=[
    {id:'vercel',name:'Vercel',api:'deploy'},
    {id:'google-play',name:'Google Play',api:'play-deploy'}
  ];
  const states=new Map();
  const artifacts=new WeakMap();
  const connection=()=>window.OfficeConnection;
  const enabled=()=>connection()?.workspace?.deployVersion===1;
  const eligible=p=>p?.stage===5&&p.planned&&p.generatedHtml?.trim()&&Number.isSafeInteger(p.revision)&&p.revision>0&&
    (p.releaseReview??p.research)?.verified===true&&!(p.releaseReview??p.research)?.blockers?.length;
  const sameWorkspace=s=>enabled()&&connection().workspace.subject===s.subject;
  function state(p,channel){
    const subject=connection().workspace.subject,key=JSON.stringify([subject,p.id,channel.id]);
    if(!states.has(key))states.set(key,{subject,channel,p});
    const s=states.get(key);
    if(p.revision>=s.p.revision)s.p=p;
    return s;
  }
  function node(tag,text,cls){
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  }
  function safeUrl(value){
    try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
  }
  function external(label,url){
    const a=node('a',label,'deploy-address');
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function button(label,id,handler){
    const el=node('button',label,'quiet');el.type='button';el.dataset.deployAction=id;
    el.addEventListener('click',handler);return el;
  }
  async function invoke(s,action,data={}){
    if(!sameWorkspace(s))throw Error(t('작업실 계정이 바뀌었습니다.','The workspace account changed.'));
    const publishPlay=s.channel.id==='google-play'&&['publish','auto'].includes(action);
    const result=await connection().api(s.channel.api,{action,projectId:s.p.id,...data,...(publishPlay?{appName:s.p.name||s.p.generatedSpec?.name}:{})});
    if(!sameWorkspace(s))throw Error(t('작업실 계정이 바뀌었습니다.','The workspace account changed.'));
    if(result?.provider!==s.channel.id||typeof result.connected!=='boolean')throw Error(t('실행기에서 배포 상태를 읽지 못했습니다.','The launcher returned an unreadable deployment status.'));
    s.remote=result;
    return result;
  }
  async function artifact(p){
    if(!eligible(p))throw Error(t('최종 검수를 마친 버전을 열어 주세요.','Open a version that has passed final review.'));
    const cached=artifacts.get(p);
    if(cached?.revision===p.revision&&cached.source===p.generatedHtml)return cached.promise;
    const revision=p.revision;
    const promise=(async()=>{
      await window.OfficeProjectFonts?.load(p.fontId);
      const files=window.OfficeEngine.packageFiles(p,{inlineNotices:true});
      const html=files[p.target==='web'?'public/index.html':'www/index.html'];
      if(!html||p.revision!==revision)throw Error(t('프로젝트가 바뀌었습니다. 최신 버전을 다시 확인하세요.','The project changed. Reopen the latest version.'));
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(html));
      const sourceHash=Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
      return {html,sourceHash,revision};
    })();
    artifacts.set(p,{revision,source:p.generatedHtml,promise});
    try{return await promise;}catch(error){if(artifacts.get(p)?.promise===promise)artifacts.delete(p);throw error;}
  }
  async function reconcile(s){
    const r=s.remote;
    const autoEnabled=r.autoEnabled??Boolean(r.deployment||r.lastPublished);
    if(!r.connected||!autoEnabled)return;
    if(!eligible(s.p))return;
    const built=await artifact(s.p);
    const latest=r.deployment??r.lastPublished;
    if(built.revision!==s.p.revision||latest?.sourceHash===built.sourceHash||latest?.revision>built.revision)return;
    await invoke(s,'auto',built);
  }
  function schedule(s){
    if(s.timer||s.work||s.error||s.remote?.deployment?.status!=='pending')return;
    s.timer=setTimeout(()=>{
      s.timer=null;
      if(s.element?.isConnected&&sameWorkspace(s)&&!s.work)void refresh(s);
    },10000);
  }
  function perform(s,message,fn,retry='refresh',secret){
    if(s.work)return s.work;
    clearTimeout(s.timer);s.timer=null;s.error='';s.retry=retry;s.busy=message;
    s.work=Promise.resolve().then(fn).catch(error=>{
      const detail=String(error?.message||t('실행기에 연결할 수 없습니다.','Could not reach the launcher.'));
      s.error=secret?detail.replaceAll(secret,'••••'):detail;
    }).finally(()=>{s.work=null;s.busy='';paint(s);schedule(s);});
    paint(s);return s.work;
  }
  function refresh(s){
    return perform(s,t('배포 상태를 확인하고 있습니다.','Checking deployment status.'),async()=>{
      s.reviewedRevision=s.p.revision;
      await invoke(s,'status');
      await reconcile(s);
    });
  }
  function field(form,name,label,options={}){
    const wrap=node('label',label),input=node('input');
    input.name=name;input.required=!options.optional;input.type=options.secret?'password':'text';
    input.autocomplete='off';input.spellcheck=false;
    if(options.value)input.value=options.value;
    if(options.placeholder)input.placeholder=options.placeholder;
    wrap.append(input);form.append(wrap);return input;
  }
  function formFor(s){
    const play=s.channel.id==='google-play',form=node('form');
    if(play){
      const guide=node('a',t('Google Play 배포 템플릿과 설정 안내 받기','Download the Google Play template and setup guide'),'deploy-address');
      guide.href='/assets/naoner-google-play.zip';guide.download='naoner-google-play.zip';form.append(guide);
      form.append(node('p',t('템플릿 안내에 따라 전용 GitHub 저장소에 서명 설정을 추가하고 기본 브랜치에 배포 워크플로를 넣으세요.','Follow the template guide to configure signing in a dedicated GitHub repository and add the deployment workflow to its default branch.')));
      field(form,'repository',t('GitHub 저장소','GitHub repository'),{placeholder:'owner/repository'});
      field(form,'branch',t('GitHub 기본 브랜치','GitHub default branch'),{value:'main'});
      field(form,'packageName',t('Google Play 패키지 이름','Google Play package name'),{value:window.OfficeEngine.androidPackageId?.(s.p)});
      const label=node('label',t('제출 트랙','Release track')),select=node('select');select.name='track';
      for(const [value,text] of [['internal',t('내부 테스트','Internal testing')],['production',t('프로덕션','Production')]]){
        const option=node('option',text);option.value=value;select.append(option);
      }
      label.append(select);form.append(label);
      field(form,'token',t('이 저장소의 GitHub 토큰 (Contents 읽기·쓰기, Actions 읽기)','GitHub token for this repository (Contents read/write, Actions read)'),{secret:true});
      form.append(node('p',t('연결하면 선택한 트랙으로 첫 버전을 제출합니다. 다음 버전도 출시 검수 후 같은 트랙으로 제출합니다. 심사와 공개 상태는 Play Console에서 확인하세요.',
        'Connecting submits the first version to the selected track. Future reviewed versions use the same track. Check review and publication status in Play Console.')));
    }else{
      field(form,'vercelProjectId',t('전용 Vercel 프로젝트 ID','Dedicated Vercel project ID'),{placeholder:'prj_…'});
      field(form,'teamId',t('팀 ID (선택)','Team ID (optional)'),{optional:true,placeholder:'team_…'});
      field(form,'token',t('Vercel 액세스 토큰','Vercel access token'),{secret:true});
      form.append(node('p',t('연결하면 이 버전으로 Vercel 프로젝트의 운영 사이트를 갱신합니다. 이후 출시 검수를 통과한 버전도 같은 주소에 배포합니다.',
        'Connecting updates the production site of this Vercel project. Future versions that pass release review deploy to the same site.')));
    }
    const controls=node('div','','deploy-controls');
    const submit=node('button',play?t('연결하고 첫 버전 제출','Connect and submit first version'):t('연결하고 첫 버전 배포','Connect and deploy first version'),'primary');
    submit.type='submit';submit.dataset.deployAction='connect';
    controls.append(submit,button(t('취소','Cancel'),'cancel',()=>{s.editing=false;paint(s);}));
    form.append(controls);
    form.onsubmit=event=>{
      event.preventDefault();
      if(s.work)return;
      const body=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,value.trim()]));
      if(!body.teamId)delete body.teamId;
      form.elements.token.value='';s.editing=false;
      void perform(s,t('계정을 연결하고 있습니다.','Connecting the account.'),async()=>{
        const built=await artifact(s.p);
        const linked=await invoke(s,'connect',body);
        if(linked.connected&&s.p.revision===built.revision){
          s.retry='publish';
          await invoke(s,'publish',built);
        }
      },'refresh',body.token);
    };
    return form;
  }
  function paint(s){
    const el=s.element;
    if(!el)return;
    const r=s.remote,play=s.channel.id==='google-play';
    el.replaceChildren(node('h4',s.channel.name));
    const status=node('p');status.setAttribute('role','status');el.append(status);
    if(s.busy){status.textContent=s.busy;return;}
    if(s.error){status.textContent=s.error;status.dataset.result='error';}
    const controls=node('div','','deploy-controls');
    if(!r){
      controls.append(button(t('연결 상태 다시 확인','Check connection again'),'refresh',()=>refresh(s)));
    }else if(!r.connected){
      if(s.editing){el.append(formFor(s));return;}
      controls.append(button(t(s.channel.name+' 연결', 'Connect '+s.channel.name),'configure',()=>{s.editing=true;paint(s);s.element.querySelector('input')?.focus();}));
    }else{
      const dest=play?[r.repository,r.branch,r.packageName,r.track].filter(Boolean).join(' · '):r.projectName||r.vercelProjectId;
      if(dest)el.append(node('p',dest));
      const d=r.deployment,last=r.lastPublished;
      if(!s.error){
        if(d?.status==='failed'){status.textContent=d.error||t('이번 버전을 배포하지 못했습니다.','This version could not be deployed.');status.dataset.result='error';}
        else if(d?.status==='pending')status.textContent=play?t('Google Play 제출 중','Submitting to Google Play'):t('Vercel 배포 중','Deploying to Vercel');
        else if(d?.status==='ready'||last)status.textContent=play?t('Google Play 제출 완료 · 심사와 공개 상태는 Play Console에서 확인하세요.','Submitted to Google Play. Check review and publication in Play Console.'):t('Vercel 운영 사이트 배포 완료','Deployed to the production site on Vercel');
        else status.textContent=t('연결했습니다. 첫 버전을 배포하면 자동 배포가 시작됩니다.','Connected. Publish the first version to start automatic deployment.');
      }
      const url=safeUrl(last?.url||(d?.status==='ready'?d.url:null));
      if(url)el.append(external(play?t('제출 결과 열기','Open submission result'):t('배포한 사이트 열기','Open deployed site'),url));
      const runUrl=play&&safeUrl(d?.runUrl);
      if(runUrl&&runUrl!==url)el.append(external(t('GitHub 빌드 기록 열기','Open GitHub build log'),runUrl));
      if(d?.status==='pending'||s.error&&s.retry==='refresh')controls.append(button(t('진행 상황 확인','Check progress'),'refresh',()=>refresh(s)));
      const canPublish=s.error?s.retry==='publish':!d&&!last||d?.status==='failed';
      if(canPublish){
        const label=d?.status==='failed'||s.error?t('다시 시도','Retry'):play?t('첫 버전 제출','Submit first version'):t('첫 버전 배포','Deploy first version');
        controls.append(button(label,'publish',()=>perform(s,t('검수를 마친 버전을 보내고 있습니다.','Sending the reviewed version.'),async()=>{
          await invoke(s,'publish',await artifact(s.p));
        },'publish')));
      }
      controls.append(button(t('자동 배포 중지','Stop automatic deployment'),'disconnect',()=>perform(s,t('연결을 해제하고 있습니다.','Disconnecting.'),()=>invoke(s,'disconnect'),'disconnect')));
    }
    el.append(controls);
  }
  function mount(host,p){
    if(!host)return;
    if(!enabled()||!eligible(p)){host.replaceChildren();return;}
    host.classList.add('project-deploy');
    host.replaceChildren(node('h3',t('자동 배포','Automatic deployment')));
    for(const channel of channels){
      const s=state(p,channel);
      if(!s.element){s.element=node('section');s.element.dataset.deployProvider=channel.id;}
      host.append(s.element);
      if(!s.work&&!s.editing&&s.reviewedRevision!==s.p.revision)void refresh(s);
      else if(!s.editing)paint(s);
      schedule(s);
    }
  }
  async function onRelease(p){
    if(!enabled()||!eligible(p))return;
    await Promise.all(channels.map(async channel=>{
      const s=state(p,channel);
      while(s.work)await s.work;
      if(!sameWorkspace(s))return;
      await refresh(s);
    }));
  }
  window.OfficeProjectDeploy=Object.freeze({mount,onRelease});
})();
