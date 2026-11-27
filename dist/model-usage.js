(() => {
  'use strict';
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  // OpenAI's Standard-speed Codex rates, credits per million tokens, checked 2026-11-20.
  const rates={'gpt-6.2-astra':[200,10,1000],'gpt-6.2-sol':[50,2.5,250]};
  const models={plan:'gpt-6.2-astra',build:'gpt-6.2-sol',review:'gpt-6.2-sol',supervise:'gpt-6.2-sol',specialist:'gpt-6.2-sol'};
  // Planning assumptions per call: input tokens, output tokens, and minutes. These are
  // starting ranges, replaced by completed calls of the same kind when enough exist.
  const ranges={plan:[[3500,12000],[1200,4500],[.7,3]],build:[[5000,24000],[2500,10000],[1,4]],review:[[6500,23000],[700,3500],[.5,3]],supervise:[[3500,20000],[250,1200],[.25,1.5]],specialist:[[1800,9000],[300,1500],[.3,2]]};
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  function creditValue(model,input,cached,output){
    const rate=rates[model];
    if(!rate||![input,cached,output].every(count)||cached>input)return null;
    return ((input-cached)*rate[0]+cached*rate[1]+output*rate[2])/1e6;
  }
  function record(project,kind,usage){
    if(!usage || typeof usage.id!=='string'||!usage.id||!Object.hasOwn(models,kind)||!Object.hasOwn(rates,usage.model))return;
    project.modelUsage??=[];
    if(project.modelUsage.some(row=>row.id===usage.id))return;
    const row={id:usage.id,kind,model:usage.model};
    for(const key of ['elapsedMs','inputTokens','cachedInputTokens','outputTokens','totalTokens'])row[key]=count(usage[key])?usage[key]:null;
    row.credits=creditValue(row.model,row.inputTokens,row.cachedInputTokens,row.outputTokens);
    project.modelUsage.push(row);
  }
  function forecast(brief,mode,projects){
    const larger=brief.length>240||/실시간|동기화|충돌|리포트|협업|동시|분석|real.time|sync|analytics|collaborat|conflict/i.test(brief);
    const scale=larger?1.4:1;
    const history=projects.flatMap(project=>project.modelUsage||[]);
    const low={credits:0,minutes:0},high={credits:0,minutes:0};
    let calibrated=0;
    for(const kind of Object.keys(models)){
      const route=models[kind], [ins,outs,duration]=ranges[kind];
      const observed=history.filter(row=>row.kind===kind&&row.model===route&&Number.isFinite(row.credits)&&row.elapsedMs>0).slice(-24);
      const steps=kind==='specialist'?[0,5]:kind==='supervise'?[5,6]:kind==='build'?[2,3]:kind==='plan'&&mode==='guided'?[1,2]:[1,1];
      let creditRange=ins.map((v,i)=>creditValue(route,v,0,outs[i])*scale);
      let timeRange=duration.map(v=>v*scale);
      if(observed.length>=3){
        const bounds=(key,factor)=>{
          const values=observed.map(row=>row[key]*factor).sort((a,b)=>a-b);
          const last=values.length-1;
          return [values[Math.floor(last*.2)]*.75,values[Math.ceil(last*.8)]*1.35];
        };
        creditRange=bounds('credits',1);timeRange=bounds('elapsedMs',1/60000);calibrated++;
      }
      low.credits+=creditRange[0]*steps[0];high.credits+=creditRange[1]*steps[1];
      low.minutes+=timeRange[0]*steps[0];high.minutes+=timeRange[1]*steps[1];
    }
    return {creditLow:Math.floor(low.credits*10)/10,creditHigh:Math.ceil(high.credits*10)/10,
      minutesLow:Math.max(1,Math.floor(low.minutes)),minutesHigh:Math.max(1,Math.ceil(high.minutes)),calibrated};
  }
  const pricing='<a href="https://learn.chatgpt.com/docs/pricing" target="_blank" rel="noopener">'+
    '<span lang="en">OpenAI</span> ';
  function figures(brief,mode,projects){
    const x=forecast(brief,mode,projects);
    return t(`약 ${x.creditLow}–${x.creditHigh} 크레딧 상당 · ${x.minutesLow}–${x.minutesHigh}분`,`About ${x.creditLow}–${x.creditHigh} credit equivalents · ${x.minutesLow}–${x.minutesHigh} min`);
  }
  function preflight(ready,brief,mode,projects){
    if(window.OfficeConnection?.workspace?.agentWorkflowVersion===0)return '<p class="mo-usage-legacy">'+t('단계별 감독을 사용하려면 새 실행기를 연결하세요.','Connect the updated launcher for supervised production.')+' <a href="/assets/naoner-windows.zip">Windows</a> · <a href="/assets/naoner-macos.zip">Mac</a></p>';
    if(!ready)return '<p class="mo-usage-legacy">'+t('이 실행기에서는 제작 모델과 예상 사용량을 확인할 수 없습니다. 최신 실행기를 연결해 주세요.','To see model assignments and estimated usage, connect the latest launcher.')+'</p>';
    return `<aside class="mo-model-estimate" aria-label="${t('모델과 예상 사용량','Models and estimate')}">
      <details><summary><span data-usage-forecast>${figures(brief,mode,projects)}</span></summary>
      <p>${t('기획','Planning')} <b>GPT-6.2 Astra</b><span aria-hidden="true"> · </span>${t('제작·검수','Build & review')} <b>GPT-6.2 Sol</b></p>
      <p>${t('기획은 높은 추론, 제작·검수는 중간 추론을 사용합니다. 예상치에는 화면 제작 2회와 출시 검수, 감독 5회가 들어갑니다. 높은 쪽에는 단계별 전문가 최대 5회, 수정과 재검토 각 1회도 포함합니다. 전문가를 직접 부르면 사용량이 추가됩니다.','Planning uses high reasoning and production and review use medium. The estimate covers two builds, release review and five supervisor reviews. Its upper end includes up to five specialist calls, one repair and one recheck. Calling a specialist yourself adds usage.')}</p>
      <p>${t('작업 크기와 같은 단계의 완료 기록을 기준으로 예상합니다. 승인 대기와 추가 수정 시간은 별도이며, 실제 차감은 구독 한도와 계정 조건에 따라 달라집니다.','Estimates use the scope and past calls at the same stage. Waiting for approval and extra revisions add time. Charges depend on your plan and included usage.')}</p>
      ${pricing}${t('크레딧 기준','credit rates')}</a> <small>2026-11-20</small></details></aside>`;
  }
  function receipts(project){
    const rows=project.modelUsage||[];
    if(!rows.length)return '';
    const measured=rows.filter(row=>Number.isFinite(row.credits));
    const credits=measured.reduce((sum,row)=>sum+row.credits,0);
    const number=n=>Math.round(n).toLocaleString();
    const phases={plan:t('기획','Plan'),build:t('제작·수정','Build / repair'),review:t('출시 검수','Release review'),supervise:t('독립 감독','Supervisor'),specialist:t('직무 전문가','Specialist')};
    return `<details class="mo-usage-history"><summary>${t('모델 사용 기록','Model usage')} · ${t(rows.length+'회 완료',rows.length+(rows.length===1?' call completed':' calls completed'))}</summary>
      <p>${measured.length?t('토큰을 확인한 '+measured.length+'회 합계 · '+credits.toFixed(2)+' 크레딧 상당',measured.length+(measured.length===1?' metered call · ':' metered calls · ')+credits.toFixed(2)+' credit equivalents'):t('토큰 보고를 기다리는 중','Token counts unavailable')}. ${t('완료 호출의 표준 요율 환산값입니다.','Standard-rate equivalent for completed calls.')}</p>
      <ul>${rows.slice().reverse().map(row=>`<li><b>${phases[row.kind]||''} · ${row.model==='gpt-6.2-astra'?'GPT-6.2 Astra':'GPT-6.2 Sol'}</b><span>${count(row.totalTokens)?number(row.totalTokens)+t(' 토큰',' tokens'):t('토큰 미제공','Tokens unavailable')} · ${count(row.elapsedMs)?number(row.elapsedMs/1000)+t('초',' sec'):t('시간 미제공','Time unavailable')}</span></li>`).join('')}</ul></details>`;
  }
  window.OfficeModelUsage=Object.freeze({record,forecast,figures,preflight,receipts,creditValue});
})();
