export const revision='3fa39be2d162be2b46b2d8b1e108f952f60991e2';
export const repository='https://github.com/hyunaeee/design-gallery';

// Each source rule maps one selector and property from the pinned demo to a
// named layout role. Only those reviewed declarations enter generated apps.
export const catalogue=[
  ['app-chat','대화와 메시지','대화 목록과 입력창, 폭이 제한된 메시지 묶음','채팅,메신저,친구,대화,메시지,chat,messenger','row=.msg/gap;summary=.bubble/padding;measure=.msg .stack/max-width'],
  ['app-delivery','배달 주문','카테고리 그리드와 주문 진행 요약','배달,음식 주문,음식점 주문,delivery,takeout','grid=.cats/grid-template-columns;row=.shops/gap;summary=.banner/padding'],
  ['app-finance','가계부와 금융','잔액 요약 카드 아래 계좌 또는 거래 행을 배치','지출,가계부,거래내역,예산,금융,자산,finance,budget,expense','row=.acct/gap;summary=.sec/padding;tracking=.acct .amt/letter-spacing'],
  ['app-market','거래 목록','칩 필터와 썸네일 목록, 새 항목 등록','중고,마켓,장터,거래 목록,marketplace,resale','row=.item/gap;summary=.item/padding;toolbar=.chips/gap'],
  ['app-onboarding','온보딩','단계 표시와 한 가지 주요 행동을 둔 시작 화면','온보딩,가입,튜토리얼,onboarding,signup,sign up','row=.socials/gap;toolbar=.dots/gap;tracking=.slide h2/letter-spacing'],
  ['app-payment','주문 결제','주문서와 결제 수단 선택, 최종 금액 요약','결제,체크아웃,주문서,checkout,payment','grid=.pays/grid-template-columns;row=.pays/gap;summary=.sec/padding'],
  ['app-search','검색과 탐색','검색창과 최근 검색어 칩, 많이 찾는 항목','검색,자동완성,검색어,search,autocomplete','grid=.pop-grid/grid-template-columns;row=.auto-item/gap;toolbar=.chips/gap'],
  ['app-settings','계정 설정','프로필 카드, 그룹별 설정 행과 확인 대화상자','설정,프로필 관리,계정 관리,settings,preferences','row=.row/gap;summary=.profile/padding;tracking=.nav-title/letter-spacing'],
  ['app-plant','식물 돌봄','두 열 컬렉션과 상태 요약, 항목별 관리 기록','식물,정원,화분,plant,garden','grid=.plant-grid/grid-template-columns;row=.plant-grid/gap;summary=.pc-body/padding'],
  ['app-runner','활동 기록','핵심 지표 카드, 활동 추이와 시간순 기록','러닝,달리기,운동,피트니스,습관,건강,fitness,habit,workout,running','grid=.stats-row/grid-template-columns;row=.hist-list/gap;summary=.ring-card/padding'],
  ['app-sound','오디오 플레이어','현재 재생 내용과 탐색 가능한 트랙 목록','음악,재생,팟캐스트,오디오,podcast,audio,music','row=.pl-row/gap;summary=.continue-row/padding;toolbar=.volume-row/gap'],
  ['travel-app','여행 탐색','목적지 카드와 위치 정보, 탐색 필터','여행,목적지,관광,travel,trip,destination','row=.dest .meta-row/gap;toolbar=.chips/gap;tracking=.dest h2/letter-spacing'],
  ['bento-grid','벤토 대시보드','정보량에 따라 다른 면적을 차지하는 요약 카드','대시보드,통계,관제,벤토,dashboard,bento,analytics','grid=.bento/grid-template-columns;row=.bento/gap;summary=.cell/padding;measure=.bento/max-width'],
  ['clean-template','서비스 랜딩','한 문장 제안, 대표 동작, 주요 특징 섹션','랜딩,홈페이지,서비스 소개,회사 소개,landing,homepage,saas','measure=.wrap/max-width;row=.hero .actions/gap;tracking=.hero h1/letter-spacing'],
  ['folio-mono','작업 포트폴리오','프로젝트 인덱스와 짧은 작품 설명','포트폴리오,작품,전시,portfolio,gallery,showcase','grid=.meta/grid-template-columns;row=.proj/gap;tracking=.hero h1/letter-spacing;measure=.hero .sub p/max-width'],
  ['dev-resume','경력과 이력서','인쇄를 고려한 문서 폭과 경력 타임라인','이력서,경력,자기소개서,resume,curriculum','measure=.page/max-width;row=.tl-row/gap;tracking=.head h1/letter-spacing'],
  ['editorial-brutalist','에디토리얼 매거진','큰 표제, 기사 요약과 주제별 인덱스','매거진,뉴스,잡지,기사,편집,editorial,magazine,news','row=.art/gap;tracking=h1/letter-spacing;measure=.hero-meta p/max-width'],
  ['ecommerce-product','제품 상세','제품 갤러리와 구매 정보를 나란히 배치','쇼핑몰,제품 상세,상품,쇼핑,커머스,commerce,product,shopping','grid=.product/grid-template-columns;row=.thumbs/gap;tracking=.info h1/letter-spacing;measure=.wrap/max-width'],
  ['dine-noir','레스토랑 예약','공간 소개와 메뉴 탐색, 예약 동작','식당,레스토랑,메뉴판,맛집,restaurant,dining,menu','measure=.wrap/max-width;row=.hero .actions/gap;tracking=.hero h1/letter-spacing'],
  ['travel-lux','숙소와 여행 예약','목적지와 일정을 입력하는 예약 바와 숙소 목록','예약,숙박,숙소,호텔,여행,booking,hotel,travel','grid=.booking/grid-template-columns;row=.booking/gap;summary=.booking/padding;measure=.wrap/max-width'],
  ['aura-beauty','뷰티와 웰니스','상품 설명과 구매 행동을 강조하는 두 열 레이아웃','뷰티,화장품,스킨케어,웰니스,beauty,wellness,cosmetic','grid=.hero-inner/grid-template-columns;row=.hero-actions/gap;measure=.wrap/max-width'],
  ['pixel-game','픽셀 게임','게임 상태 표시, 레벨 선택과 순위 목록','픽셀,비트맵,게임,레트로,pixel,bitmap,game,retro','row=.hud/gap;summary=.stage/padding;tracking=.logo/letter-spacing']
];
