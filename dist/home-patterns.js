(() => {
  'use strict';
  const stages={ko:[
    ['기획','누가 쓸지, 어떤 문제를 풀지 정해요.'],
    ['와이어프레임','필요한 화면과 이동 순서를 그려요.'],
    ['기능·보안 검수','핵심 기능과 데이터 처리 방식을 점검해요.'],
    ['디자인','다섯 시안을 비교해 화면의 인상을 정해요.'],
    ['출시 준비','최종 화면을 검수하고 배포 파일을 묶어요.']
  ],en:[
    ['Planning','Decide who will use the service and what problem it will solve.'],
    ['Wireframes','Map out the screens and how people move between them.'],
    ['Functionality & security','Check the main features and how they handle data.'],
    ['Design','Compare five visual directions and choose one for your screens.'],
    ['Release','Review the final screens and package the files for deployment.']
  ]};
  // The three pixel shortcuts keep their stable positions independently of the recommendation deck.
  const shortcuts=[
    ['ios','둘이 쓰는 채팅 앱','두 사람이 쓰는 iOS 채팅 앱을 만들고 싶어요. 대화 목록에서 상대를 고르고, 메시지를 주고받고, 읽음 상태를 확인하게 해 주세요.','A chat app for two','Build an iOS chat app for two people. I want to choose a conversation, send and receive messages, and see when messages have been read.'],
    ['web','내 작업 포트폴리오','내 작업을 모아 보여주는 포트폴리오 웹사이트를 만들어 주세요. 분야별 작품 목록, 작업 과정과 결과를 담은 상세 화면, 문의 버튼이 필요해요.','My work portfolio','Build a portfolio website for my work. It needs a project list organized by field, a page showing the process and results of each project, and a contact button.'],
    ['android','하루 지출 기록장','하루 지출을 바로 기록하는 Android 가계부를 만들고 싶어요. 금액과 분류를 입력하고 날짜별 내역과 월별 합계를 볼 수 있게 해 주세요.','Daily spending journal','Build an Android app for recording daily expenses. I want to enter an amount and category, review spending by date, and see the total for each month.']
  ].map(([,koName,koBrief,enName,enBrief])=>({ko:{name:koName,brief:koBrief},en:{name:enName,brief:enBrief}}));
  const kinds={web:['웹 서비스','Web app'],ios:['iOS 앱','iOS app'],android:['Android 앱','Android app'],agent:['AI 에이전트','AI agent']};
  // Each row carries one platform and parallel Korean / English name, card description and brief.
  const collections=[
    {domain:"urban",icon:"map",items:[
      ["web","그늘길 플래너","출발 시각별 그늘 경로 비교","거리와 구간별 그늘 시간표를 입력하면 두 도보 경로의 햇볕 노출 시간을 비교하는 지도를 만들어 주세요. 출발 시각을 바꾸면 추천 경로가 어떻게 달라지는지 보여 주세요.","Shadewalk","Compare shaded routes by departure time","Build a walking map with two routes and editable shade intervals per segment. Compare minutes in direct sun and update the suggested route as I change the departure time."],
      ["ios","문턱 없는 산책","접근 조건에 맞는 산책 구간","경사, 턱, 휴식 벤치를 기록한 동네 산책로 iOS 앱을 만들어 주세요. 이용자가 피하고 싶은 조건을 고르면 우회 구간과 추가 거리를 보여 주고 산책 후 메모를 남기게 해 주세요.","Step-free walks","Walks filtered by access needs","Build an iOS app for logging curbs, gradients and benches along walking routes. Show detours and distance changes for selected access needs and let walkers add notes afterward."],
      ["android","야간 환승 리허설","마지막 환승까지 남은 시간","막차 시간표와 환승 통로의 도보 시간을 넣는 Android 앱을 만들어 주세요. 한 구간이 지연되면 놓치는 연결과 대체 귀가 경로를 시간선으로 비교해 주세요.","Last connection","Rehearse a delayed night journey","Build an Android app with editable last-train schedules and interchange walks. Adjust a delay on a timeline to see which connection breaks and compare a backup journey."],
      ["web","빈 가게 실험실","팝업 후보 공간의 시간대별 비교","빈 점포 후보와 시간대별 유동 인구 관찰값을 지도에 입력하는 웹서비스를 만들어 주세요. 임대료와 예상 방문 전환율을 바꿔 두 팝업 입지의 손익분기 방문자 수를 비교하게 해 주세요.","Pop-up planner","Test a pop-up site against footfall","Build a map of vacant storefronts with observed footfall by hour. Adjust rent and visitor conversion to compare the break-even visitor count for two pop-up locations."]
    ]},
    {domain:"nature",icon:"calendar",items:[
      ["android","철새 관찰 수첩","탐조 경로와 종별 관찰 기록","탐조 중 오프라인에서 시각, 조류 종, 개체 수를 기록하는 Android 앱을 만들어 주세요. 같은 경로를 다시 걸었을 때 지난 관찰과 비교하고 종별 기록을 CSV로 내보내게 해 주세요.","Bird transects","Compare sightings along repeated walks","Build an offline Android bird log with time, species and counts. Compare two walks along the same route, show which sightings changed and export the records as CSV."],
      ["web","빗물 정원 설계대","강우량에 따른 저수조 시뮬레이션","지붕 면적, 저수조 용량, 일별 강우·급수량을 입력하는 빗물 정원 설계 도구를 만들어 주세요. 용량별 월간 넘침과 부족량을 차트로 비교하고 가정값을 저장해 주세요.","Rain garden","Size a tank against daily rainfall","Build a rainwater planner with roof area, tank capacity and daily rain and irrigation inputs. Compare monthly overflow and shortages at two capacities and save scenarios."],
      ["ios","해변 쓰레기 탐사","정화 전후 구간별 폐기물 지도","해안 정화를 위한 iOS 앱을 만들어 주세요. 해변 구간마다 종류별 쓰레기 개수를 빠르게 기록하고 이전 조사와 같은 길이 기준으로 비교한 뒤 정화 결과 카드를 내보내게 해 주세요.","Shore survey","Compare litter density after a cleanup","Build an iOS shoreline survey. Count litter by type in each section, normalize by distance, compare with an earlier cleanup and export a summary card."],
      ["web","수분 곤충 달력","개화 시기가 비는 주 찾기","식물별 개화 주차와 방문 곤충을 달력에 겹쳐 보는 웹서비스를 만들어 주세요. 꽃이 없는 주를 찾아 후보 식물을 추가했을 때 달라지는 먹이 공급 기간을 비교하게 해 주세요.","Pollinator calendar","Find gaps in the flowering season","Overlay flowering weeks and observed pollinators in a seasonal calendar. Flag weeks without blooms and compare coverage after adding a candidate plant."]
    ]},
    {domain:"visual-art",icon:"portfolio",items:[
      ["web","전시 동선 편집실","작품 배치와 관람 순서 시뮬레이션","평면도에 작품과 벽을 배치하고 입구부터 관람 순서를 만드는 전시 편집기를 만들어 주세요. 동선이 교차하는 지점을 표시하고 방문객용 전시 지도를 인쇄할 수 있게 해 주세요.","Gallery walk","Arrange works and test visitor paths","Build a gallery editor for placing works and walls on a floor plan. Trace a visitor route from the entrance, flag crossings and print a visitor map."],
      ["ios","빛 기록장","촬영 위치별 빛과 시간 비교","같은 장소를 여러 시각에 촬영한 사진을 나란히 보는 iOS 로케이션 노트를 만들어 주세요. 방위와 빛 메모를 기록하고 다음 촬영에 필요한 컷을 시간순으로 묶어 주세요.","Light diary","Compare the light at one location","Build an iOS location notebook for comparing photos of one spot at different hours. Annotate direction and light, then arrange a timed shot list for the next visit."],
      ["web","판화 레이어 스튜디오","잉크 겹침과 판 분리 미리보기","도형을 색상별 판에 배치하는 2색 판화 도구를 만들어 주세요. 판을 조금씩 어긋나게 움직여 겹침 결과를 확인하고 판별 흑백 SVG를 내려받게 해 주세요.","Print layers","Preview ink overlap and registration","Build a two-color print studio. Place shapes on ink plates, offset the plates to preview misregistration and export each plate as a monochrome SVG."],
      ["android","의상 연속성 노트","촬영 장면 간 소품·의상 비교","촬영 장면에 사진, 의상, 소품을 연결하는 Android 앱을 만들어 주세요. 앞뒤 장면의 차이를 나란히 보여 주고 확인이 필요한 항목을 담당자별 체크리스트로 정리해 주세요.","Continuity notebook","Spot wardrobe changes between scenes","Build an Android continuity notebook with scene photos, wardrobe and props. Compare adjacent scenes side by side and assign discrepancies to a checklist."]
    ]},
    {domain:"music",icon:"calendar",items:[
      ["web","무대 큐 리허설","조명·음향 큐를 맞추는 실행표","공연 장면별 조명과 음향 큐를 적고 실제 타이머로 리허설하는 웹앱을 만들어 주세요. 지연된 장면의 후속 큐를 다시 계산하고 다음 회차용 실행표를 내보내게 해 주세요.","Cue rehearsal","Run and retime a live cue sheet","Build a stage cue sheet with light and sound cues per scene. Rehearse against a live timer, recalculate later cues after a delay and export the revised run sheet."],
      ["ios","루프 연습기","어려운 마디만 반복하는 연습 타이머","연주자가 음원을 불러와 어려운 구간을 표시하는 iOS 앱을 만들어 주세요. 구간 반복과 속도별 연습 횟수를 기록하고 다음 연습에서 가장 덜 익힌 구간을 먼저 보여 주세요.","Loop practice","Repeat short passages at different speeds","Build an iOS audio practice tool that marks difficult passages. Loop each passage, log repetitions by speed and start the next session with the least-practiced passage."],
      ["web","공연 세트리스트 퍼즐","곡 길이·튜닝을 맞춘 공연 순서","곡 길이, 튜닝, 악기 교체 시간을 넣고 공연 순서를 조립하는 웹앱을 만들어 주세요. 목표 러닝타임 초과와 연속 악기 교체를 표시하고 두 세트의 차이를 비교해 주세요.","Setlist puzzle","Balance runtime with instrument changes","Arrange a concert set using song length, tunings and changeover time. Flag runs over the time budget, highlight consecutive changes and compare two setlists."],
      ["android","도시 소리 지도","시간대별 현장음 산책 코스","현장음을 짧게 녹음하고 지도에 시간대와 메모를 붙이는 Android 앱을 만들어 주세요. 여러 지점을 이어 듣는 산책 코스를 만들고 오프라인에서 다시 재생하게 해 주세요.","Street soundwalk","Make a route from field recordings","Build an Android app for recording short sounds and pinning them with time and notes. Arrange pins into a listening walk and replay the route offline."]
    ]},
    {domain:"travel",icon:"map",items:[
      ["web","환승 여유 설계기","여행 일정의 지연 여유 분석","이동 구간과 예약 시각을 따라 일정을 짜는 웹서비스를 만들어 주세요. 특정 열차의 지연 시간을 바꾸면 놓치는 예약을 표시하고 복구 가능한 대체 일정 두 개를 비교하게 해 주세요.","Trip slack","Test how delays affect reservations","Build a travel timeline from transit legs and timed reservations. Vary a train delay, flag missed reservations and compare two recovery itineraries."],
      ["ios","낯선 도시 미션북","탐방 미션과 단서가 쌓이는 지도","지역 탐방 미션을 지도에 만들고 방문한 곳의 사진 단서를 모으는 iOS 앱을 만들어 주세요. 단서가 모이면 다음 장소가 열리고 끝나면 탐방 기록을 한 장에 정리해 주세요.","City cluebook","Unlock places with photo clues","Build an iOS city quest with map missions and photo clues. Unlock the next stop after collecting clues, then generate a one-page trip journal."],
      ["web","여행 합의판","취향과 예산으로 코스 조율","여행자별 꼭 가고 싶은 장소와 예산을 모으는 웹앱을 만들어 주세요. 모두의 필수 조건을 만족하는 하루 코스와 포기한 조건을 보여 주고 대안을 투표로 정하게 해 주세요.","Trip consensus","Negotiate a route across preferences","Collect each traveler’s must-visit places and budget. Show a feasible day route, explain dropped preferences and vote between alternatives."],
      ["android","오프라인 코스 다이어리","구간별 예상·실제 소요 시간","걷기 코스의 구간, 예상 시간, 물 보충 지점을 미리 저장하는 Android 앱을 만들어 주세요. 현장에서 오프라인으로 통과 시각을 찍고 복귀 후 예상과 실제 속도를 비교하게 해 주세요.","Trail splits","Track planned and actual walking times","Build an offline Android route diary with estimated splits and water stops. Timestamp checkpoints on the trail and compare actual pace with the plan afterward."]
    ]},
    {domain:"learning",icon:"book",items:[
      ["web","오개념 지도","틀린 이유를 연결하는 학습 그래프","풀이 결과와 틀린 이유를 개념에 연결하는 학습 도구를 만들어 주세요. 반복되는 오개념을 그래프로 보여 주고 연관된 문제를 다시 푼 뒤 전후 정확도를 비교해 주세요.","Misconception map","Link wrong answers to recurring concepts","Build a study tool that links missed questions and explanations to concepts. Graph recurring mistakes, generate a review queue and compare accuracy after retrying."],
      ["agent","토론 반례 코치","근거와 반례로 논증 다시 쓰기","주장과 근거를 입력하면 가능한 반례와 확인할 질문을 만드는 토론 연습 에이전트를 만들어 주세요. 원문과 수정문을 나란히 두고 어떤 반례를 반영했는지 표시해 주세요.","Counterexample coach","Revise an argument against objections","Build a debate practice agent that takes a claim and evidence and proposes counterexamples and questions. Compare the original and revised argument and mark addressed objections."],
      ["ios","간격 복습 스튜디오","자신 있게 답한 카드만 뒤로 미루기","사진과 음성 단서를 가진 카드를 만드는 iOS 복습 앱을 만들어 주세요. 답에 대한 자신감에 따라 다음 복습일을 정하고, 예정보다 밀린 카드와 주별 학습량을 보여 주세요.","Spaced recall","Schedule reviews by confidence","Build an iOS revision app with photo and voice cues. Schedule cards by answer confidence, surface overdue reviews and show workload by week."],
      ["web","짝 코딩 회전표","역할과 파트너가 고르게 도는 수업","참석자와 과거 짝 기록을 넣어 짝 코딩 수업을 편성하는 웹서비스를 만들어 주세요. 중복 파트너를 줄이고 운전·관찰 역할을 교대하며 결석 시 변경된 짝만 표시해 주세요.","Pairing studio","Rotate classroom partners and roles","Build a class pairing board from attendance and partner history. Minimize repeat pairs, rotate driver and observer roles and show which pairs change after an absence."]
    ]},
    {domain:"food",icon:"checklist",items:[
      ["web","발효 배치 노트","같은 레시피의 온도·맛 변화 비교","재료 비율, 실내 온도, 시식 메모를 배치별로 기록하는 발효 실험장을 만들어 주세요. 두 배치의 변화를 같은 날짜 축에 포개고 다음 실험의 변경점 하나를 지정하게 해 주세요.","Fermentation journal","Compare taste and temperature by batch","Track ingredient ratios, room temperature and tasting notes by batch. Overlay two batches by day and specify one variable to change for the next experiment."],
      ["android","냉장고 마감 주방","남은 양으로 짜는 조리 순서","재료별 남은 양과 소비기한을 입력하는 Android 앱을 만들어 주세요. 가진 재료로 조합할 메뉴를 고르면 중복 손질을 묶고 조리 후 남는 재료를 계산해 주세요.","Use-it-up kitchen","Plan meals from remaining quantities","Build an Android pantry app with quantities and use-by dates. Choose meals from available ingredients, combine duplicate prep tasks and calculate leftovers."],
      ["ios","커피 블라인드 랩","가린 샘플로 추출법 비교","원두와 분쇄도, 추출 시간을 적고 이름을 가린 샘플 순서를 생성하는 iOS 앱을 만들어 주세요. 평가를 마친 뒤 이름을 공개하고 조건별 맛 점수를 비교하게 해 주세요.","Blind brew lab","Compare brews without their labels","Build an iOS coffee tasting app that anonymizes and shuffles brews. Record grind and extraction time, reveal identities after scoring and compare tasting notes by setting."],
      ["web","저녁 서비스 보드","식탁에 동시에 내는 조리 시간표","요리별 준비 시간과 오븐 사용 시간을 넣으면 식사 시각에서 거꾸로 조리표를 짜는 웹앱을 만들어 주세요. 오븐 충돌을 표시하고 손님 수를 바꿀 때 필요한 재료를 다시 계산해 주세요.","Dinner service","Work backward from serving time","Build a dinner planner that schedules cooking backward from serving time. Flag competing oven tasks and recalculate ingredient quantities for a different guest count."]
    ]},
    {domain:"organizing",icon:"chat",items:[
      ["web","축제 교대표","역할·휴식을 맞춘 근무 계획","작은 축제의 자원봉사 가능 시간과 숙련 역할을 입력하는 웹앱을 만들어 주세요. 빈 부스와 연속 근무를 표시하고 두 사람의 교대를 바꿨을 때 생기는 충돌을 즉시 보여 주세요.","Festival roster","Staff a festival across shifts and roles","Build a festival roster from availability and skills. Flag unstaffed booths and long shifts and preview conflicts before swapping two volunteers."],
      ["agent","회의 결정 추적자","발언에서 결정과 보류를 분리","회의록을 붙여넣으면 결정 사항, 보류 안건, 담당자와 기한을 원문 인용과 함께 제안하는 에이전트를 만들어 주세요. 사용자가 확인한 항목만 실행 목록에 담고 다음 회의 기록과 대조해 주세요.","Decision tracker","Trace decisions back to meeting notes","Build a meeting agent that proposes decisions, open items, owners and deadlines with source quotes. Add approved items to a tracker and reconcile them against the next meeting."],
      ["web","공유 장비 데스크","예약 충돌과 점검 시간 관리","공동 작업실의 장비 예약과 정기 점검을 함께 보는 웹앱을 만들어 주세요. 겹치는 요청에는 다음 빈 시간을 제안하고 반납 시 이상을 기록하면 수리 완료까지 예약을 막아 주세요.","Equipment desk","Reserve shared gear around maintenance","Build a makerspace equipment calendar. Suggest the next available slot for overlapping requests and pause bookings when a returned item is flagged for repair."],
      ["android","릴레이 편집 노트","창작물 인계와 수정 이력","팀원이 번갈아 만드는 이야기를 위한 Android 앱을 만들어 주세요. 각 장면에 원문, 수정 제안, 인계 메모를 남기고 승인된 버전만 모은 낭독 대본을 출력해 주세요.","Relay edit","Hand off scenes and track revisions","Build an Android app for collaborative storytelling. Keep scene drafts, revisions and handoff notes and export a reading script containing only approved versions."]
    ]},
    {domain:"heritage",icon:"camera",items:[
      ["web","시간을 겹친 지도","동일 장소의 과거·현재 사진 비교","동네의 옛 사진과 현재 사진을 같은 지도 지점에 올리는 웹앱을 만들어 주세요. 날짜 슬라이더로 변화를 비교하고 사진 출처와 기억을 붙여 짧은 산책 코스를 엮게 해 주세요.","Then-and-now map","Compare a street across decades","Build a map that pairs archival and present-day photos at the same location. Compare them with a slider, credit sources and arrange the stops into a historical walk."],
      ["ios","구술 아카이브","인터뷰 구간에 주제와 동의 범위 표시","구술 인터뷰를 짧은 구간으로 나누고 인물·주제 태그를 붙이는 iOS 앱을 만들어 주세요. 구간별 공유 동의 범위를 기록하고 공개 허용된 구간만 골라 청취 목록으로 내보내 주세요.","Oral histories","Tag recordings and sharing permissions","Build an iOS oral-history archive that tags interview segments by person and topic. Track consent per segment and export a playlist of segments cleared for sharing."],
      ["web","박물관 수집 서랍","유물의 소장·이동 이력 탐색","가상의 유물 목록을 바탕으로 재질, 사용 시기, 보관 장소를 탐색하는 웹앱을 만들어 주세요. 선택한 유물의 이동 이력을 시간선으로 보고 두 유물의 설명 카드를 나란히 비교하게 해 주세요.","Collection drawers","Follow an artifact’s location history","Build a museum catalogue with sample objects searchable by material, period and location. View custody timelines and compare two object cards side by side."],
      ["android","말모이 현장 수첩","같은 표현의 지역별 발음 비교","지역어 표현을 상황 예문, 발음 녹음, 채록 장소와 함께 모으는 Android 앱을 만들어 주세요. 같은 뜻의 변형을 비교 재생하고 공유 허락이 있는 항목만 작은 사전으로 내보내 주세요.","Dialect fieldbook","Compare regional forms of an expression","Build an Android dialect notebook with example sentences, audio and collection locations. Compare variants side by side and export approved entries as a pocket dictionary."]
    ]},
    {domain:"research",icon:"book",items:[
      ["agent","논문 근거 카드","질문별 인용 구절과 출처 정리","연구자가 제공한 문서에서 질문에 해당하는 구절을 찾는 에이전트를 만들어 주세요. 페이지와 인용을 붙이고 상충하는 근거를 나란히 제시하며 찾지 못한 답은 미확인으로 남겨 주세요.","Evidence cards","Trace claims to passages and pages","Build an agent that finds relevant passages in supplied research documents. Show page citations, compare conflicting evidence and flag questions the documents cannot answer."],
      ["web","설문 분기 실험실","응답 경로와 도달 불가 질문 점검","조건에 따라 다음 질문이 바뀌는 설문 편집기를 만들어 주세요. 가상 응답으로 모든 경로를 시험하고 도달 불가 문항과 중복 질문을 표시한 뒤 설문 구조를 JSON으로 내보내 주세요.","Survey paths","Find unreachable survey questions","Build a branching survey editor. Simulate answer paths, flag unreachable or repeated questions and export the survey structure as JSON."],
      ["ios","현장 표본 트레이","라벨과 채집 기록의 누락 확인","현장 표본 라벨을 생성하고 사진, 장소, 수집 시각을 오프라인으로 기록하는 iOS 앱을 만들어 주세요. 라벨 목록과 기록을 대조해 누락 항목을 찾고 정리된 표를 내보내 주세요.","Field sample tray","Reconcile specimen labels and records","Build an offline iOS field notebook for sample labels, photos, location and time. Reconcile labels against records, flag missing fields and export a clean table."],
      ["web","실험 순서 설계기","순서 효과를 줄이는 조건 배정","참가자 수와 실험 조건을 입력해 조건 순서를 고르게 배정하는 웹앱을 만들어 주세요. 배정 전후 조건별 순서 빈도를 차트로 비교하고 익명 참가자용 진행표를 내려받게 해 주세요.","Trial order","Balance experimental conditions","Build an experiment planner that balances the condition order across participants. Compare position frequencies before and after assignment and export anonymous run sheets."]
    ]},
    {domain:"software",icon:"checklist",items:[
      ["agent","릴리스 노트 편집자","변경 기록에서 사용자 영향 추출","커밋 설명과 이슈를 붙여넣으면 사용자에게 보이는 변경을 묶는 에이전트를 만들어 주세요. 모든 요약을 원본 번호와 연결하고 검토자가 승인한 항목만 릴리스 노트로 내보내 주세요.","Release editor","Turn changes into sourced release notes","Build an agent that groups user-visible changes from pasted commits and issues. Trace each summary to its source ID and export only reviewer-approved release notes."],
      ["web","이벤트 로그 리플레이","행동 경로의 병목 구간 재생","익명 이벤트 CSV를 불러와 사용자 세션을 시간순으로 재생하는 웹앱을 만들어 주세요. 완료·이탈 경로를 비교하고 특정 단계에서 오래 걸린 세션만 골라 원인을 메모하게 해 주세요.","Event replay","Find delays in anonymized journeys","Build a tool that replays anonymized event CSVs as session timelines. Compare completed and abandoned paths, filter slow steps and annotate possible explanations."],
      ["web","디자인 토큰 실험대","테마 변경의 대비·영향 범위 확인","두 테마의 디자인 토큰 JSON을 불러와 버튼, 카드, 입력창을 비교하는 웹앱을 만들어 주세요. 바뀐 토큰과 대비 기준에 미달한 텍스트를 표시하고 승인한 값만 CSS 변수로 내보내 주세요.","Token workbench","Preview the impact of theme changes","Compare two design-token JSON files on buttons, cards and inputs. Highlight changed values and insufficient text contrast, then export approved values as CSS variables."],
      ["agent","데이터 사전 도우미","CSV 열의 의미와 누락 패턴 검토","예시 CSV를 읽어 열별 자료형, 누락값, 의미 후보를 정리하는 에이전트를 만들어 주세요. 근거가 되는 예시 셀을 연결하고 사용자가 확인한 정의로 데이터 사전을 생성해 주세요.","Dataset glossary","Inspect and document CSV columns","Build a CSV assistant that proposes column types and meanings and reports missing values. Link suggestions to example cells and generate a dictionary from confirmed definitions."]
    ]},
    {domain:"making",icon:"spending",items:[
      ["web","자투리 재단대","남은 판재에 부품 배치하기","판재 크기와 필요한 조각 목록을 입력하는 재단 도구를 만들어 주세요. 결 방향과 톱날 두께를 반영해 배치를 제안하고 조각을 돌리면 폐기 면적과 재단표가 어떻게 달라지는지 보여 주세요.","Offcut planner","Fit parts onto leftover boards","Build a cutting planner that accounts for grain and blade width. Place parts on available boards, rotate a piece and compare waste area and the cut list."],
      ["android","수리 카페 접수대","고장 증상에서 부품과 수리 이력까지","지역 수리 카페의 접수, 진단, 부품 대기 상태를 관리하는 Android 앱을 만들어 주세요. 기기별 수리 과정을 사진으로 남기고 같은 증상의 완료 기록을 찾아 재활용하게 해 주세요.","Repair café","Track repairs and reuse past diagnoses","Build an Android repair café desk with intake, diagnosis and parts-waiting states. Record repairs with photos and find completed cases with matching symptoms."],
      ["web","실타래 계산실","게이지를 반영한 뜨개 도안 변환","게이지와 완성 치수를 넣으면 코와 단 수를 계산하는 도안 변환기를 만들어 주세요. 실을 바꿨을 때 기존 도안과 차이를 비교하고 반복 무늬가 맞지 않는 구간을 표시해 주세요.","Gauge studio","Adapt a knitting pattern to new yarn","Build a knitting pattern calculator from gauge and finished measurements. Compare stitch and row counts after a yarn change and flag repeats that no longer fit."],
      ["ios","동네 물물교환판","두세 사람이 이어지는 교환 제안","내놓을 물건과 원하는 품목을 입력하면 서로 맞는 교환을 찾는 iOS 앱을 만들어 주세요. 직접 교환과 세 사람 순환 교환을 비교하고 모두가 수락한 뒤 전달 체크리스트를 만들어 주세요.","Trade circles","Match two-way and three-way swaps","Build an iOS swap board matching offered items to wish lists. Compare direct and three-person exchanges and create a handoff checklist once everyone accepts."]
    ]}
  ];
  const starters=shortcuts.concat(collections.flatMap(({domain,icon,items})=>items.map(([platform,koName,koDetail,koBrief,enName,enDetail,enBrief])=>({
    domain,icon,
    ko:{name:koName,kind:kinds[platform][0],detail:koDetail,brief:koBrief},
    en:{name:enName,kind:kinds[platform][1],detail:enDetail,brief:enBrief}
  }))));
  function art(){
    const examples=['chat','portfolio','spending'].map((icon,i)=>'<button type="button" data-starter="'+i+'" class="mo-floating-idea mo-idea-'+icon+'"><img src="/assets/mo-shelf-'+icon+'.png" width="32" height="32" alt=""></button>');
    return '<div class="mo-idea-scene"><div class="mo-scene" aria-hidden="true"><img class="campaign-image" src="/assets/mo-desk-crew.png" width="122" height="45" alt="" decoding="async"></div>'+examples.join('')+'</div>';
  }
  const stageIcons=['plan','wireframe','review','design','release'];
  const deckKey='mo.recommendations.deck.v1';
  let currentPicks, memoryDeck;
  function endHomeVisit(){currentPicks=undefined;}
  function shuffled(items){
    const result=[...items];
    for(let i=result.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result;
  }
  function freshDeck(last){
    const icons=new Map();
    for(const {domain,icon} of collections){
      const pool=shuffled(starters.flatMap((item,id)=>item.domain===domain?[id]:[]));
      if(!icons.has(icon))icons.set(icon,[]);
      icons.get(icon).push(pool);
    }
    const deck=[];
    // Each twelve-domain pass deals matching illustrations to different four-card hands.
    for(let pass=0;pass<collections[0].items.length;pass++){
      const hands=Array.from({length:collections.length/4},()=>[]);
      let hand=0;
      for(const domains of shuffled([...icons.values()])){
        for(const pool of shuffled(domains)){
          hands[hand].push(pool);
          hand=(hand+1)%hands.length;
        }
      }
      for(const pools of shuffled(hands)){
        for(const pool of shuffled(pools)){
          const index=deck.length<4?pool.findIndex(id=>!last.includes(id)):0;
          deck.push(pool.splice(Math.max(index,0),1)[0]);
        }
      }
    }
    return deck;
  }
  function recommendations(){
    if(currentPicks)return currentPicks;
    let prior=memoryDeck;
    try{prior=JSON.parse(localStorage.getItem(deckKey))||prior;}catch{}
    const validId=id=>Number.isInteger(id)&&id>=shortcuts.length&&id<starters.length;
    const usable=Array.isArray(prior?.remaining)&&prior.remaining.length>=4&&prior.remaining.length%4===0&&prior.remaining.every(validId)&&new Set(prior.remaining).size===prior.remaining.length;
    const last=Array.isArray(prior?.last)?prior.last.filter(validId):[];
    const remaining=usable?[...prior.remaining]:freshDeck(last);
    currentPicks=remaining.splice(0,4);
    memoryDeck={remaining,last:currentPicks};
    try{localStorage.setItem(deckKey,JSON.stringify(memoryDeck));}catch{}
    return currentPicks;
  }
  function roadmap(){
    return '<section class="mo-roadmap" aria-labelledby="mo-road-title"><div class="mo-section-heading"><h2 id="mo-road-title">'+OfficeLocale.t('제작 로드맵','Production roadmap')+'</h2><a href="/samples/design-methods/index.html">'+OfficeLocale.t('동네책방 완성 앱과 제작 과정','Explore the finished bookshop app and how it was built')+' ↗</a></div><ol>'+
      stages[OfficeLocale.lang].map(([name,description],i)=>'<li><span class="mo-step-icon"><img src="/assets/mo-stage-'+stageIcons[i]+'.png" width="24" height="24" alt=""></span><div><strong>'+name+'</strong><small>'+description+'</small></div></li>').join('')+'</ol>'+globalThis.OfficeWorkflowGuide.render(OfficeLocale.lang)+'</section>';
  }
  function cards(){
    return recommendations().map(id=>{
      const starter=starters[id],copy=starter[OfficeLocale.lang];
      return '<button type="button" data-starter="'+id+'" data-domain="'+starter.domain+'" class="mo-project-card mo-starter-card"><span class="mo-cover"><img src="/assets/mo-shelf-'+starter.icon+'.png" width="32" height="32" alt=""></span><span class="mo-card-copy"><small class="mo-card-meta">'+copy.kind+'</small><strong>'+copy.name+'</strong><span class="mo-card-status">'+copy.detail+'</span></span></button>';
    }).join('');
  }
  function starterShelf(){
    return '<div id="mo-recommendation-cards" class="mo-project-grid mo-recommendation-grid">'+cards()+'</div>';
  }
  function applyStarter(host,choose){
    function bind(button){
      const starter=starters[Number(button.dataset.starter)][OfficeLocale.lang];
      if(button.classList.contains('mo-floating-idea')){
        const label=OfficeLocale.t(starter.name+' 예시 입력','Use the starter idea “'+starter.name+'”');
        button.setAttribute('aria-label',label);
        button.title=label;
      }
      button.onclick=()=>choose(starter.brief);
    }
    host.querySelectorAll('[data-starter]').forEach(bind);
    const grid=host.querySelector('#mo-recommendation-cards'),header=grid?.closest('.mo-shelf')?.querySelector('.mo-section-heading');
    if(!header)return;
    let button=header.querySelector('[data-shuffle-starters]');
    if(!button){
      button=document.createElement('button');button.type='button';button.className='text-btn';button.dataset.shuffleStarters='';
      button.setAttribute('aria-controls',grid.id);header.append(button);
    }
    button.textContent=OfficeLocale.t('다른 추천 보기','More ideas');
    let status=header.querySelector('[role="status"]');
    if(!status){
      status=document.createElement('span');status.className='sr';status.setAttribute('role','status');header.append(status);
    }
    button.onclick=()=>{
      endHomeVisit();
      grid.innerHTML=cards();
      grid.querySelectorAll('[data-starter]').forEach(bind);
      status.textContent=recommendations().map(id=>starters[id][OfficeLocale.lang].name).join(', ');
    };
  }
  // The login gate and studio are separate documents. Carry only the submitted draft in this tab.
  const draftKey='mo.home.handoff.v1';
  const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const encode=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
  const vaultCipher=(session,usage)=>crypto.subtle.importKey('raw',decode(session.vaultKey),'AES-GCM',false,[usage]);
  async function saveDraft(brief,session){
    if(!brief.trim()){try{sessionStorage.removeItem(draftKey);}catch{}return;}
    const nonce=crypto.getRandomValues(new Uint8Array(12));
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},await vaultCipher(session,'encrypt'),new TextEncoder().encode(brief.slice(0,4000)));
    sessionStorage.setItem(draftKey,JSON.stringify({subject:session.subject,iv:encode(nonce),text:encode(ciphertext)}));
  }
  async function takeDraft(session){
    try{
      const raw=sessionStorage.getItem(draftKey);
      if(!raw)return '';
      sessionStorage.removeItem(draftKey);
      const record=JSON.parse(raw);
      if(record.subject!==session.subject)return '';
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(record.iv)},await vaultCipher(session,'decrypt'),decode(record.text));
      return new TextDecoder().decode(clear).slice(0,4000);
    }catch{return '';}
  }
  window.OfficeHome=Object.freeze({art,roadmap,starterShelf,applyStarter,endHomeVisit,saveDraft,takeDraft});
})();
