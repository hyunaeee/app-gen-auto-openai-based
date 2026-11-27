import test from 'node:test';
import assert from 'node:assert/strict';
import {skillBrief} from '../bridge/stage-skills.mjs';
import {job} from '../bridge/jobs.mjs';

test('each model stage receives bundled skills, Korean copy guidance, and a bounded prompt',async()=>{
  for(const [kind,input] of [['plan',{}],['build',{phase:'prototype'}],['build',{phase:'final'}],['review',{}],['supervise',{handoffStage:2}],['specialist',{roleId:'sol',specialistStage:2}]]){
    const {ids,text}=await skillBrief(kind,input,false);
    assert.ok(ids.includes('im-not-ai'));
    assert.match(text,/버튼|선택지/);
    assert.match(text,/수치·날짜/);
    assert.ok(text.length<6500);
    for(const id of ids){
      assert.ok(text.includes('['+id+']'));
      assert.match(globalThis.OfficeStageSkills.get(id).url,/^https:\/\/github\.com\//);
    }
  }
  assert.ok((await skillBrief('build',{phase:'final'},true)).ids.includes('systematic-debugging'));
  assert.ok(!(await skillBrief('plan',{},false)).ids.includes('systematic-debugging'));
});

test('a completed model call reports only skills actually supplied to the role',async()=>{
  let sent;
  const result=await job('specialist',{brief:'예약 앱',specialistStage:2,roleId:'sol',purpose:'저장 방식 확인'},{runModel:async request=>{
    sent=request.instructions;
    return {value:{deliverable:'예약 정보의 저장 위치를 정했어요.',recommendations:['예약자의 비밀키는 서버에 보관하세요.']}};
  }});
  for(const id of result.appliedSkills)assert.ok(sent.includes('['+id+']'));
  assert.ok(result.appliedSkills.includes('security-best-practices'));
  assert.ok(!result.appliedSkills.includes('frontend-design'));
});
