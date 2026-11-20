(() => {
  'use strict';
  const examples={
    haru:['naru','아이디어와 기획 답변','Brief and planning answers','“책을 모으고 싶어”라는 요청에서 검색, 저장, 저장 취소를 핵심 기능으로 정합니다.','Turn “I want a reading list” into search, save and remove requirements.'],
    naru:['rumi','승인한 기능과 사용자 동선','Approved features and user journey','검색 결과에서 상세 화면을 열고 책을 저장하는 순서를 정리합니다.','Map the transition from search results to book details and the save action.'],
    doyun:['danbi','기능 명세와 검사 결과','Feature specifications and test results','저장한 책이 목록에서 사라지면 출시 전에 해결할 결함으로 분류합니다.','Flag a saved book disappearing from the list as a release blocker.'],
    bora:['rumi','디자인 후보, 키컬러와 글꼴','Design choice, palette and typeface','선택한 2열 카드에 맞는 표지 크기, 제목 위계와 카드 간격을 제안합니다.','Specify cover sizes, type hierarchy and spacing for a two-column layout.'],
    eden:['gaon','최종 화면, 검사 결과와 출시 대상','Final screen, test evidence and platform','스토어용 서명 빌드, 심사에 필요한 자료와 계정 소유자의 제출 절차를 정리합니다.','List signed builds, review materials and submission steps for the account owner.'],
    sion:['rumi','기능 범위와 기술 제약','Scope and technical constraints','기기에 저장할 개인 책장과 서버가 필요한 공동 책장의 구조를 나눠 제안합니다.','Separate an on-device bookshelf from shared shelves that require a server.'],
    rumi:['danbi','와이어프레임과 동작 명세','Wireframes and interaction requirements','저장 버튼, 목록 갱신, 빈 화면 처리를 구체적인 구현 작업으로 정리합니다.','Break the save button, list update and empty state into implementation tasks.'],
    taeo:['sol','계정과 데이터 흐름','Accounts and data flows','공유 책장에서 누가 책을 추가하거나 삭제할 수 있는지 권한 요건을 정리합니다.','Define who can add and remove titles on a shared shelf.'],
    danbi:['rumi','인수 기준과 브라우저 검사 결과','Acceptance criteria and browser evidence','책 저장 → 목록 열기 → 제목 확인을 재현할 검사 단계와 기대값을 정합니다.','Describe how to test save → open list → verify title, with an expected result.'],
    sol:['rumi','입력 처리와 소스 검사 결과','Input handling and source findings','소스의 인증정보 노출과 예상하지 않은 데이터 전송을 확인할 지점을 정리합니다.','Identify where to check for exposed credentials and unintended transfers.'],
    onyu:['bora','컨트롤 이름과 포커스 순서','Control labels and focus order','저장 후 키보드 포커스를 어디로 옮기고 완료 상태를 어떻게 읽어 줄지 제안합니다.','Recommend a focus destination and announcement after saving a title.'],
    roy:['eden','터치 흐름과 출시 대상','Touch interactions and target store','작은 화면에서 책 상세를 열고 돌아오는 경로를 실기기 확인 항목으로 정합니다.','List real-device checks for opening and leaving book details.'],
    moa:['bora','첫 화면 주제와 필요한 시각 자료','First-screen subject and visual assets','서점 창가 사진의 구도를 제안하고, 영상에는 Higgsfield에서 사용할 장면 설명을 작성합니다.','Brief a bookshop window image, or write scene directions for Higgsfield when motion is needed.'],
    gaon:['eden','배포 설정과 필요한 권한','Deployment configuration and permissions','Vercel 공개 전 확인할 출력 폴더와 환경 설정을 정리합니다.','Prepare the Vercel output folder and configuration for publication.'],
    haesol:['haru','목표 지표와 사용자 행동','Desired metrics and user actions','상세 화면 방문 수와 책 저장 수로 저장률의 계산 기준을 정합니다.','Define book-save rate using detail views and saves.']
  };
  const stages=[['기획','Planning'],['와이어프레임','Wireframes'],['기능·보안 검수','Functional and security review'],['디자인','Design'],['출시 준비','Release preparation']];
  const toolsByStage=[
    ['기획 도구는 요청과 답변을 Codex에 보내 기능 목록, 화면과 질문을 받습니다.','The planning tool sends the brief and answers to Codex and receives features, screens and questions.'],
    ['구현 도구는 Codex로 실행할 화면 코드를 만듭니다. 브라우저가 이 코드를 열어 동작을 검사합니다.','The build tool uses Codex to generate runnable screen code. A browser opens that code to check its behavior.'],
    ['브라우저는 입력과 클릭을 재현하고 소스 검사기는 외부 연결과 인증정보 패턴을 점검합니다. 실패하면 수정 담당에 검사 결과를 전달합니다.','The browser reproduces clicks and input. Source checks inspect external connections and credential patterns. Failures go to the repair worker.'],
    ['보드가 후보를 그리며, 구현 도구가 선택한 배치로 코드를 만듭니다. 브라우저가 모바일·데스크톱의 실제 배치를 측정합니다.','The board renders candidates, the build tool writes the selected layout, and a browser measures it at mobile and desktop widths.'],
    ['출시 검토가 공식 문서 출처를 확인하고 스튜디오가 소스와 검수 자료를 ZIP으로 묶습니다. 스토어 제출과 공개는 개발자 계정에서 진행합니다.','Release review checks official sources. The studio packages the source and results into a ZIP. The developer account holder submits and publishes the app.']
  ];
  function guide(m){
    const t=window.OfficeLocale.t,[id,inputKo,inputEn,exampleKo,exampleEn]=examples[m.id];
    const join=({7:'Accounts, payments or server integration',11:'iOS or Android apps',12:'Images, video or motion',13:'Web deployment or operations',14:'Metrics, analytics or reporting'}[m.i]||'Core project workflow');
    return {next:window.OfficeTeam.members.find(other=>other.id===id),input:t(inputKo,inputEn),example:t(exampleKo,exampleEn),condition:t(window.OfficeTeam.condition(m.i),join),stage:t(...stages[m.stage]),tools:t(...toolsByStage[m.stage])};
  }
  window.OfficeCrewGuide=Object.freeze({guide});
})();
