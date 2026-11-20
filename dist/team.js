(() => {
  // The same role definitions drive the directory, project staffing and model assignments.
  const rows=[
    ['haru','기획자','📝',0,'사용자와 문제를 정의하고 꼭 필요한 질문을 고릅니다.','요구 명세 · 핵심 과업'],
    ['naru','UX 설계자','🧭',1,'과업을 어떤 순서로 수행할지 정하고 화면 구조를 비교합니다.','동선 · 와이어프레임'],
    ['doyun','프로덕트 오너','🎯',2,'승인한 요구와 동작하는 소스를 대조하고 해결할 결함을 정합니다.','인수 기준 · 보완 목록'],
    ['bora','UI 디자이너','🎨',3,'같은 기능으로 다섯 시안을 비교하고 색·그리드·키라인을 정합니다.','디자인 후보 · 스타일 토큰'],
    ['eden','출시 매니저','🚀',4,'출시 기준과 현재 결과의 차이를 조사하고 계정 인계를 준비합니다.','근거 문서 · 배포 패키지'],
    ['sion','테크 리드','📐',0,'요청 범위와 기술 의존성을 검토하고 구현 가능한 구조를 잡습니다.','기술 범위 · 화면 구조'],
    ['rumi','프론트엔드 개발자','🖥️',1,'와이어프레임을 실제 화면으로 만들고 이벤트와 상태를 연결합니다.','동작하는 UI · 최종 소스'],
    ['taeo','백엔드 개발자','🗄️',2,'계정·결제·공유 등 외부 서버가 필요한 기능의 데이터 흐름을 검토합니다.','연동 요구 · 미연결 항목'],
    ['danbi','QA 엔지니어','🧪',2,'핵심 사용자 과업의 입력과 기대 결과를 정하고 브라우저 검사를 확인합니다.','실행 시나리오 · 검증 결과'],
    ['sol','보안 엔지니어','🛡️',2,'입력 처리, 데이터 전송, 스크립트와 외부 의존성을 검토합니다.','소스 보안 검사 · 수정 근거'],
    ['onyu','접근성 담당','⌨️',3,'키보드 포커스와 레이블, 작은 화면에서의 조작 가능성을 검토합니다.','접근성 점검 · 보완 사항'],
    ['roy','모바일 개발자','📱',4,'모바일 화면과 네이티브 래퍼 설정, 실기기에서 확인할 항목을 정리합니다.','모바일 패키지 · 기기 검증 목록'],
    ['moa','비주얼·모션 디자이너','🎬',3,'필요한 이미지와 영상의 구도·동작을 정하고 힉스필드 제작 요청을 준비합니다.','시각 자산 브리프 · 힉스필드 인계'],
    ['gaon','운영 엔지니어','⚙️',4,'웹 운영 배포에 필요한 환경과 접근 권한을 확인합니다.','배포 설정 · 운영 확인 사항'],
    ['haesol','데이터 분석가','📊',0,'지표를 요청한 프로젝트에서 무엇을 집계하고 어떻게 표시할지 정의합니다.','측정 정의 · 집계 요구']
  ];
  const members=rows.map(([id,title,icon,stage,assignment,output],i)=>({id,title,icon,stage,assignment,output,i}));
  function applies(m,p){
    const t=p.brief||'';
    if(m.i===7)return /서버|회원|계정|결제|로그인|동기화|공유|공동|주문|예약|데이터베이스|API|backend|payment/i.test(t);
    if(m.i===11)return p.target==='ios'||p.target==='android';
    if(m.i===12)return /이미지|일러스트|영상|모션|캐릭터|애니메이션|포스터|사진 생성|비디오|image|video|motion|visual asset/i.test(t);
    if(m.i===13)return p.target==='web'||/서버|운영|배포|실시간/.test(t);
    if(m.i===14)return /통계|분석|지표|집계|리포트|대시보드|전환율|analytics|metrics|dashboard/i.test(t);
    return true;
  }
  function staff(p,stage){
    const phaseGroups=[[0,2,5,7,14],[1,5,6,10,11],[2,6,7,8,9,10],[3,1,6,10,11,12],[4,2,7,8,9,11,13,14]];
    const group=phaseGroups[Math.min(stage,4)]||[];
    return group.map(i=>members[i]).filter(m=>applies(m,p));
  }
  const condition=i=>({7:'계정·결제·서버 연동 요청',11:'iOS 또는 Android 앱',12:'이미지·영상·모션 제작 요청',13:'웹 배포 또는 운영 요구',14:'통계·집계·지표 요청'}[i]||'기본 제작 과정');
  function autoSpecialist(p,stage){
    const text=[p.brief,...(p.generatedSpec?.features||[]),...(p.generatedSpec?.screens||[]),
      ...(p.stageRequests||[]).filter(r=>r.state==='applied').map(r=>r.text)].join(' ');
    const stageRules=[
      [['haesol',/통계|분석|지표|집계|dashboard|analytics/i],['sion',/지도|연동|서비스|외부|결제|api|연결|에이전트|map|agent/i]],
      [['rumi',/선택|입력|편집|저장|등록|추가|지도|검색|기록|목록|폼|search|form|edit|map/i]],
      [['sol',/보안|인증|비밀|개인정보|로그인|권한|security|auth/i],['taeo',/결제|동기화|서버|연동|실시간|api|sync/i],['danbi',/기능|검증|입력|검색|추가|기록|지도|저장|테스트|check|test|map/i]],
      [['moa',/이미지|영상|캐릭터|애니메이션|사진|포트폴리오|image|video|gallery/i],['onyu',/접근성|고령|저시력|키보드|스크린리더|a11y|accessible/i]],
      [['gaon',/배포|운영|웹|서비스|web|deploy/i]]
    ];
    if(stage===4&&['ios','android'].includes(p.target))return members.find(m=>m.id==='roy');
    const match=stageRules[stage]?.find(([,pattern])=>pattern.test(text));
    return match?members.find(m=>m.id===match[0]):null;
  }
  globalThis.OfficeTeam={members,staff,applies,condition,autoSpecialist};
})();
