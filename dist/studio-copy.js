(() => {
  'use strict';
  // These selectors are studio controls. Project names, briefs, answers, log details and preview documents stay in their authored language.
  const chrome=[
    '.starting h1','.starting p','.starting button','.section-heading h2','.section-heading h3',
    '.steps button','.stage-panel>header h2','.stage-panel>header small','.stage-panel>header .badge',
    '.stage-collabs small','.stage-collabs button','.stage-panel .request small','.spec-info>strong','.project-grid .section-heading h3',
    '.stage-panel [data-act]:not([data-act="answer"]):not([data-act="design"])','.stage-panel .board-link','.board-project-actions .board-link',
    '.stage-panel .disclosure summary','.stage-panel .activity b','.stage-panel .activity small','.stage-panel .issue b',
    '.stage-edits h3','.stage-edits label','.stage-edits textarea','.stage-edits button','.stage-edits summary','.stage-edits li>b',
    '.project-key b','.tokens b','.delivery h3','.delivery>p','.delivery label','.delivery .actions a','.report h3',
    '.check-list .badge','.check-list .check-icon + div>b','.office-mini small','.timeline h3',
    '.board-heading a','.board-heading h1','.board-toolbar button','.board-toolbar [role="group"]','.board-layers h2',
    '.board-inspector h2','.board-inspector h4','.board-inspector dt','.board-kind','.board-source','.board-inspector>p',
    '.crew-intro','.crew-feature dt','.crew-feature h2','.crew-feature p','.crew-card strong','.crew-feature dd','.crew-card small',
    '#work-notifications :is(h1,h2,p,button,[role="status"])',
    '#studio-members :is(h1,h2,.invite-guide strong,.invite-guide p,.invite-guide b,.invite-guide a,.invite-guide button,summary,form>label,form p,form button,input,textarea,.member-list button,[role="status"])',
    '#color-dialog :is(h2,p,label,button,input)'
  ].join(',');
  const labels={
    '작업실을 여는 중입니다':'Opening your workspace','개인 실행기와 저장된 프로젝트를 확인합니다.':'Checking the local launcher and your saved projects.',
    '실행기 연결이 필요합니다':'Connect your launcher','다시 연결':'Reconnect','로그인 화면':'Sign-in page',
    '기획':'Planning','와이어프레임':'Wireframes','기능 검수':'Product review','PO 검수':'Product review','디자인':'Design','출시':'Release',
    '요구사항 기획':'Requirements','기능·보안 검수':'Functionality and security','디자인 스튜디오':'Design studio','출시 준비':'Release preparation',
    '기획자':'Planner','UX 설계자':'UX designer','프로덕트 오너':'Product owner','UI 디자이너':'UI designer','출시 매니저':'Release manager',
    '테크 리드':'Tech lead','프론트엔드 개발자':'Frontend developer','백엔드 개발자':'Backend developer','QA 엔지니어':'QA engineer',
    '보안 엔지니어':'Security engineer','접근성 담당':'Accessibility specialist','모바일 개발자':'Mobile developer','비주얼·모션 디자이너':'Visual and motion designer','운영 엔지니어':'Operations engineer','데이터 분석가':'Data analyst',
    '협업 담당':'Supporting team','최초 요청':'Original brief','대상 사용자':'Audience','핵심 기능':'Key features','화면 구성':'Screen layout',
    '완료':'Complete','작업 중':'In progress','확인 대기':'Awaiting approval','일시정지':'Paused','진행 중':'In progress',
    '디자인 보드':'Design board','화면별 디자인 보기':'View screen designs','팀 작업실':'Production team','작업 기록':'Activity',
    '상단 탐색':'Top navigation','사이드 탐색':'Side navigation','카드 중심':'Card layout','기능 초안 미리보기':'Preview prototype',
    '현재 소스로 다시 검수':'Review current source','디자인 후보':'Design options','다른 5개 보기':'Show five more','이전 5개':'Previous five',
    '선택한 디자인 시스템':'Selected design system','프로젝트 키컬러':'Project accent color','내가 고르기':'Choose color',
    '기획 확정':'Approve plan','와이어프레임 승인':'Approve wireframe','검수 확인':'Confirm review','이 디자인으로 제작':'Build this design',
    '최종 검수 실행':'Run final review','제작 계속 진행':'Continue production','다시 시도':'Retry','계속 진행':'Resume','단계 후 일시정지':'Pause after this stage',
    '연결한 컴퓨터에서 작업하고 있어요.':'Running on your local launcher.','이 단계에서 멈췄어요':'Review required to continue',
    '확인':'Passed','수정 필요':'Changes required','확인 필요':'Needs review','수정 요청 확인':'Review changes','최종 미리보기':'Final preview',
    '배포 인계':'Deployment handoff','패키지 다운로드':'Download package','인계 기록 저장':'Save handoff details','배포 계정 또는 프로젝트 주소':'Deployment account or project URL',
    '출시 자료 조사':'Release research','남은 출시 항목':'Remaining release items','모든 단계 종료':'All stages complete',
    '기획 수정 요청':'Planning changes','와이어프레임 수정 요청':'Wireframe changes','기능·보안 검수 수정 요청':'Functionality and security changes',
    '디자인 수정 요청':'Design changes','출시 검수 수정 요청':'Release changes','변경할 내용':'Requested change',
    '수정 요청 반영':'Apply change','다시 반영':'Retry change','요청 취소':'Cancel request','수정 전 버전 다운로드':'Download previous version',
    '반영 대기':'Queued','반영 완료':'Applied','반영 실패':'Failed','취소됨':'Cancelled','수정한 디자인 미리보기':'Preview revised design',
    '예: 대상 사용자를 동네 주민으로 바꿔 주세요.':'For example, make local residents the target audience.',
    '예: 검색 화면을 첫 화면으로 옮겨 주세요.':'For example, make search the first screen.',
    '예: 빈 제목을 저장하면 입력 안내를 보여 주세요.':'For example, explain what to enter when a title is empty.',
    '예: 기본 버튼 모서리를 둥글게 바꿔 주세요.':'For example, round the corners on primary buttons.',
    '예: 모바일에서 결제 안내가 잘리지 않도록 수정 후 검수해 주세요.':'For example, fix clipped payment instructions on mobile and run the review again.',
    '‹ 프로젝트 작업실':'‹ Project workspace','데스크톱':'Desktop','모바일':'Mobile','전체 맞춤':'Fit all','화면':'Screens',
    '선택 화면 크게 보기':'Enlarge selected screen','프레임 크기':'Frame size','캔버스 배율':'Canvas zoom','축소':'Zoom out','확대':'Zoom in',
    '프레임 속성':'Frame details','크기':'Size','프로젝트 색상':'Project colors','기획 시안':'Planning mockup','기능 초안':'Prototype','저장된 화면':'Saved screen','저장된 시작 화면':'Saved home screen',
    '기획의 화면명, 기능과 선택한 디자인 토큰으로 구성한 시안입니다.':'A mockup based on the planned screen, features and design tokens.',
    '저장된 HTML에서 이 화면과 연결된 영역을 발췌했습니다.':'This frame shows the matching section of the saved page.',
    '저장된 HTML의 첫 화면입니다. 동작 전의 화면 구성을 표시합니다.':'The initial layout of the saved page.',
    '산출물':'Deliverables','합류 기준':'When they join','단계 책임자':'Stage leads','분야별 전문가':'Specialists','기본 제작 과정':'Core team',
    '컴퓨터 알림':'Desktop notifications','제작 완료·멈춤 알림':'Completion and stop notifications',
    '프로젝트의 출시 준비가 끝나거나 제작이 중간에 멈추면 이 컴퓨터에 프로젝트 이름을 표시합니다.':'Get a desktop notification with the project name when it is ready for release or when its build stops.',
    '제작이 진행되는 동안 작업실 탭과 개인 실행기를 열어 두세요. 알림을 누르면 해당 프로젝트로 이동합니다.':'Keep the workspace tab and your launcher open during production. Select the notification to open the project.',
    '완료 알림 켜기':'Turn on notifications','완료 알림 끄기':'Turn off notifications','현재 꺼져 있습니다.':'Notifications are off.',
    '이 브라우저에서 활성화되어 있습니다.':'Notifications are on in this browser.','이 브라우저에서 컴퓨터 알림을 사용할 수 없습니다.':'Desktop notifications are unavailable in this browser.',
    '알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 알림을 허용해 주세요.':'Notifications are blocked. Allow them in the browser’s site settings.',
    '알림을 켜려면 브라우저 요청에서 허용을 선택해 주세요.':'Choose Allow in the browser prompt to turn on notifications.',
    '작업실 초대':'Workspace invitations','처음 초대하는 순서':'How to invite someone','상대방에게 실행기 보내기':'Send the launcher',
    '상대방의 공개키 받기':'Ask for their public key','운영자가 아래에 초대 등록하기':'Register their invitation below','상대방이 작업실 열기':'Open the invited workspace',
    'Windows 실행기 받기':'Download for Windows','macOS 실행기 받기':'Download for macOS','상대방용 안내 복사':'Copy invitation instructions','새 사용자 초대':'Invite someone',
    '사용자 별칭':'Display name','작업실을 구분할 이름':'Name for this workspace','공개키 파일 선택':'Choose public key file','실행기 공개키':'Launcher public key',
    '초대한 사용자':'Invited users','초대 해제':'Revoke invitation','아직 초대한 사용자가 없습니다.':'No invitations yet.',
    '처음 들어오는 순서':'How people join','주소 알려 주기':'Share the address','상대방이 실행기 켜기':'They open the launcher',
    '초대 없이 가입':'Open sign-up','초대 링크':'Invitation link','가입한 사용자':'Members','아직 가입한 사용자가 없습니다.':'No members yet.',
    '가입한 사람은 자신의 ChatGPT 계정과 개인 실행기로 로그인해 자기 프로젝트를 이어갑니다.':'Each member signs in with their own ChatGPT account and launcher to access their projects.',
    '초대 없이 가입이 열려 있으면 나오너 주소만 알려 주면 됩니다. 닫아 두었다면 아래에서 초대 링크를 만들어 보내세요. 링크 하나를 여러 사람이 쓸 수 있습니다.':'While open sign-up is on, the MO address is all they need. If you closed it, create an invitation link below and send it. One link works for several people.',
    '연결 문제 해결하기':'Troubleshoot the connection',
    '초대받은 사람만 가입할 수 있다는 메시지가 보이면 초대 없이 가입을 열거나 초대 링크를 다시 보내세요. 사용 인원이 가득 찼다는 메시지가 보이면 아래 목록에서 쓰지 않는 사용자를 해제하세요. 연결에 실패하면 실행기 창과 브라우저의 로컬 네트워크 권한을 확인하세요.':'If they are told that only invited people can join, turn on open sign-up or send the invitation link again. If they are told the studio is full, remove a member who no longer uses it. If the connection fails, check the launcher window and local network permissions in the browser.',
    '목록을 불러오는 중입니다.':'Loading invitations…','공개키를 다시 찾거나 연결 문제 해결하기':'Find the public key or troubleshoot the connection',
    'Node.js 받기':'Download Node.js','Codex CLI 설치 안내':'Codex CLI installation','안내를 복사했습니다':'Instructions copied',
    '상대방의 개인 실행기가 만든 초대용 공개키를 붙여넣으세요.':'Paste the public key generated by the invitee’s launcher.',
    '초대받은 사람은 자신의 ChatGPT 계정과 개인 실행기로 로그인해 자기 프로젝트를 이어갑니다.':'Each invitee signs in with their own ChatGPT account and launcher to access their projects.',
    '상대방의 운영체제에 맞는 실행기를 전달하세요. Node.js 22 이상과 공식 Codex CLI가 필요합니다.':'Send the launcher for their operating system. They will need Node.js 22 or later and the official Codex CLI.',
    '압축을 풀고 Windows에서는':'After extracting the ZIP, open',', Mac에서는':' on Windows or ',
    '를 엽니다. 본인의 ChatGPT 계정으로 Codex에 로그인한 뒤 실행기에 표시된':' on a Mac. Ask them to sign in to Codex with their own ChatGPT account and send the',
    '파일을 운영자에게 보냅니다.':'file shown in their launcher to the studio owner.',
    '압축을 푼 폴더에서 다음 명령으로 공개키를 다시 확인할 수 있습니다.':'Run the command for your system inside the extracted folder to see your public key again.',
    '초대가 필요하다는 메시지가 보이면 등록한 공개키를 확인하세요. 연결에 실패하면 실행기 창과 브라우저의 로컬 네트워크 권한을 확인하세요.':'If the studio asks for an invite, check the registered public key. If the connection fails, check the launcher window and local network permissions in your browser.',
    '알아보기 쉬운 별칭을 정하고 받은 PEM 파일을 선택하세요. 메모장으로 열어 BEGIN부터 END까지 붙여넣어도 됩니다. 등록하면 아래 목록에서 확인할 수 있습니다.':'Choose a name and select the PEM file you received, or paste the entire key from BEGIN to END. The invitation will appear below.',
    '실행기 창을 켜 둔 상태로 MO 홈페이지에서':'With the launcher running, open the MO homepage and select','내 PC 계정으로 작업실 열기':'Open with my PC account',
    '를 누릅니다. 브라우저가 로컬 네트워크 연결을 요청하면 허용하세요. 로그인 후 상대방 본인의 프로젝트가 나타납니다.':'. Allow local network access if prompted. After sign-in, the invitee will see their own projects.',
    '색상 선택기':'Color picker','HEX 색상 코드':'Hex color code','직접 선택':'Custom color','취소':'Cancel','닫기':'Close',
    '이 색으로 적용':'Apply color','민트':'Mint','라벤더':'Lavender','코발트':'Cobalt','코랄':'Coral','레몬':'Lemon','로즈':'Rose',
    '선택한 색을 이 프로젝트의 디자인 후보와 최종 화면에 적용합니다.':'Use this color in the design options and the finished project.'
  };
  function english(text){
    if(Object.hasOwn(labels,text))return labels[text];
    const revisions=/^수정 이력 (\d+)건$/.exec(text);
    if(revisions)return 'Change history ('+revisions[1]+')';
    const role=/^(.*?) 담당 단계$/.exec(text);
    if(role&&Object.hasOwn(labels,role[1]))return 'Current lead · '+labels[role[1]];
    return null;
  }
  const originals=new WeakMap();
  function write(node,key,value,set){
    const data=originals.get(node)||{};
    const source=data[key]&&data[key].rendered===value?data[key].source:value;
    const translated=english(source.trim());
    if(!translated)return;
    const next=OfficeLocale.lang==='en'?source.replace(source.trim(),()=>translated):source;
    if(value===next)return;
    data[key]={source,rendered:next};originals.set(node,data);set(next);
  }
  function update(el){
    for(const text of el.childNodes)if(text.nodeType===Node.TEXT_NODE)
      write(text,'text',text.data,next=>{text.data=next;});
    for(const attr of ['placeholder','title','aria-label'])if(el.hasAttribute(attr))
      write(el,attr,el.getAttribute(attr),next=>el.setAttribute(attr,next));
  }
  function localize(root){
    if(root.nodeType!==Node.ELEMENT_NODE)return;
    if(root.matches(chrome))update(root);
    root.querySelectorAll(chrome).forEach(update);
  }
  const observer=new MutationObserver(changes=>{
    if(OfficeLocale.lang!=='en')return;
    for(const change of changes){
      if(change.target.nodeType===Node.ELEMENT_NODE && change.target.matches(chrome))update(change.target);
      for(const node of change.addedNodes)localize(node);
    }
  });
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('mo-languagechange',()=>localize(document.body));
  if(OfficeLocale.lang==='en')localize(document.body);
})();
