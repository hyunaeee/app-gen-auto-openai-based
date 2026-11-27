(() => {
  'use strict';
  const superpowers='https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/';
  const anthropic='https://github.com/anthropics/skills/blob/e4bb5d960d87126ff3b3a8af1a104b7db67560ba/skills/';
  const records=[
    ['im-not-ai','im-not-ai · 한국어 윤문','https://github.com/epoko77-ai/im-not-ai/blob/e9793d75a584169108906ee5f7332b27898efef4/skills/humanize-korean/references/quick-rules.md'],
    ['brainstorming','Superpowers · Brainstorming',superpowers+'brainstorming/SKILL.md'],
    ['writing-plans','Superpowers · Writing Plans',superpowers+'writing-plans/SKILL.md'],
    ['frontend-design','Anthropic · Frontend Design',anthropic+'frontend-design/SKILL.md'],
    ['web-design-guidelines','Vercel · Web Design Guidelines','https://github.com/vercel-labs/agent-skills/blob/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/web-design-guidelines/SKILL.md'],
    ['webapp-testing','Anthropic · Web App Testing',anthropic+'webapp-testing/SKILL.md'],
    ['security-best-practices','OpenAI · Security Best Practices','https://github.com/openai/skills/blob/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/security-best-practices/SKILL.md'],
    ['systematic-debugging','Superpowers · Systematic Debugging',superpowers+'systematic-debugging/SKILL.md'],
    ['verification-before-completion','Superpowers · Verification Before Completion',superpowers+'verification-before-completion/SKILL.md']
  ];
  const catalog=new Map(records.map(([id,name,url])=>[id,Object.freeze({id,name,url})]));
  const stageIds=[
    ['brainstorming','writing-plans'],
    ['frontend-design','web-design-guidelines','webapp-testing'],
    ['webapp-testing','security-best-practices','verification-before-completion'],
    ['frontend-design','web-design-guidelines','security-best-practices'],
    ['security-best-practices','webapp-testing','verification-before-completion']
  ];
  function forStage(stage){return [...(stageIds[stage]||[]),'im-not-ai'].map(id=>catalog.get(id));}
  function select(kind,input={},repair=false){
    const stage=kind==='specialist'?input.specialistStage:kind==='supervise'?input.handoffStage:
      kind==='plan'?0:kind==='review'?4:input.phase==='prototype'?1:3;
    const skills=new Set(forStage(stage));
    if(kind==='build')skills.add(catalog.get('security-best-practices'));
    if(kind==='supervise')skills.add(catalog.get('verification-before-completion'));
    if(input.roleId==='sol')skills.add(catalog.get('security-best-practices'));
    if(repair)skills.add(catalog.get('systematic-debugging'));
    return [...skills];
  }
  globalThis.OfficeStageSkills=Object.freeze({get:id=>catalog.get(id),forStage,select});
})();
