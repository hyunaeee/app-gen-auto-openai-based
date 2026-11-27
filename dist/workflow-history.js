(() => {
  'use strict';
  const text=(value,limit=400)=>typeof value==='string'?value.slice(0,limit):'';
  const names=(values,limit=20)=>Array.isArray(values)?values.slice(0,limit).map(value=>text(value,120)).filter(Boolean):[];
  const artifacts=['plan','wireframe','checks','design','release'];
  const stageNumber=value=>Number.isInteger(value)&&value>=0&&value<5;
  function start(project,{stage,key,kind,title,detail,id}){
    if(!stageNumber(stage))return;
    const rows=project.workflowHistory||=[];
    // Reopening a pending action keeps its operation ID and original start time.
    const open=rows.findLast(row=>row.key===key&&row.stage===stage&&(row.state==='working'||row.resumePending===true));
    if(open){open.state='working';open.detail=text(detail);delete open.endedAt;delete open.resumePending;return open;}
    const row={id:id||crypto.randomUUID(),stage,key,kind,state:'working',title:text(title,160),detail:text(detail),at:Date.now()};
    rows.push(row);
    return row;
  }
  function finish(row,state,detail,artifact,appliedSkills){
    if(!row)return;
    row.state=state;row.endedAt=Date.now();
    if(detail)row.detail=text(detail);
    if(artifact)row.artifact=artifact;
    const skills=Array.isArray(appliedSkills)?[...new Set(appliedSkills.filter(id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)))].slice(0,12):[];
    if(skills.length)row.appliedSkills=skills;
  }
  function artifact(project,stage,design,components){
    if(!stageNumber(stage))return;
    const spec=project.generatedSpec||{};
    const result={type:artifacts[stage],name:text(spec.name||project.name,120),summary:''};
    if(stage===0&&project.planned){
      result.summary=text(spec.description);result.screens=names(spec.screens);
    }else if(stage===1&&project.prototypeHtml){
      result.screens=names(spec.screens);result.summary=result.screens.join(' · ');
    }else if(stage===2&&Array.isArray(project.poChecks)){
      const checks=project.poChecks;
      result.summary=checks.filter(row=>row.ok).length+' / '+checks.length;
    }else if(stage===3&&project.generatedHtml){
      result.summary=text(design?.name);result.screens=names(spec.screens);result.colors=names(design?.colors,3);
      // Browser evidence describes what was rendered during real user scenarios.
      const observation=project.browserReview?.checks?.find(row=>row.label==='화면 컴포넌트 실행'&&row.ok);
      if(observation&&components){
        result.components=components.catalog().map(item=>item.label).filter(label=>observation.detail?.includes(label));
      }
    }else if(stage===4&&project.research?.verified){
      result.summary=text(project.research.summary);
    }else return;
    return result;
  }
  function events(project){
    const saved=Array.isArray(project?.workflowHistory)?project.workflowHistory:[];
    const first=saved[0]?.at??Infinity;
    const older=(project?.log||[]).filter(row=>stageNumber(row.stage)&&Number.isFinite(row.at)&&row.at<=first)
      .map((row,i)=>({id:'log-'+i,stage:row.stage,kind:'stage',state:/확인 필요|보완 요청/.test(row.title)?'failed':'done',title:text(row.title,160),detail:text(row.detail),at:row.at}));
    const specialists=(project?.specialistRuns||[]).filter(row=>stageNumber(row.stage)&&Number.isFinite(row.at))
      .map(row=>({id:row.id,stage:row.stage,kind:'agent',state:row.status==='done'?'done':row.status==='pending'?'working':'failed',
        title:globalThis.OfficeSpecialists?.find(row.roleId)?.title||text(row.roleId,120),detail:text(row.deliverable||row.error||row.purpose),at:row.at}));
    return [...older,...saved,...specialists].sort((a,b)=>a.at-b.at);
  }
  globalThis.OfficeWorkflowHistory=Object.freeze({start,finish,artifact,events});
})();
