(() => {
  'use strict';
  const t=(ko,en)=>window.OfficeLocale?.t(ko,en)??ko;
  const ownership=[
    ['기획 에이전트','Planning agent','요구사항, 기능 명세, 사용자 동선','Requirements, features and user flow'],
    ['UX·프로토타입 에이전트','UX and prototype agent','화면 구조와 실행 가능한 기능 초안','Screen structure and runnable prototype'],
    ['기능·보안 검사기','Functional and security checks','실행 시나리오, 소스 점검, 필요 시 수정 에이전트 호출','Browser scenarios, source inspection and repairs when needed'],
    ['디자인 구현 에이전트','Design implementation agent','선택한 후보의 화면 배치와 최종 코드','Selected composition and final code'],
    ['출시 검토 에이전트','Release review agent','최종 동작과 공식 출시 자료','Final behavior and official release sources']
  ];
  const workers={plan:['기획','Planning'],prototype:['UX·프로토타입','UX / prototype'],implementation:['디자인 구현','Design implementation'],repair:['오류 수정','Repair'],release:['출시 검토','Release review'],supervisor:['독립 감독','Independent supervisor']};
  const workerName=id=>workers[id]?t(...workers[id]):'';
  async function fingerprint(input){
    const buffer=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
    return Array.from(new Uint8Array(buffer),v=>v.toString(16).padStart(2,'0')).join('');
  }
  function report(project,stage,escape,version){
    const [roleKo,roleEn,taskKo,taskEn]=ownership[stage];
    const revision=project.revisionReview;
    const receipt=revision?.stage===stage&&project.stageRequests?.some(r=>r.id===revision.id&&['failed','pending'].includes(r.state))?revision:project.agentReviews?.[stage];
    const pending=project.pendingSupervision?.stage===stage;
    const status=receipt?.status==='blocked'?t('보완 요청','Changes requested')
      :pending?t('검토 대기','Review pending'):receipt?.status==='passed'?t('인계 승인','Handoff approved')
      :t('검토 기록 없음','No review yet');
    return `<section class="work-supervision" aria-label="${t('단계 업무 분담','Stage responsibilities')}">
      <div><small>${t('작업 담당','Assigned to')}</small><b>${t(roleKo,roleEn)}</b><span>${t(taskKo,taskEn)}</span></div>
      <div class="supervision-verdict" data-verdict="${receipt?.status==='blocked'?'blocked':'open'}"><small>${receipt?.source==='browser'?t('감독 · 브라우저 검사','Supervision · browser checks'):t('독립 감독 에이전트','Independent supervisor')}</small><b>${status}</b>
      ${receipt?`<span>${escape(receipt.summary)}</span>${receipt.findings?.length?`<ul>${receipt.findings.map(s=>'<li>'+escape(s)+'</li>').join('')}</ul>`:''}`:version===0?'<span>'+t('최신 실행기를 연결해 주세요.','Connect the updated launcher.')+'</span>':''}</div>
    </section>`;
  }
  window.OfficeSupervisor=Object.freeze({fingerprint,report,workerName});
})();
