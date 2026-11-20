(() => {
  'use strict';
  const t=(ko,en)=>globalThis.OfficeLocale?.t(ko,en)??ko;
  const roles=globalThis.OfficeTeam.members;
  const find=id=>roles.find(m=>m.id===id);
  const eligible=(p,stage)=>(p.specialistRuns||[]).filter(r=>r.stage===stage);
  function advice(p,stage){
    const picked=new Map();
    for(const row of p.specialistRuns||[]){
      if(row.status!=='done'||row.stage>stage||!find(row.roleId)||!row.deliverable||!Array.isArray(row.recommendations))continue;
      picked.set(row.roleId,{roleId:row.roleId,stage:row.stage,purpose:row.purpose,deliverable:row.deliverable,recommendations:row.recommendations});
    }
    return [...picked.values()];
  }
  function panel(p,stage,enabled,available,esc){
    const rows=eligible(p,stage).slice().reverse();
    const records=rows.map(row=>{
      const role=find(row.roleId);if(!role)return '';
      const state=row.status==='done'?t('완료','Completed'):row.status==='pending'?t('결과 확인 중','Awaiting result'):t('실패','Failed');
      const again=enabled&&available&&p.stage===stage&&row.status!=='done'?'<button type="button" class="quiet" data-act="retry-specialist" data-request="'+esc(row.id)+'">'+(row.status==='pending'?t('결과 확인','Check result'):t('다시 호출','Retry call'))+'</button>':'';
      return '<li><b>'+esc(role.title)+' · '+state+'</b><p>'+esc(row.purpose)+'</p>'+
        (row.status==='done'?'<p>'+esc(row.deliverable)+'</p><ul>'+(row.recommendations||[]).map(rec=>'<li>'+esc(rec)+'</li>').join('')+'</ul>':row.error?'<p>'+esc(row.error)+'</p>':'')+again+'</li>';
    }).join('');
    const active=available&&p.stage===stage;
    const selector=active&&enabled&&!rows.some(r=>r.status==='pending')?'<div class="specialist-controls"><label>'+t('호출할 직무','Choose role')+
      '<select data-specialist-role>'+roles.map(m=>'<option value="'+m.id+'">'+esc(m.title)+'</option>').join('')+'</select></label>'+
      '<label>'+t('맡길 일','Assignment')+'<input data-specialist-purpose maxlength="600" placeholder="'+t('예: 저장 실패 시 복구 흐름 검토','e.g. Review how a failed save recovers')+'"></label>'+
      '<button type="button" class="quiet" data-act="call-specialist">'+t('전문가 호출','Call specialist')+'</button></div>':'';
    return '<section class="specialist-panel"><h3>'+t('전문가 협업','Specialist work')+'</h3>'+
      (rows.length?'<ul class="specialist-runs">'+records+'</ul>':'<p>'+t('이 단계의 실제 호출 기록이 없습니다.','No calls recorded for this stage.')+'</p>')+
      (active?'<small>'+t(enabled?'추가 호출은 GPT-6.2 Sol을 한 번 사용합니다.':'최신 실행기를 연결하면 직무에 일을 맡길 수 있습니다.',enabled?'Each additional call uses one GPT-6.2 Sol turn.':'Connect an updated launcher to assign a specialist.')+'</small>':'')+selector+'</section>';
  }
  async function run(p,stage,role,purpose,mode,callbacks,retryRow){
    const rows=eligible(p,stage);
    let row=retryRow||rows.find(r=>r.status==='pending');
    const resuming=row?.status==='pending';
    if(!row){
      const prior=rows.find(r=>(mode==='auto'?r.mode==='auto'||r.roleId===role.id:r.roleId===role.id&&r.purpose===purpose));
      if(prior)return prior;
    }
    if(!resuming){
      if((p.specialistRuns||[]).length>=100)throw new Error(t('전문가 요청 기록이 100개에 도달했습니다.','The project has reached 100 specialist requests.'));
      row={id:crypto.randomUUID(),stage,roleId:role.id,purpose,mode,status:'pending',at:Date.now()};
      p.specialistRuns??=[];p.specialistRuns.push(row);
      try{await callbacks.save(p);}catch(error){p.specialistRuns.pop();throw error;}
    }
    callbacks.show(find(row.roleId),row.purpose);
    const input={...callbacks.input(p),roleId:row.roleId,specialistStage:stage,purpose:row.purpose};
    delete input.specialistAdvice;
    let result;
    try{
      result=await callbacks.api('specialist',input,p.id,resuming,row.id);
      if(result?.worker!=='specialist'||result.roleId!==row.roleId||result.purpose!==row.purpose||!result.deliverable||!Array.isArray(result.recommendations)||!result.recommendations.length)
        throw new Error(t('전문가의 산출물을 확인하지 못했습니다.','The specialist returned an incomplete deliverable.'));
    }catch(error){
      row.status=error.transport?'pending':'failed';row.error=error.message;
      await callbacks.save(p);throw error;
    }
    callbacks.record(p,'specialist',result.usage);
    Object.assign(row,{status:'done',deliverable:result.deliverable,recommendations:result.recommendations,usage:result.usage,at:Date.now(),error:''});
    await callbacks.save(p);
    return row;
  }
  globalThis.OfficeSpecialists=Object.freeze({find,eligible,advice,panel,run});
})();
