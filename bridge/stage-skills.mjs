import {readFile} from 'node:fs/promises';
import '../dist/stage-skills.js';

// Fixed, reviewed passages from bundled source documents. No remote instructions
// or scripts are downloaded by a project. The existing JSON and tool limits apply.
const sections={
  'brainstorming':['Look Before You Ask'],
  'writing-plans':['Scope Check','Task Right-Sizing'],
  'frontend-design':['Design principles'],
  'webapp-testing':['Common Pitfall','Best Practices'],
  'security-best-practices':['1.1 Generation mode (default)','3.3 Cross-window communication baseline (SHOULD)'],
  'systematic-debugging':['The Iron Law','Phase 3: Hypothesis and Testing'],
  'verification-before-completion':['Overview','The Iron Law'],
  'im-not-ai':['D. AI 특유의 관용구','E. 리듬·문장 길이','I. 형식명사']
};
const cache=new Map();
async function passages(id){
  if(id==='web-design-guidelines')return 'Inspect accessible names, keyboard focus, real touch areas, typography, state feedback, and reflow. Report the screen and the specific control that needs attention.';
  if(!cache.has(id))cache.set(id,readFile(new URL('./skills/'+id+'/upstream.md',import.meta.url),'utf8').then(text=>{
    const parts=text.replace(/\r/g,'').split(/^#{1,6} /m).slice(1);
    return sections[id].map(title=>{
      const part=parts.find(s=>s.startsWith(title));
      if(!part)throw new Error('Missing bundled skill section: '+id);
      const lines=part.split('\n').slice(1).filter(s=>s.trim()&&!s.startsWith('```'));
      // Take complete rules so no instruction or Korean sentence is cut mid-way.
      const kept=[];let count=0;
      for(const line of lines){if(kept.length&&count+line.length>740)break;kept.push(line);count+=line.length;}
      return kept.join('\n');
    }).join('\n');
  }));
  return cache.get(id);
}
export async function skillBrief(kind,input,repair){
  const skills=globalThis.OfficeStageSkills.select(kind,input,repair);
  const refs=await Promise.all(skills.map(async s=>'['+s.id+'] '+await passages(s.id)));
  return {ids:skills.map(s=>s.id),text:'\n아래는 이 단계에 배정한 스킬의 선별 지침입니다. 현재 단계의 JSON 형식, 선택한 팔레트·글꼴·구조, 실행 환경과 승인 절차가 우선합니다. 자동 모드는 입력과 맥락으로 결정하고 질문 때문에 멈추지 마세요. 실제 브라우저 관찰은 제공된 검사 결과에서만 인용하세요.\n'+refs.join('\n')+
    '\n사용자에게 보이는 한국어를 마지막에 한 번 소리 내 읽듯 고치세요. 기획 질문·답변 선택지, 화면 이름과 앱 UI, 빈 상태·오류, 담당자 의견, 보안·출시 보고까지 포함합니다. 버튼은 누르면 일어날 일을, 오류는 일어난 일과 다음 행동을 적으세요. 사용자가 쓴 원문, 코드·선택자·질문 ID, 고유명사, 기술 용어, 수치·날짜·직접 인용·URL, 검증 여부와 주장 강도를 유지하세요. 같은 버튼을 가리키는 테스트 기대 문구도 최종 UI와 맞추세요. 자동 생성한 사실과 미확인 상태를 숨기지 마세요.'};
}
