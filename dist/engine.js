/* Project decisions, source inspection, and portable project packages. */
(() => {
  'use strict';

  const text = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const list = (value, max = 8) => Array.isArray(value) ? value.map(item => text(item, 200)).filter(Boolean).slice(0, max) : [];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const encodeData = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const platforms = { web: '웹', ios: 'iOS', android: 'Android' };
  const profiles = [
    { key: 'booking', match: /예약|상담|클래스|appointment|booking/i, name: '예약 노트', noun: '예약', field: '일정 이름', attr: '예약 일시', type: 'datetime-local', audience: ['예약을 받는 운영자', '일정을 잡는 고객', '클래스 진행자'], features: ['시간별 예약 등록', '예약 목록 검색', '방문 완료 표시'], screens: ['예약 현황', '새 예약', '예약 내역'], sample: '첫 방문 상담', done: '방문 완료' },
    { key: 'budget', match: /가계부|지출|예산|저축|결산|expense|budget/i, name: '지출 노트', noun: '지출', field: '지출 내역', attr: '금액 (원)', type: 'number', audience: ['생활비를 관리하는 개인', '함께 쓰는 가계부 운영자', '프리랜서'], features: ['지출 입력', '지출 합계 확인', '내역 검색'], screens: ['지출 현황', '내역 입력', '거래 기록'], sample: '점심 식사', done: '확인 완료' },
    { key: 'book', match: /독서|서재|서평|도서|읽은 책|reading|book list/i, name: '작은 서재', noun: '책', field: '책 제목', attr: '저자', type: 'text', audience: ['독서 기록을 시작한 사람', '독서 모임 운영자', '다독가'], features: ['책과 저자 기록', '완독 표시', '서재 검색'], screens: ['나의 서재', '책 등록', '독서 기록'], sample: '일상의 발견', example: '김하늘', done: '완독' },
    { key: 'habit', match: /습관|루틴|운동|체크인|habit|routine|workout/i, name: '오늘의 루틴', noun: '루틴', field: '루틴 이름', attr: '실천 목표', type: 'text', audience: ['습관을 시작한 사람', '매일 운동하는 사람', '혼자 계획하는 직장인'], features: ['루틴 등록', '오늘의 달성 표시', '오늘의 달성률 확인'], screens: ['오늘의 루틴', '새 루틴', '내 루틴'], sample: '아침 스트레칭', example: '10분', done: '오늘 실천' },
    { key: 'study', match: /암기|단어|플래시카드|퀴즈|flashcard|quiz/i, name: '기억 카드', noun: '카드', field: '질문 또는 단어', attr: '정답', type: 'text', audience: ['시험을 준비하는 학생', '외국어 학습자', '스터디 진행자'], features: ['학습 카드 만들기', '정답 펼쳐보기', '암기 완료 표시'], screens: ['학습 카드', '카드 추가', '복습 목록'], sample: 'serendipity', example: '뜻밖의 행운', done: '암기 완료' },
    { key: 'recipe', match: /요리|레시피|식단|냉장고|recipe|meal/i, name: '레시피 북', noun: '레시피', field: '요리 이름', attr: '주요 재료', type: 'text', audience: ['혼자 요리하는 사람', '식단을 계획하는 가족', '요리를 배우는 초보자'], features: ['재료와 조리법 저장', '재료로 검색', '즐겨찾기'], screens: ['레시피 모음', '레시피 등록', '나의 레시피'], sample: '토마토 샐러드', example: '토마토, 바질', done: '즐겨찾기' },
    { key: 'portfolio', match: /포트폴리오|작품|전시|portfolio|gallery/i, name: '나의 작업실', noun: '작품', field: '작품 제목', attr: '작업 분야', type: 'text', audience: ['작업을 소개하는 창작자', '작품을 찾는 의뢰인', '전시를 준비하는 기획자'], features: ['작품 소개 등록', '대표 작품 선택', '분야별 검색'], screens: ['작품 모음', '작품 등록', '작업 기록'], sample: '빛의 기록', example: '사진', done: '대표 작품' },
    { key: 'travel', match: /여행|여정|관광|trip|travel/i, name: '여행 수첩', noun: '일정', field: '방문할 장소', attr: '방문 날짜', type: 'date', audience: ['여행을 준비하는 개인', '동행 일정 담당자', '지역 가이드'], features: ['날짜별 일정 작성', '방문한 장소 표시', '일정 검색'], screens: ['여행 일정', '장소 등록', '방문 기록'], sample: '해변 산책', done: '방문 완료' },
    { key: 'task', match: /할 일|할일|프로젝트|작업|팀|체크리스트|todo|task|study|스터디/i, name: '작은 보드', noun: '할 일', field: '할 일 제목', attr: '마감일', type: 'date', audience: ['혼자 일하는 사람', '팀 리더', '협업하는 동료'], features: ['할 일 작성', '마감일 확인', '완료 처리'], screens: ['진행 현황', '할 일 추가', '업무 목록'], sample: '첫 번째 목표 정하기', done: '완료' },
    { key: 'general', name: '나의 기록장', noun: '기록', field: '제목', attr: '분류', type: 'text', audience: ['처음 사용하는 개인', '운영 담당자', '자주 이용하는 사용자'], features: ['기록 작성', '키워드 검색', '중요 항목 표시'], screens: ['전체 현황', '새 기록', '기록 목록'], sample: '첫 번째 아이디어', example: '아이디어', done: '중요' }
  ];
  const profile = project => profiles.find(item => item.match?.test(text(project?.brief, 16000))) || profiles.at(-1);
  function titleFor(brief, type) {
    const quoted = brief.match(/["“‘「『]([^"”’」』]{2,35})["”’」』]/);
    if (quoted) return quoted[1];
    return type.key === 'general' ? (brief.split(/[.!?\n]/)[0].replace(/\s*(만들어\s*줘|만들어주세요|만들고\s*싶어).*$/, '').slice(0, 28) || type.name) : type.name;
  }
  function createProject(brief, mode, target = 'web') {
    const request = text(brief, 16000);
    const kind = profile({ brief: request });
    const id = globalThis.crypto?.randomUUID?.() || ('p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,10));
    return { id, name: titleFor(request, kind), brief: request, mode: mode === 'guided' ? 'guided' : 'auto', colorMode: mode === 'guided' ? 'neutral' : 'topic', paletteVersion: 2, target: Object.hasOwn(platforms, target) ? target : 'web', stage: 0, answers: {}, designKit: 'auto', designIndex: mode === 'guided' ? flowDesignId : 0, designBatch: 0, createdAt: new Date().toISOString() };
  }
  function questions(project) {
    const kind = profile(project);
    const supplied = project.generatedQuestions || project.generatedSpec?.questions;
    if (Array.isArray(supplied)) {
      if (supplied.length === 0) return [];
      const normalized = supplied.map((q, i) => ({
        id: text(q?.id, 64) || 'q' + i, label: text(q?.label || q?.question, 220), options: list(q?.options, 6)
      })).filter(q => /^[a-zA-Z][\w-]*$/.test(q.id) && !['constructor','prototype','__proto__'].includes(q.id) && q.label && q.options.length);
      if (normalized.length) return normalized.slice(0, 6);
    }
    return [
      { id: 'audience', label: '누가 이 서비스를 가장 자주 사용하나요?', options: kind.audience.slice() },
      { id: 'priority', label: kind.noun + ' 관련 기능 중 무엇이 가장 중요한가요?', options: kind.features.slice() },
      { id: 'layout', label: '첫 화면에서 어디부터 시작하면 좋을까요?', options: ['전체 현황 먼저', '바로 입력하기', '목록 먼저'] }
    ];
  }
  function spec(project) {
    const kind = profile(project);
    const generated = project.generatedSpec || {};
    const answers = project.answers || {};
    const selected = text(answers.priority);
    const detailed=Array.isArray(generated.featureDetails)&&generated.featureDetails.length>0;
    const keepNames=raw=>detailed&&Array.isArray(raw)?raw.slice(0,20).map(name=>text(name,500)).filter(Boolean):list(raw);
    const features = keepNames(generated.features);
    const screens = keepNames(generated.screens);
    const userFlow = Array.isArray(generated.userFlow) ? generated.userFlow.slice(0, 6).map(step => ({
      screen: text(step?.screen, 500), action: text(step?.action, 200),
      ...(['item','button','field','none'].includes(step?.trigger?.kind)&&typeof step.trigger.label==='string'
        ?{trigger:{kind:step.trigger.kind,label:text(step.trigger.label,90)}}:{})
    })) : [];
    return { name: text(generated.name, 80) || text(project.name, 80) || kind.name,
      audience: text(answers.audience) || text(generated.audience) || kind.audience[0],
      features: [...new Set([selected, ...(features.length ? features : kind.features)].filter(Boolean))],
      screens: screens.length ? screens : kind.screens.slice(),
      ...(Array.isArray(generated.visualAssets)?{visualAssets:generated.visualAssets}:{}),
      ...(generated.sampleData?{sampleData:generated.sampleData}:{}),
      ...(generated.mobileJourney?{mobileJourney:generated.mobileJourney}:{}),
      ...(detailed?{featureDetails:generated.featureDetails,dataSources:Array.isArray(generated.dataSources)?generated.dataSources:[]}:{}),
      ...(userFlow.length >= 2 && userFlow.every(step => screens.includes(step.screen) && step.action) ? {userFlow} : {}),
      description: text(generated.description, 1200) || text(project.brief, 1200) };
  }
  // One type family for every candidate: the Apple system face first, then the closest face each platform ships.
  const appFont='-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, SF Pro Text, Pretendard, Noto Sans KR, Malgun Gothic, system-ui, sans-serif';
  const art = [
    ['스튜디오', '#254e45', '#eff4ee', '#b9dd9e', appFont, '유연한 카드', 'grid', 18, 24],
    ['에디토리얼', '#642e31', '#faf4ed', '#edc8a5', appFont, '활자 중심', 'editorial', 4, 28],
    ['인덱스', '#293d66', '#edf2f9', '#b5caf1', appFont, '정렬된 목록', 'index', 0, 20],
    ['모노', '#292831', '#f7f6f4', '#e0d66e', appFont, '고대비 사이드바', 'sidebar', 8, 24],
    ['플로우', '#584980', '#f4f1fa', '#cebbeb', appFont, '중앙 집중', 'focus', 28, 32],
    ['코발트', '#203b84', '#f2f5ff', '#b6caff', appFont, '양단 편집', 'editorial', 2, 32],
    ['포레스트', '#214b36', '#eff7ee', '#b4ddb4', appFont, '목차와 본문', 'sidebar', 12, 24],
    ['테라코타', '#743e2d', '#fff4ed', '#efb791', appFont, '여백이 넓은 카드', 'grid', 24, 28],
    ['블루프린트', '#1b4e69', '#edf7fa', '#a4d8e6', appFont, '집중형 패널', 'focus', 6, 24],
    ['로즈', '#763654', '#fbf1f4', '#f1c0d1', appFont, '촘촘한 목록', 'index', 0, 16]
  ];
  const layoutNames=['스튜디오','에디토리얼','인덱스','모노','플로우','칼럼','목차','갤러리','도면','목록'];
  const flowDesignId=art.findIndex(row=>row[6]==='focus');
  const palettes=[
    {id:'mint',ko:'차콜 · 민트',en:'Charcoal & mint',colors:['#202b2a','#f3f7f5','#85dbc0']},
    {id:'cobalt',ko:'네이비 · 스카이',en:'Navy & sky',colors:['#21395d','#f2f6fc','#91b9f1']},
    {id:'apricot',ko:'코코아 · 살구',en:'Cocoa & apricot',colors:['#53392e','#fff8ec','#f3b476']},
    {id:'lilac',ko:'플럼 · 라일락',en:'Plum & lilac',colors:['#493456','#f8f4fc','#c9ace8']},
    {id:'coral',ko:'벽돌 · 코랄',en:'Brick & coral',colors:['#66392f','#fff4ed','#ee9c86']},
    {id:'sage',ko:'포레스트 · 세이지',en:'Forest & sage',colors:['#28473c','#f2f6ec','#accb9c']},
    {id:'lemon',ko:'올리브 · 레몬',en:'Olive & lemon',colors:['#393e2a','#faf8ed','#e8d574']},
    {id:'rose',ko:'와인 · 로즈',en:'Wine & rose',colors:['#582e43','#fff5f8','#e9afc8']}
  ];
  const neutralColors=Object.freeze(['#1d1d1d','#fafafa','#525252']);
  const validKey=value=>typeof value==='string' && /^#[\da-f]{6}$/i.test(value);
  // Offline choices for the first preview and for launchers that predate planner color recommendations.
  const topicColors=[
    [/가계부|장부|지출|예산|금융|투자|정산|\b(?:financ\w*|budget\w*|expenses?|ledger)\b/gi,'#3767ac','금융 · 잉크 블루','Finance · ink blue'],
    [/커피|카페|원두|\b(?:coffee|caf[eé]|espresso)\b/gi,'#946345','커피 · 로스트 브라운','Coffee · roast brown'],
    [/요리|식당|식단|레시피|음식|맛집|베이킹|\b(?:food|recipes?|cooking|restaurants?|bakery)\b/gi,'#c45237','음식 · 파프리카','Food · paprika'],
    [/여행|휴가|관광|여정|숙소|항공|\b(?:trips?|travel\w*|hotels?|vacations?)\b/gi,'#287caf','여행 · 오션 블루','Travel · ocean blue'],
    [/독서|서재|책방|도서|서평|책장|\b(?:books?|reading|library)\b/gi,'#9c662e','독서 · 앰버','Reading · amber'],
    [/친구|만남|소개팅|채팅|메신저|커뮤니티|\b(?:friends?|dating|social|chat|messenger|community)\b/gi,'#b14b76','소셜 · 베리','Social · berry'],
    [/식물|정원|화분|원예|환경|텃밭|자연|\b(?:plants?|garden\w*|ecology|nature)\b/gi,'#427951','자연 · 리프 그린','Nature · leaf green'],
    [/운동|러닝|헬스장|스포츠|피트니스|\b(?:fitness|running|sports?|workouts?|gym)\b/gi,'#c35b21','운동 · 오렌지','Fitness · orange'],
    [/건강|진료|명상|의료|수면|마음챙김|\b(?:health\w*|clinic|wellness|meditation|sleep)\b/gi,'#287982','건강 · 딥 틸','Wellness · deep teal'],
    [/음악|음반|공연|오디오|콘서트|플레이리스트|\b(?:music|audio|concerts?|playlists?)\b/gi,'#8055bc','음악 · 바이올렛','Music · violet'],
    [/교육|학습|강의|퀴즈|단어|공부|\b(?:learning|education|study|quiz|lessons?)\b/gi,'#5365b4','학습 · 아이리스','Learning · iris'],
    [/전시|미술|사진|포트폴리오|\b(?:gallery|portfolio|photography|exhibition)\b/gi,'#986178','창작 · 자두','Creative work · plum']
  ];
  const namedColors=[
    ['흑백|무채색|monochrome|grayscale','#525252'],['검정|검은색|블랙|black','#202020'],['화이트|흰색|하얀색|white','#ffffff'],
    ['초록|녹색|그린|green','#39784e'],['민트|mint','#76cfb3'],['파랑|파란색?|블루|blue','#3668c9'],
    ['남색|네이비|navy','#294567'],['보라|퍼플|purple|violet','#8055bc'],['분홍|핑크|pink','#cc6597'],
    ['빨강|빨간색?|빨간|레드|red','#c64242'],['주황|오렌지|orange','#d36b28'],['노랑|노란색?|옐로우|yellow','#e2b639']
  ];
  const keyHint='(?:키\\s*(?:컬러|색상?)|(?:포인트|메인|강조|브랜드|주)\\s*(?:컬러|색상?)|(?:(?:primary|theme|brand|key|accent)\\s+colou?r|accent))';
  const colorNames=namedColors.map(([pattern])=>pattern).join('|');
  const colorToken='(#[0-9a-f]{6}(?![0-9a-f])|#[0-9a-f]{3}(?![0-9a-f])|'+colorNames+')';
  const afterHint=new RegExp(keyHint+'(?:은|는|를|을|로|으로|\\s+is|\\s+to)?\\s*[:=]?\\s*'+colorToken,'i');
  const beforeHint=new RegExp(colorToken+'(?:색|색상)?(?:을|를|이|가|의|인)?\\s*(?:as\\s+(?:the\\s+)?)?'+keyHint,'i');
  function requestedAccent(brief){
    const matches=afterHint.exec(brief)||beforeHint.exec(brief);
    const hexes=brief.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi)||[];
    const surfaceRole=/배경|바탕색|글자색|글씨색|텍스트\s*색|background|text colou?r|foreground/i;
    const token=matches?.[1]?.toLowerCase() || (hexes.length===1 && !surfaceRole.test(brief)?hexes[0].toLowerCase():'');
    if(!token)return '';
    if(matches && /^\s*(?:은|는|이|가|은색|색은|색)?\s*(?:말고|제외|싫|쓰지|빼|아니)/.test(brief.slice(matches.index+matches[0].length)))return '';
    if(token.startsWith('#'))return token.length===4?'#'+[...token.slice(1)].map(v=>v+v).join(''):token;
    return namedColors.find(([pattern])=>new RegExp('^(?:'+pattern+')$','i').test(token))?.[1]||'';
  }
  function topicPalette(project){
    const brief=text(project?.brief,16000), requested=requestedAccent(brief);
    const suggested=project?.recommendations?.topicKeyColor;
    let accent,ko,en;
    if(requested){accent=requested;ko='요청에 지정한 색';en='Color from your brief';}
    else if(validKey(suggested)){accent=suggested.toLowerCase();ko='기획에서 추천한 색';en='Planner’s suggestion';}
    else{
      let bestScore=0;
      const words=brief.toLowerCase();
      for(const [pattern,color,korean,english] of topicColors){
        const score=new Set(words.match(pattern)).size;
        if(score>bestScore){bestScore=score;accent=color;ko=korean;en=english;}
      }
      if(!accent){accent='#576981';ko='슬레이트 블루';en='Slate blue';}
    }
    // From palette version 2 the ink and the page take the accent's hue (a deep brand colour and a tinted paper)
    // instead of plain black on white, so a finished screen has colour fields to work with.
    if(project?.paletteVersion===2&&validKey(accent))return {colors:mixedColors(accent.slice(1),0),ko,en};
    return {colors:[neutralColors[0],neutralColors[1],accent],ko,en};
  }
  const mixId=/^mix:([0-9a-f]{6}):(\d{1,7})$/;
  function tint(hue,saturation,lightness){
    const channel=n=>{
      const k=(n+(hue+720)%360/30)%12;
      const v=lightness-saturation*Math.min(lightness,1-lightness)*Math.max(-1,Math.min(k-3,9-k,1));
      return Math.round(255*v).toString(16).padStart(2,'0');
    };
    return '#'+channel(0)+channel(8)+channel(4);
  }
  function mixedColors(hex,index){
    const [r,g,b]=hex.match(/../g).map(v=>parseInt(v,16)/255);
    const max=Math.max(r,g,b),delta=max-Math.min(r,g,b);
    const hue=delta===0?0:60*(max===r?(g-b)/delta:max===g?(b-r)/delta+2:(r-g)/delta+4);
    const style=index%4, round=Math.floor(index/4);
    const offset=[0,180,-32,46][style] + ((round*137.508)%360);
    const angle=hue+offset;
    const brand=tint(angle,(delta<.07?.12:.31)+.045*(round%4),.19+.018*style);
    const paper=tint(angle+[0,-18,34,-52][style],.25+.12*style,.97-.005*((round+style)%4));
    return [brand,paper,'#'+hex];
  }
  function resolvePalette(paletteId,defaults,keyColor){
    const preset=palettes.find(item=>item.id===paletteId);
    const mix=mixId.exec(paletteId||'');
    const colors=mix?mixedColors(mix[1],Number(mix[2])):(preset?.colors||defaults).slice();
    if(validKey(keyColor))colors[2]=keyColor.toLowerCase();
    return colors;
  }
  function designAt(project, id) {
    const row = art[id % art.length];
    const mix = Math.floor(id / art.length);
    const colorRow = art[(id + mix) % art.length];
    const position = id % 5;
    const groupStart = id % art.length - position;
    const formIndex = groupStart + (position + Math.floor(mix / art.length)) % 5;
    const formRow = art[formIndex];
    const gap = row[8] + 4 * (mix % 3);
    const mode=['neutral','topic','custom'].includes(project.colorMode)?project.colorMode:null;
    const defaults=mode==='topic'?topicPalette(project).colors:mode?neutralColors:colorRow.slice(1,4);
    const colors = resolvePalette(project.colorPalette,defaults,project.keyColor);
    const name=mode?layoutNames[formIndex]+(mix?' '+(mix+1):''):row[0]+(mix?' · '+colorRow[0]+' '+(mix+1):'');
    const design = { id, name, colors, font: formRow[4], style: formRow[5], layout: formRow[6], tokens: { keyline: 4, gap, radius: row[7], columns: formRow[6] === 'focus' ? 1 : 2 } };
    if(mode)design.colorMode=(validKey(project.keyColor)||project.colorPalette)?'custom':mode;
    const font=globalThis.OfficeProjectFonts?.get(project.fontId);
    if(font){design.font=globalThis.OfficeProjectFonts.stack(font);design.fontId=font.id;}
    if (project.designKit) {
      design.kitId = globalThis.OfficeDesignLibrary.select(project.target, id, project.designKit);
      if(globalThis.OfficeDesignLibrary.mobileProfile(project.target))design.platform=project.target;
      design.galleryId = globalThis.OfficeGalleryReferences.select(project).id;
      // Keep an already approved automatic choice in sync with its stored result.
      if(project.designKit==='auto' && id===project.designIndex && project.stage>=4 && typeof project.generatedHtml==='string'){
        const head=project.generatedHtml.split(/<\/head\s*>/i,1)[0];
        const installed=head.match(/<style data-mo-kit="([\w-]+)">/i)?.[1];
        const reference=head.match(/<style data-mo-gallery="([\w-]+)">/i)?.[1];
        if(globalThis.OfficeDesignLibrary.get(installed))design.kitId=installed;
        if(!project.galleryReference && globalThis.OfficeGalleryReferences.get(reference))design.galleryId=reference;
      }
    }
    return design;
  }
  function designs(project, batch = project.designBatch || 0) {
    const start = Math.max(0, Math.min(10000000, Math.floor(Number(batch)) || 0)) * 5;
    return Array.from({ length: 5 }, (_, i) => designAt(project, start + i));
  }
  // Presentation order is separate from stored IDs and the planner's five numbered slots.
  function designCandidates(project,batch) {
    return designs(project,batch).sort((a,b)=>Number(b.layout==='focus')-Number(a.layout==='focus'));
  }
  function chosenDesign(project) {
    const fallback=project.mode==='guided' && project.stage<=3 ? flowDesignId : 0;
    const id=Math.floor(Number(project.designIndex??fallback))||0;
    return designAt(project,Math.max(0,Math.min(50000004,id)));
  }
  function applyProjectKit(project, html) {
    if (!html) return html;
    let styled=html;
    if(project.designKit){
      const design=chosenDesign(project);
      styled=globalThis.OfficeDesignLibrary.apply(html,design.kitId,design);
      styled=globalThis.OfficeGalleryReferences.apply(styled,design.galleryId);
    }
    const components=globalThis.OfficeScreenComponents;
    return components?components.apply(styled,components.plan({...project,spec:spec(project)})):styled;
  }
  function accentInk(hex) {
    const channels = hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=> v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
    return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722 > 0.179 ? '#000000' : '#ffffff';
  }
  function wireLayout(project) {
    const raw = String(project.wireLayout ?? '').toLowerCase();
    if (/^(1)$|side|사이드/.test(raw)) return 'side-nav';
    if (/^(2)$|card|카드/.test(raw)) return 'card-nav';
    return 'top-nav';
  }
  function firstSection(project) {
    const raw = String(project.answers?.layout ?? project.wireLayout ?? '').toLowerCase();
    if (/input|form|entry|compose|입력|등록/.test(raw)) return 'entry';
    if (/list|목록/.test(raw)) return 'list';
    return 'overview';
  }
  const sourcePolicy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'";

  // This function is serialized as the self-contained app's runtime.
  function runApp() {
    const data = JSON.parse(document.querySelector('#app-data').textContent);
    const kind = data.kind;
    const byId = id => document.getElementById(id);
    const node = (tag, content, cls) => {
      const element = document.createElement(tag);
      if (content !== undefined) element.textContent = content;
      if (cls) element.className = cls;
      return element;
    };
    const today = () => {
      const date = new Date();
      return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    };
    const active = item => kind.key === 'habit' ? item.stamp === today() : item.done;
    const exampleAttr = kind.type === 'number' ? '9500' : kind.type === 'date' ? today() : kind.type === 'datetime-local' ? today() + 'T10:00' : kind.example || '';
    const seed = [{ id: 'sample', title: kind.sample, attr: exampleAttr, memo: '', done: false }];
    let entries = seed;
    let filter = 'all';
    const storageKey = 'little-office.app.' + data.id;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved)) entries = saved.filter(item => item && typeof item.title === 'string' && typeof item.attr === 'string' && typeof item.id === 'string').slice(0, 5000);
    } catch { byId('storage').textContent = '현재 창에서 기록할 수 있습니다.'; }
    function save(message) {
      try { localStorage.setItem(storageKey, JSON.stringify(entries)); }
      catch { byId('storage').textContent = '이 브라우저에서는 창을 닫으면 기록이 사라집니다.'; }
      byId('notice').textContent = message;
      display();
    }
    function display() {
      const fulfilled = entries.filter(active).length;
      const terms = byId('search').value.trim().toLocaleLowerCase();
      const visible = entries.filter(item => (!terms || [item.title, item.attr, item.memo].join(' ').toLocaleLowerCase().includes(terms)) && (filter === 'all' || active(item)));
      if (['date', 'datetime-local'].includes(kind.type)) visible.sort((a,b) => a.attr.localeCompare(b.attr));
      byId('total').textContent = String(entries.length);
      byId('metric').textContent = kind.key === 'budget' ? entries.reduce((sum, item) => sum + Number(item.attr || 0), 0).toLocaleString('ko-KR') + '원' : kind.key === 'habit' ? (entries.length ? Math.round(100 * fulfilled / entries.length) : 0) + '%' : String(fulfilled);
      const container = byId('records');
      container.replaceChildren();
      if (!visible.length) container.append(node('p', terms || filter !== 'all' ? '조건에 맞는 항목이 없습니다.' : '첫 기록을 추가해 주세요.', 'empty'));
      for (const item of visible) {
        const card = node('article');
        const details = node('div');
        details.append(node('h3', item.title));
        if (kind.key === 'study') {
          const disclosure = node('details');
          disclosure.append(node('summary', '정답 보기'), node('p', item.attr));
          details.append(disclosure);
        } else details.append(node('p', kind.type === 'number' ? Number(item.attr).toLocaleString('ko-KR') + '원' : item.attr.replace('T', ' ')));
        if (item.memo) details.append(node('p', item.memo));
        if (item.id === 'sample') details.append(node('small', '예시 기록'));
        const actions = node('div', undefined, 'row-actions');
        const button = node('button', kind.done);
        button.type = 'button'; button.setAttribute('aria-pressed', String(Boolean(active(item))));
        button.addEventListener('click', () => {
          if (kind.key === 'habit') item.stamp = active(item) ? '' : today();
          else item.done = !item.done;
          save('표시를 변경했습니다.');
        });
        const remove = node('button', '삭제', 'quiet');
        remove.type = 'button'; remove.setAttribute('aria-label', item.title + ' 삭제');
        remove.addEventListener('click', () => { entries = entries.filter(other => other.id !== item.id); save('기록을 삭제했습니다.'); });
        actions.append(button, remove); card.append(details, actions); container.append(card);
      }
      for (const control of document.querySelectorAll('[data-filter]')) control.setAttribute('aria-pressed', String(filter === control.dataset.filter));
    }
    byId('entry-form').addEventListener('submit', event => {
      event.preventDefault();
      const title = byId('title-input').value.trim(), attr = byId('attr').value.trim();
      if (!title || !attr) { byId('notice').textContent = '제목과 필수 항목을 입력해 주세요.'; return; }
      if (kind.key === 'booking' && entries.some(item => item.attr === attr)) { byId('notice').textContent = '같은 시간에 등록된 예약이 있습니다.'; return; }
      if (entries.length >= 5000) { byId('notice').textContent = '최대 기록 수에 도달했습니다.'; return; }
      const id = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
      entries.unshift({ id, title, attr, memo: byId('memo').value.trim(), done: false });
      byId('entry-form').reset(); filter = 'all'; byId('search').value = ''; save('새 기록을 저장했습니다.');
    });
    byId('search').addEventListener('input', display);
    for (const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click', () => { filter = button.dataset.filter; display(); });
    display();
  }

  function localHtml(project) {
    if (!text(project?.brief, 16000)) return '';
    const kind = profile(project), concept = spec(project), design = chosenDesign(project);
    const [brand, paper, accent] = design.colors;
    const names = [...concept.screens, ...kind.screens];
    const data = { kind, id: project.id || 'draft' };
    const kit = cls => design.kitId ? ' class="' + cls + '"' : '';
    const icon = name => design.kitId ? '<span data-mo-icon="' + name + '"></span> ' : '';
    const sections = {
      overview: `<section id="overview"${kit('mo-card mo-ref-summary')}><h2>${escape(names[0])}</h2><div class="stats${design.galleryId ? ' mo-ref-grid' : ''}"><div${kit('mo-ref-item mo-ref-content')}><span>전체 ${escape(kind.noun)}</span><strong id="total">0</strong></div><div${kit('mo-ref-item mo-ref-content')}><span>${escape(kind.key === 'budget' ? '지출 합계' : kind.key === 'habit' ? '오늘 달성률' : kind.done)}</span><strong id="metric">0</strong></div></div></section>`,
      entry: `<section id="entry"${kit('mo-card')}><h2>${escape(names[1])}</h2><form id="entry-form"><label for="title-input">${escape(kind.field)}</label><input id="title-input"${kit('mo-field')} maxlength="100" required><label for="attr">${escape(kind.attr)}</label><input id="attr"${kit('mo-field')} type="${kind.type}" ${kind.type === 'number' ? 'min="1" max="100000000000" step="1"' : 'maxlength="240"'} required><label for="memo">${kind.key === 'recipe' ? '조리법' : '메모'}</label><textarea id="memo"${kit('mo-field')} maxlength="1200" rows="2"></textarea><button class="primary${design.kitId ? ' mo-button' : ''}" type="submit">${icon('plus')}저장하기</button></form></section>`,
      list: `<section id="list"${kit('mo-card')}><h2>${escape(names[2])}</h2><label for="search">${icon('search')}기록 검색</label><input id="search"${kit('mo-field')} type="search" placeholder="검색어 입력"><div class="filters${design.galleryId ? ' mo-ref-toolbar' : ''}"><button data-filter="all" type="button"${kit('mo-chip')}>전체</button><button data-filter="marked" type="button"${kit('mo-chip')}>${escape(kind.done)}</button></div><div id="records"${kit('mo-list mo-ref-row')}></div></section>`
    };
    const first = firstSection(project), order = [first, ...['overview','entry','list'].filter(key => key !== first)];
    const nav = { overview: names[0], entry: names[1], list: names[2] };
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(concept.name)}</title><style>
    :root{--brand:${brand};--paper:${paper};--accent:${accent};--ink:${design.colorMode?'#242424':'#202523'};--line:${design.colorMode?'#c9c9c9':'#c8cfca'};--keyline:4px;--gap:${design.tokens.gap}px;--radius:${design.tokens.radius}px;font-family:${design.font};color:var(--ink);background:var(--paper)}
    *{box-sizing:border-box}body{margin:0;min-width:0;line-height:1.6;overflow-wrap:anywhere}header,main,footer{width:min(1040px,calc(100% - 2rem));margin:auto}header{padding:clamp(32px,7vw,84px) 0 var(--gap);border-bottom:2px solid var(--brand)}h1,h2,h3,p{margin:0}h1{font-size:clamp(2.25rem,7vw,4.5rem);color:var(--brand);line-height:1.16;letter-spacing:-.05em}header p{margin:12px 0 20px}nav,.filters,.row-actions{display:flex;gap:8px;flex-wrap:wrap}a{color:var(--brand);text-underline-offset:4px}nav a{margin-right:12px}main{padding:var(--gap) 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap);align-items:start}section{border:1px solid var(--line);border-radius:var(--radius);padding:var(--gap);background:#fff}h2{font-size:1.45rem;color:var(--brand);margin-bottom:16px}h3{font-size:1.1rem}input,textarea,button{font:inherit}input,textarea{width:100%;padding:9px 12px;border:1px solid ${design.colorMode?'#808080':'#7a847e'};border-radius:6px;background:white;color:var(--ink)}label{display:block;margin:8px 0 4px}.filters,.primary{margin:12px 0}.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.stats div{padding:16px;background:var(--paper);border-radius:var(--radius)}.stats strong{display:block;font-size:2rem;line-height:1.2;color:var(--brand)}button{border:1px solid var(--brand);border-radius:8px;padding:6px 13px;cursor:pointer;background:white;color:var(--brand)}button.primary,button[aria-pressed=true]{background:${design.colorMode?'var(--accent)':'var(--brand)'};color:${design.colorMode?accentInk(accent):'white'}}.primary{min-height:var(--mo-platform-touch,44px)}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--brand);outline-offset:3px}article{display:flex;align-items:start;justify-content:space-between;flex-wrap:wrap;gap:12px;border-top:1px solid var(--line);padding:16px 0}article p{white-space:pre-wrap}.quiet{border-color:transparent}.empty{padding:12px 0;color:${design.colorMode?'#595959':'#505b55'}}small,footer{color:${design.colorMode?'#505050':'#46514b'}}.notice{min-height:1.6em}footer{padding:0 0 30px}
    body.editorial header{border-top:12px solid var(--brand)}body.editorial section{border-width:0 0 2px}body.index section{border-width:1px 0 0;background:transparent}body.index .stats div{background:var(--accent)}body.focus header,body.focus main,body.focus footer{max-width:700px}body.focus header{text-align:center}body.focus nav{justify-content:center}body.sidebar header{padding-left:20px;border-left:12px solid var(--brand)}body.grid [data-mo-region=lead] section{border-top:6px solid var(--brand)}
    @media(max-width:680px){.stats strong{font-size:1.6rem}header,main,footer{width:calc(100% - 1.5rem)}section{padding:16px}.row-actions button{min-height:var(--mo-platform-touch,42px)}}
    body.card-nav nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr))}body.card-nav nav a{display:block;background:var(--accent);color:${accentInk(accent)};padding:12px 16px;border-radius:var(--radius);margin:0}body.card-nav #records{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px}body.card-nav article{padding:12px;background:var(--paper);border-radius:var(--radius)}body.index .stats div,body.index .stats strong{color:${accentInk(accent)}}.stats div{border-inline-start:4px solid var(--accent)}button.primary{border-bottom:4px solid var(--accent)}
    @media(min-width:850px){body.side-nav{display:grid;margin:auto;width:min(1280px,100%);grid-template-columns:minmax(210px,1fr) minmax(0,3fr);gap:var(--gap);padding:var(--gap)}body.side-nav header{align-self:start;position:sticky;top:var(--gap);border-bottom:0;border-right:1px solid var(--line);padding:12px}.side-nav header h1{font-size:2rem}.side-nav nav{display:grid;justify-content:start}.side-nav main{width:100%;padding:0}.side-nav footer{grid-column:2}}
    ${globalThis.OfficeDesignLibrary?.compositionCSS(design.layout,design.tokens.gap)||''}</style></head><body class="${design.layout} ${wireLayout(project)}"><header><h1${kit('mo-ref-heading')}>${escape(concept.name)}</h1><p${kit('mo-ref-measure')}>${escape(concept.audience)} · ${escape(concept.features[0])}</p><nav aria-label="주요 화면">${order.map(key=>`<a href="#${key}">${escape(nav[key])}</a>`).join('')}</nav></header><main data-mo-composition="${design.layout}"><div data-mo-region="lead">${sections[first]}</div><div data-mo-region="collection">${order.slice(1).map(key=>sections[key]).join('')}</div></main><footer><p class="notice" id="notice" role="status"></p><small id="storage">기록은 이 브라우저에 저장됩니다.</small></footer><script id="app-data" type="application/json">${encodeData(data)}</script><script>(${runApp.toString()})();</script></body></html>`;
  }

  function rawSource(project) {
    const html=typeof project?.generatedHtml==='string'?project.generatedHtml:applyProjectKit(project,localHtml(project));
    const mapped=globalThis.OfficeMaps?.prepare(html,project)??html;
    const prototype=project.stage<3||project.stage===3&&project.generatedHtml&&project.generatedHtml===project.prototypeHtml;
    if(project.visualAssetsVersion===1&&!prototype)
      return globalThis.OfficeVisualAssets?.decorate(mapped,project.generatedSpec?.visualAssets,project.visualAssetFiles)??mapped;
    const asset=project.designImages?.[prototype?'wireframe':'design'];
    if(asset?.screen&&project.generatedSpec?.screens?.length&&asset.screen!==project.generatedSpec.screens[0])return mapped;
    return globalThis.OfficeDesignImages?.decorate(mapped,asset)??mapped;
  }
  function renderArtifact(project,fontAsset) {
    const raw = rawSource(project);
    const source = globalThis.OfficeProjectFonts?.decorate(raw,project.fontId,fontAsset)??raw;
    if (!source || !/<head(?:\s[^>]*)?>/i.test(source)) return '';
    const policy = `<meta http-equiv="Content-Security-Policy" content="${globalThis.OfficeMaps?.policy(sourcePolicy,source)||sourcePolicy}">`;
    return source.replace(/<head(?:\s[^>]*)?>/i, opening => opening + policy);
  }

  function check(label, ok, detail, severity = 'note') { return { label, ok: Boolean(ok), detail, severity }; }
  function sourceSignature(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return value.length + '-' + (hash >>> 0).toString(16);
  }
  function normalizeCases(cases) {
    if (cases == null) return { cases: [] };
    if (!Array.isArray(cases) || cases.length > 9) return { cases: [], error: '기능 시나리오는 최대 아홉 개의 배열이어야 합니다.' };
    const normalized = [];
    // Scenarios that name the feature they prove come from a build made for the strict self-check.
    const strict = cases.some(candidate => typeof candidate?.feature === 'string');
    for (const candidate of cases) {
      const label = text(candidate?.label,120);
      if (!label || !Array.isArray(candidate.steps) || !candidate.steps.length || candidate.steps.length > 10) return { cases: [], error: '각 시나리오에는 제목과 1~10개의 단계가 필요합니다.' };
      const steps = [];
      let acted = false, verified = false;
      for (const [index,step] of candidate.steps.entries()) {
        const op = step?.action, selector = text(step?.selector,300);
        if (!['fill','click','change','assertText','assertValue','assertPresent'].includes(op) || !selector || step.selector.length > 300 || (step.value != null && (typeof step.value !== 'string' || step.value.length > 600))) return { cases: [], error: label + ' ' + (index+1) + '단계의 조작, 대상 또는 값이 유효하지 않습니다.' };
        const value = step.value ?? '';
        if (op === 'assertText' && !value.trim()) return { cases: [], error: label + '의 화면 텍스트 검증에는 기대 문구가 필요합니다.' };
        if (op.startsWith('assert')) { if (acted) verified = true; }
        else acted = true;
        steps.push({ action:op,selector,value });
      }
      if (!verified) return { cases: [], error: label + '에 조작 후 결과를 확인하는 검증 단계를 추가하세요.' };
      normalized.push(strict ? { feature:text(candidate.feature,140),label,steps } : { label,steps });
    }
    return strict ? { cases: normalized, strict: true } : { cases: normalized };
  }
  function needsMobileReview(project) {
    return project.mobileReviewVersion === 1 && ['ios','android'].includes(project.target);
  }
  function acceptancePlan(project) {
    const cases = globalThis.OfficeMaps?.acceptance(project.generatedHtml,project.acceptanceTests) ?? project.acceptanceTests;
    const plan = normalizeCases(typeof project.generatedHtml === 'string' ? cases : []);
    if (!needsMobileReview(project) || plan.error) return plan;
    const journey = normalizeCases([project.generatedSpec?.mobileJourney]);
    const planned = journey.cases[0];
    if (!planned || !['assertText','assertValue'].includes(planned.steps.at(-1).action)) {
      return {...plan,error:'기획한 휴대폰 동선에는 조작 순서와 마지막 화면에서 확인할 문구나 값이 필요합니다.'};
    }
    // These inputs are part of the cached receipt, including the two viewports used by the preview.
    const devices = [project.target,project.target === 'ios' ? 'android' : 'ios'].map(target => {
      const model = globalThis.OfficeBoard?.deviceModel?.(target);
      return model && {target,device:model.label,width:model.screenWidth,height:model.screenHeight};
    });
    if (devices.some(device => !device)) return {...plan,error:'휴대폰 미리보기를 불러온 뒤 다시 검수해 주세요.'};
    const features = (project.generatedSpec?.featureDetails || []).map(detail => detail.name).filter(name => typeof name === 'string' && name);
    return {...plan,mobileReviewVersion:1,journey:planned,devices,features};
  }
  function reviewSignature(source,plan,composition,samples) {
    const original='viewport-v2/' + sourceSignature(source) + '/' + sourceSignature(JSON.stringify(plan))+
      (samples?'/sample-data-v1/'+sourceSignature(JSON.stringify(samples)):'');
    return composition?original+'/composition-v1/'+composition.id+'/'+composition.layout:original;
  }
  function inspect(source) {
    const scripts = [], styles = [];
    const elements = source.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/(<script\b[^>]*>)([\s\S]*?)<\/script\s*>/gi, (_, tag, code) => {
        if (!/\btype\s*=\s*["'](?:application\/json|application\/ld\+json)["']/i.test(tag)) scripts.push(code);
        return tag + '</script>';
      }).replace(/(<style\b[^>]*>)([\s\S]*?)<\/style\s*>/gi, (_, tag, css) => { styles.push(css); return tag + '</style>'; });
    return { markup: elements, code: scripts.join('\n'), css: styles.join('\n') };
  }
  function checks(project, includeRuntime = true) {
    const raw = rawSource(project), source = renderArtifact(project);
    const { markup, code, css } = inspect(raw);
    const complete = source && /<!doctype\s+html\b/i.test(markup) && /<body\b/i.test(markup) && /<\/html\s*>/i.test(markup) && /<(?:h[1-6]|p|div|main|section|canvas|form|article)\b/i.test(markup);
    if (!complete) return [check('사용 가능한 HTML', false, '문서 구조와 표시할 본문이 있는 최종 HTML이 필요합니다.', 'block')];
    const viewport = /<meta\b(?=[^>]*\bname\s*=\s*["']?viewport\b)(?=[^>]*width\s*=\s*device-width)[^>]*>/i.test(markup);
    const documentTitle = /<title\b[^>]*>\s*[^<\s][^<]*<\/title\s*>/i.test(markup);
    const outbound = /<script\b[^>]*\bsrc\s*=|<(?:iframe|object|embed|base)\b|<meta\b[^>]*http-equiv\s*=\s*["']?refresh\b|\b(?:src|action|href)\s*=\s*["']?\s*javascript:/i.test(markup);
    const dep = /<(?:link\b[^>]*\bhref|(?:img|audio|video|source)\b[^>]*\bsrc)\s*=\s*["']?(?!data:|blob:|#)[^\s"'>]+/i.test(markup) || /@import\s|url\(\s*["']?(?:https?:|\/\/|\.\/)/i.test(css);
    const externalCode = /\b(?:fetch\s*\(|new\s+(?:XMLHttpRequest|WebSocket|EventSource)\s*\()/.test(code);
    const security=globalThis.OfficeArtifactSecurity;
    const sensitive=security?security.redact(raw)!==raw:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-(?:proj-|live_)?[A-Za-z0-9_-]{25,}|gh[pousr]_[A-Za-z0-9]{24,}|AKIA[A-Z0-9]{16})\b/.test(raw);
    const inputs = markup.match(/<(?:input|textarea|select)\b[^>]*>/gi) || [];
    const labels = markup.match(/<label\b/gi) || [];
    const hrefs = markup.match(/\bhref\s*=\s*["']#[^"']+["']/gi) || [];
    const anchorsMissing = hrefs.some(attr => {
      const id = attr.slice(attr.indexOf('#') + 1,-1);
      return !markup.includes('id="'+id+'"') && !markup.includes("id='"+id+"'");
    });
    const entries = [
      check('HTML 문서와 화면 제목', documentTitle, documentTitle ? '완전한 HTML에서 문서 제목과 본문을 확인했습니다.' : '빈 제목이나 누락된 title 요소를 보완하세요.', 'block'),
      check('자체 실행 소스', !outbound && !dep, outbound || dep ? '단일 파일 패키지에서 동작하지 않거나 실행 범위를 벗어나는 스크립트·외부 자원·프레임을 확인하세요.' : '별도 파일을 요청하는 스크립트·스타일시트·이미지 및 자동 이동 선언이 발견되지 않았습니다.', 'block'),
      check('자격증명 노출 패턴', !sensitive, sensitive ? '소스에 비밀키와 유사한 패턴이 있습니다. 값을 제거하고 필요한 비밀은 서버에 구성하세요.' : '제한된 비밀키·토큰 패턴 검사에서 일치한 값이 없습니다.', 'block'),
      check('외부 연결과 데이터', !externalCode, externalCode ? '네트워크 요청 코드가 있습니다. 이 독립 패키지에서는 해당 연결을 차단하므로 서버 연동을 확인해야 합니다.' : '정적 소스 검사에서 fetch, XHR, 웹소켓, 서버 이벤트 사용을 발견하지 않았습니다.', externalCode ? 'block' : 'note'),
      check('모바일 뷰포트', viewport, viewport ? 'viewport에 기기 너비 지정이 있습니다.' : '기기 너비에 맞는 viewport 선언이 필요합니다.', 'block'),
      check('그리드와 디자인 토큰', /(?:display\s*:\s*(?:inline-)?(?:grid|flex)|grid-template)/i.test(css) && /--[a-z][\w-]*\s*:/i.test(css), '내장 CSS에서 레이아웃 선언과 사용자 정의 속성 선언을 대조했습니다.'),
      check('키라인과 반응형 배치', /(?:padding|gap|margin|inset)\s*:/i.test(css) && /@media|clamp\(|auto-fit|auto-fill/i.test(css), '간격 규칙 및 화면 너비에 대응하는 스타일 선언을 검사했습니다.'),
      check('입력과 탐색 회귀', !anchorsMissing && (!inputs.length || labels.length > 0 || /aria-label(?:ledby)?=/i.test(markup)), '문서 내 이동 대상과 입력 레이블 선언을 점검했습니다. 동적으로 생성하는 항목은 실행 확인이 필요합니다.')
    ];
    if(security)entries.push(...security.risks(markup,code));
    if(project.visualAssetsVersion===1&&project.stage>=3&&!(project.stage===3&&project.generatedHtml===project.prototypeHtml)){
      const assets=globalThis.OfficeVisualAssets,slots=project.generatedSpec?.visualAssets,screens=project.generatedSpec?.screens;
      if(!assets?.validSlots(slots,screens))entries.push(check('화면별 이미지 기획',false,'기획 단계에서 화면별 이미지 목록을 확인하세요.','block'));
      else{
        const audit=assets.audit(project.generatedHtml||'',slots,project.visualAssetFiles,screens);
        const issues=[[audit.missingFiles,'이미지 파일 없음'],[audit.missingSlots,'HTML 위치 없음'],[audit.wrongScreen,'기획한 화면에 없음'],[audit.unplanned,'기획 밖의 이미지']];
        const details=issues.filter(([ids])=>ids.length).map(([ids,reason])=>reason+' · '+ids.join(', '));
        entries.push(check('화면별 이미지 연결',!details.length,details.join(' / ')||'기획한 이미지 '+slots.length+'개의 파일과 화면 위치를 확인했습니다.','block'));
      }
    }
    if (project.designKit) {
      const installed=markup.match(/<style\b[^>]*\bdata-mo-kit=["']([\w-]+)["']/i)?.[1];
      const kit=globalThis.OfficeDesignLibrary.get(installed);
      const notices=Object.keys(globalThis.OfficeDesignLibrary.licenses(raw));
      const controls=(markup.match(/<(?:button|input|select|textarea|nav)\b/gi)||[]).length;
      const present=Boolean(kit && notices.some(path=>path==='licenses/'+installed+'-LICENSE.txt'));
      entries.push(check('기본 디자인 리소스',present,present
        ? kit.name+' '+kit.version+'의 기본 스타일과 배포 고지 '+notices.length+'개가 포함됩니다. HTML에 선언된 조작·탐색 요소는 '+controls+'개입니다.'
        : '선택한 기본 디자인 시스템의 스타일과 라이선스가 이 소스에 함께 포함되었는지 확인하세요.'));
    }
    if ((project.stage || 0) >= 3) {
      const selected = chosenDesign(project);
      const lower = css.toLowerCase();
      const present = selected.colors.filter(hex => {
        if (lower.includes(hex.toLowerCase())) return true;
        const rgb = (hex.slice(1).match(/../g) || []).map(pair => parseInt(pair,16)).join('[,\\s]+');
        return new RegExp('rgba?\\(\\s*' + rgb + '(?:\\s*\\)|[,/\\s])','i').test(lower);
      });
      const spacing = new RegExp('(?:^|[^.\\d])' + selected.tokens.gap + 'px\\b','i').test(css);
      entries.push(check('선택한 팔레트와 간격', present.length === selected.colors.length && spacing, selected.name + '의 색상 ' + present.length + '/' + selected.colors.length + '개와 ' + selected.tokens.gap + 'px 간격 ' + (spacing ? '선언을 확인했습니다.' : '값을 직접 확인하지 못했습니다. 변환한 토큰 또는 실제 스타일을 확인하세요.')));
    }
    const samples=project.generatedSpec?.sampleData;
    const needsSamples=project.sampleDataVersion===1||samples!==undefined;
    if(needsSamples&&!globalThis.OfficeSampleData?.valid(samples,project.generatedSpec?.screens))
      entries.push(check('예시 데이터 기획',false,'각 예시 목록에 서로 다른 항목 3개 이상, 관계 목록에는 부모별 하위 항목 2개 이상이 필요합니다.','block'));
    const plan = acceptancePlan(project), review = project.browserReview;
    if (plan.error) entries.push(check('기능 시나리오 형식',false,plan.error,'block'));
    if (includeRuntime) {
      if (review?.fingerprint === reviewSignature(source,plan,project.composition,samples) && Array.isArray(review.checks)){
        entries.push(...review.checks);
        if (plan.devices && !(Array.isArray(review.deviceRuns) && plan.devices.every(device => review.checks.some(row =>
            row.label === '에뮬레이터 · '+device.device && row.severity === 'block') &&
            review.deviceRuns.some(run => run?.target === device.target)))) {
          entries.push(check('모바일 동선 실행',false,'두 휴대폰 화면에서 현재 앱으로 기획 동선을 다시 확인하세요.','block'));
        }
        if(Array.isArray(samples?.collections)&&samples.collections.some(g=>!review.checks.some(c=>c.sampleId===g.id)))
          entries.push(check('예시 목록 실행 검사',false,'현재 기획의 예시 목록을 브라우저에서 확인해 주세요.','block'));
      } else entries.push(check('브라우저 실행 검사',false,'현재 소스와 시나리오 조합의 브라우저 실행 결과가 아직 없습니다.',needsMobileReview(project)||plan.cases.length||project.composition||samples?.collections?.length?'block':'note'));
    }
    if (/로그인|인증|결제|결재|동기화|공유|공동|실시간|이메일|알림|signup|auth|payment|backend|sync|share/i.test(text(project.brief,16000))) {
      entries.push(check('외부 서비스 실제 연결', false, '요청에서 계정 또는 외부 서비스가 필요한 기능을 발견했습니다. 서비스 소유자가 자격 설정과 실제 거래·동기화 결과를 확인해야 합니다.'));
    }
    if (project.target === 'ios' || project.target === 'android') entries.push(check('스토어 제출', false, '기기 테스트, 서명, 스토어 정보와 심사 결과는 개발자 계정에서 확인해야 합니다.'));
    return entries;
  }

  // Runs only inside the temporary sandbox, with a fresh, opaque origin.
  function browserProbe(ticket, local, cases, layout, layoutOnly, inspectMap, componentLabels, referenceGrid, checkAssets, strictFeatures, journeyOnly) {
    if(inspectMap)document.documentElement.setAttribute('data-mo-map-probe','');
    const faults = [];
    // A press can answer without touching the page: a dialog, a timer that updates later, a drawing frame, a copy or a share.
    // The strict self-check counts each of these as a response, so they are noted before the app's own code runs.
    let responses = 0;
    const ownTimer = setTimeout.bind(window);
    if (strictFeatures) {
      const note = (owner,name) => { try { const original = owner[name]; if (typeof original === 'function') owner[name] = function(...args) { responses++; return original.apply(this,args); }; } catch {} };
      for (const name of ['alert','confirm','prompt','print','setTimeout','setInterval','requestAnimationFrame']) note(window,name);
      note(navigator,'share'); if (navigator.clipboard) note(navigator.clipboard,'writeText');
    }
    addEventListener('error', e => { if (e.message) faults.push(String(e.message).slice(0,160)); });
    addEventListener('unhandledrejection', () => faults.push('처리되지 않은 비동기 오류'));
    const wait = ms => new Promise(resolve => ownTimer(resolve,ms));
    const shown = el => el && el.getClientRects().length > 0 && (typeof el.checkVisibility === 'function' ? el.checkVisibility({visibilityProperty:true,opacityProperty:true}) : getComputedStyle(el).visibility !== 'hidden');
    const seenComponents=new Set();
    const measuredLabels=new Set(),measuredGlyphs=new Set(),lowContrast=new Set(),smallGlyphs=new Set();
    const badArtwork=new Set();
    function observeArtwork(){
      if(!checkAssets)return;
      for(const el of document.body.querySelectorAll('*')){
        if(!shown(el)||el.closest('[data-mo-map],svg svg')||el.matches('script,style'))continue;
        if(el.matches('img[data-mo-asset]')){
          if(!el.complete||!el.naturalWidth||!el.alt.trim()||el.currentSrc!==el.getAttribute('src'))badArtwork.add(el.dataset.moAsset+' · 파일 또는 대체 텍스트 확인');
          const box=el.getBoundingClientRect();
          if(el.dataset.moAssetKind==='icon'&&getComputedStyle(el).objectFit==='fill'&&Math.abs(box.width/box.height-1)>.18)
            badArtwork.add(el.dataset.moAsset+' · 아이콘 비율 확인');
          continue;
        }
        const {width,height}=el.getBoundingClientRect();
        if(Math.min(width,height)<47.5)continue;
        const style=getComputedStyle(el);
        const chart=el.closest('[data-mo-data-chart],[data-mo-interactive-canvas]')||el.matches('meter,progress');
        if(chart)continue;
        const label=(el.getAttribute('aria-label')||el.id||el.localName+(el.classList[0]?'.'+el.classList[0]:'')).slice(0,55);
        const artRole=el.matches('[role="img"],.book-cover,.cover-art,.poster-art,[data-cover],[data-mo-slot="visual"]');
        const describesArt=/(?:^|[-_\s])(?:artwork|illustration|avatar|pictogram|thumbnail|poster|icon|mascot)(?:$|[-_\s])/i.test(el.getAttribute('class')||'');
        const graphical=el.getAttribute('aria-hidden')==='true'&&(el.children.length>1||style.clipPath!=='none'||(style.backgroundImage.match(/gradient\(/g)||[]).length>1);
        const cssArt=style.backgroundImage.includes('url(')||(artRole||describesArt||graphical)&&!el.querySelector('img[data-mo-asset],img[data-mo-user-media]');
        const emoji=el.childElementCount===0&&parseFloat(style.fontSize)>=46&&/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s)+$/u.test(el.textContent);
        if(el.matches('svg,canvas')||cssArt||emoji||el.matches('img:not([data-mo-user-media])'))badArtwork.add(label);
      }
    }
    // Restrict contrast measurements to solid, opaque, sRGB surfaces. An image,
    // gradient or transparency cannot be evaluated correctly from one CSS color.
    function solidColor(value){
      const match=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
      return match?match.slice(1).map(Number):null;
    }
    function solidSurface(el){
      let surface;
      for(let parent=el;parent;parent=parent.parentElement){
        const css=getComputedStyle(parent);
        if(css.opacity!=='1'||css.mixBlendMode!=='normal'||css.filter!=='none')return null;
        if(surface)continue;
        if(css.backgroundImage!=='none')return null;
        if(css.backgroundColor==='rgba(0, 0, 0, 0)')continue;
        surface=solidColor(css.backgroundColor);
        if(!surface)return null;
      }
      return surface;
    }
    function luminance(rgb){
      const linear=rgb.map(byte=>{const n=byte/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});
      return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
    }
    function observeArtDirection(){
      if(layoutOnly||!document.head.querySelector('meta[name="mo-art-direction"][content="1"]'))return;
      const media=[...document.querySelectorAll('img,video,canvas')].filter(shown).map(e=>e.getBoundingClientRect());
      for(const el of [...document.querySelectorAll('.mo-chip,label,button:not(:disabled),nav a[href]')].filter(shown).slice(0,80)){
        const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim().slice(0,36);
        if(!text||el.closest('[aria-disabled="true"],:disabled'))continue;
        const css=getComputedStyle(el),ink=solidColor(css.color),bg=solidSurface(el);
        if(!ink||!bg||css.textShadow!=='none')continue;
        const box=el.getBoundingClientRect();
        if(media.some(r=>r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top))continue;
        const size=parseFloat(css.fontSize),minimum=size>=24||(size>=18.67&&parseInt(css.fontWeight)>=700)?3:4.5;
        const a=luminance(ink),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        measuredLabels.add(el);
        if(ratio+.005<minimum)lowContrast.add(text+' '+ratio.toFixed(2)+':1 / '+minimum+':1');
      }
      for(const glyph of document.querySelectorAll('nav [data-mo-icon] svg,[role="tablist"] [data-mo-icon] svg,.mo-app-nav [data-mo-icon] svg')){
        if(!shown(glyph)||!glyph.closest('a,button,[role="tab"]'))continue;
        const {width,height}=glyph.getBoundingClientRect();measuredGlyphs.add(glyph);
        if(Math.min(width,height)+.5<18)smallGlyphs.add((glyph.closest('[data-mo-icon]').getAttribute('data-mo-icon')||'icon')+' '+Math.round(width)+'×'+Math.round(height)+'px');
      }
    }
    function observeComponents(){
      observeArtDirection();
      observeArtwork();
      if(!componentLabels||layoutOnly)return;
      for(const el of document.querySelectorAll('[data-mo-rendered]')){
        const kind=el.dataset.moRendered;
        if(Object.hasOwn(componentLabels,kind)&&shown(el))seenComponents.add(componentLabels[kind]);
      }
    }
    function visibleContent(body) {
      if (!body) return false;
      const nodes = document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
      while (nodes.nextNode()) {
        const node = nodes.currentNode;
        if (!node.textContent.trim() || !shown(node.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (range.getBoundingClientRect().width > 0) return true;
      }
      return [...body.querySelectorAll('canvas,img,svg,input,textarea,select,button,video')].some(shown);
    }
    const compact = value => String(value ?? '').replace(/\s+/g,' ').trim().slice(0,100);
    function observe(el, step) {
      if (!shown(el)) return { ok:false,value:'대상이 화면에 보이지 않음' };
      if (step.action === 'assertText') {
        const seen = (el.innerText ?? el.textContent ?? '').replace(/\s+/g,' ').trim();
        return { ok:seen.includes(step.value.replace(/\s+/g,' ').trim()), value: compact(seen) };
      }
      if (step.action === 'assertValue') {
        const stored = ['checkbox','radio'].includes(el.type) ? String(el.checked) : el.value;
        return {ok:typeof stored === 'string' && stored === step.value,value:el.type === 'password' ? '(가려진 값)' : compact(stored)};
      }
      return {ok:true,value:compact(el.tagName.toLowerCase() + (el.id ? '#'+el.id : '') + ' 표시됨')};
    }
    function interact(el, step) {
      if (el.matches(':disabled,[aria-disabled="true"]')) throw new Error('대상이 비활성 상태입니다.');
      if (journeyOnly) {
        el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const rect = el.getBoundingClientRect();
        const left = Math.max(0,rect.left), right = Math.min(innerWidth,rect.right);
        const top = Math.max(0,rect.top), bottom = Math.min(innerHeight,rect.bottom);
        const reachable = right > left && bottom > top && [.5,.2,.8].some(x =>
          [.5,.2,.8].some(y => el.contains(document.elementFromPoint(left+(right-left)*x,top+(bottom-top)*y))));
        if (!reachable) throw new Error('다른 요소가 가리거나 화면 밖에 있어 누를 수 없습니다.');
      }
      if (step.action === 'click') {
        const link = el.closest('a[href]');
        if ((link && !link.getAttribute('href').trim().startsWith('#')) || el.closest('[download]') || el.matches('input[type=file]') || typeof el.click !== 'function') throw new Error('격리된 앱 내부에서 클릭할 수 있는 요소가 필요합니다.');
        el.click();
        return;
      }
      if (!el.matches('input,textarea,select') || el.readOnly || el.matches('input[type=file],input[type=button],input[type=submit],input[type=reset]')) throw new Error('입력 가능한 폼 요소가 필요합니다.');
      const checked = el.matches('input[type=checkbox],input[type=radio]');
      if (checked && !['true','false'].includes(step.value)) throw new Error('선택 상태에는 true 또는 false를 사용하세요.');
      const property = checked ? 'checked' : 'value';
      const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
      Object.getOwnPropertyDescriptor(proto,property).set.call(el,checked ? step.value === 'true' : step.value);
      el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    }
    const outcomes = [];
    async function runCase(test,result) {
      const evidence = [];
      const lastAction = test.steps.findLastIndex(step => !step.action.startsWith('assert'));
      const proof = test.steps.slice(lastAction+1);
      const proofVisible = () => proof.length > 0 && proof.every(step => {
        const target = document.querySelector(step.selector);
        return observe(target && document.body.contains(target) ? target : null,step).ok;
      });
      // The planned journey starts in a clean document and must reach a new outcome.
      let provenAlready = journeyOnly && proofVisible();
      const record = ok => outcomes.push({feature:test.feature||'',label:test.label,ok});
      for (const [index,step] of test.steps.entries()) {
        let observed;
        try {
          const isAssertion = step.action.startsWith('assert');
          const deadline = Date.now()+500;
          for (;;) {
            const target = document.querySelector(step.selector);
            const element = target && document.body.contains(target) ? target : null;
            observed = observe(element,step);
            if (observed.ok) {
              if (isAssertion) evidence.push((index+1) + '단계 ' + compact(step.selector) + ' → ' + observed.value);
              else {
                // Feature scenarios share state. A saved value can be visible at entry, then hidden until the final navigation.
                if (strictFeatures && index === lastAction) provenAlready ||= proofVisible();
                interact(element,step);
                if (journeyOnly) evidence.push((index+1)+'단계 '+compact(step.selector)+' '+(step.action==='click'?'누름':'입력'));
              }
              break;
            }
            if (Date.now() >= deadline) break;
            await wait(65);
          }
          if (!observed.ok) throw new Error('기대 ' + (step.action === 'assertPresent' ? '화면 표시' : step.action === 'assertText' || step.action === 'assertValue' ? compact(step.value) : '조작 가능한 대상') + ' / 관찰 ' + observed.value);
          if (!isAssertion) await Promise.resolve();
          observeComponents();
        } catch(error) {
          result('기능 · '+test.label,false,(index+1)+'단계 '+step.action+' '+compact(step.selector)+' · '+compact(error.message),'block');record(false);return;
        }
      }
      if (provenAlready) {
        result('기능 · '+test.label,false,'조작하기 전에도 이미 참인 검증입니다. 마지막 조작으로 새로 생기거나 바뀐 결과를 확인하도록 시나리오를 고치세요 · '+evidence.join(' · ').slice(0,360),'block');record(false);return;
      }
      result('기능 · '+test.label,true,test.steps.length+'단계 실행 · '+evidence.join(' · ').slice(0,520),'block');record(true);
    }
    // Every planned feature needs a scenario that names it and passes.
    function reportCoverage(result) {
      for (const name of strictFeatures) {
        const own = outcomes.filter(row => row.feature === name), passed = own.filter(row => row.ok);
        result('기능 검증 · '+name,passed.length > 0,passed.length ? '통과한 시나리오 '+passed.length+'개 · '+passed.map(row => row.label).join(', ').slice(0,300)
          : own.length ? '이 기능의 시나리오가 통과하지 못했습니다 · '+own.map(row => row.label).join(', ').slice(0,300) : '이 기능을 확인하는 시나리오가 없습니다. feature에 기능 이름을 그대로 적은 시나리오를 추가하세요.','block');
      }
    }
    // Presses each button that is on screen after the scenarios and reports the ones that change nothing.
    async function pressEverything(result) {
      const state = () => [...document.querySelectorAll('input,textarea,select')].map(el => ['checkbox','radio'].includes(el.type) ? el.checked : el.value).join('\u0001')
        + '\u0002' + location.hash + '\u0002' + scrollX + ',' + scrollY + '\u0002' + [...document.querySelectorAll('dialog[open],[open]')].length;
      const name = el => compact(el.getAttribute('aria-label') || el.innerText || el.title || el.id || el.tagName).slice(0,28);
      const candidates = () => [...document.body.querySelectorAll('button,[role="button"],a[href^="#"]')].filter(el => shown(el) && !el.matches(':disabled,[aria-disabled="true"]')
        && !el.closest('[data-mo-map],.mo-place-map,[download]') && el.getBoundingClientRect().width > 0
        // The destination already open and the tab already chosen have nothing left to change.
        && !el.matches('[aria-current]:not([aria-current="false"]),[aria-selected="true"]'));
      const pressed = new Set(), dead = [];
      let changes = 0;
      const watcher = new MutationObserver(list => { changes += list.length; });
      watcher.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
      for (let turn = 0; turn < 14; turn++) {
        const el = candidates().find(item => !pressed.has(item));
        if (!el) break;
        pressed.add(el);
        // A form the browser refuses to submit answers with its own message, which leaves no trace in the page.
        const form = el.form || el.closest('form');
        if (form && (el.type === 'submit' || !el.type) && !form.checkValidity()) continue;
        const label = name(el), before = state(), focused = document.activeElement;
        changes = 0; responses = 0;
        try { el.click(); } catch {}
        await wait(90);
        if (!changes && !responses && before === state() && focused === document.activeElement) dead.push(label);
      }
      watcher.disconnect();
      if (pressed.size) result('눌러도 반응 없는 버튼',!dead.length,'화면에 보이는 버튼 '+pressed.size+'개를 눌러 봤습니다 · '+(dead.length ? '변화가 없는 버튼 '+dead.slice(0,5).join(', ')+' · 누르면 결과나 실행하지 못한 이유가 화면에 나타나야 합니다.' : '모두 화면에 변화가 있었습니다.'),'block');
    }
    addEventListener('load', () => setTimeout(async () => {
      const output = [];
      const result = (label, ok, detail, severity) => output.push({label,ok,detail,severity});
      try {
        const body = document.body;
        const deadline = Date.now()+1700;
        let visible = false;
        do {
          if (innerWidth > 0 && innerHeight > 0 && (visible = visibleContent(body))) break;
          await wait(70);
        } while (Date.now() < deadline);
        if (innerWidth <= 0 || innerHeight <= 0) {
          const detail = '모바일 검수 창의 크기를 측정할 수 없습니다. 스튜디오 탭을 표시한 뒤 현재 소스로 다시 검수해 주세요.';
          parent.postMessage({officeProbe:ticket,checks:[{label:'브라우저 검수 환경',ok:false,detail,severity:'block',environment:true}]},'*');
          return;
        }
        result('브라우저 렌더링',visible,visible ? '격리된 브라우저 창에서 내용과 레이아웃을 확인했습니다.' : '브라우저에 표시 가능한 본문을 확인하지 못했습니다.','block');
        if (journeyOnly) {
          await runCase(cases[0],result);
          result('동선 실행 오류',!faults.length,faults.join(' · ').slice(0,340) || '동선을 실행하는 동안 자바스크립트 오류가 없었습니다.','block');
          parent.postMessage({officeProbe:ticket,checks:output,viewport:{width:innerWidth,height:innerHeight}},'*');
          return;
        }
        observeComponents();
        const viewport = document.documentElement.clientWidth || innerWidth;
        if(referenceGrid){
          const device=innerWidth<referenceGrid.desktopMinWidth?'모바일':'데스크톱';
          const expected=device==='모바일'?referenceGrid.mobile:referenceGrid.desktop;
          const screen=[...body.querySelectorAll('[data-office-screen="0"]')].find(shown)||body;
          const wrapper=screen.matches('.mo-screen-grid')?screen:[...screen.querySelectorAll('.mo-screen-grid')].find(shown)||screen.closest('.mo-screen-grid');
          const css=wrapper&&getComputedStyle(wrapper);
          const columns=css?.gridTemplateColumns.match(/(?:^|\s)\d+(?:\.\d+)?px(?=\s|$)/g)?.length||0;
          const aligned=css&&columns===expected.columns&&Math.abs(parseFloat(css.columnGap)-expected.gutter)<=1
            &&Math.abs(parseFloat(css.paddingInlineStart)-expected.margin)<=1&&Math.abs(parseFloat(css.paddingInlineEnd)-expected.margin)<=1;
          result('화면 그리드 · '+device,Boolean(aligned),css?columns+'열 · 거터 '+css.columnGap+' · 좌우 안쪽 여백 '+css.paddingInlineStart+' / '+css.paddingInlineEnd:'첫 화면에서 .mo-screen-grid를 측정하지 못했습니다.','note');
          const anchors=[...screen.querySelectorAll('[data-mo-keyline="content"]')].filter(shown);
          const starts=anchors.map(el=>{const rect=el.getBoundingClientRect();return getComputedStyle(screen).direction==='rtl'?rect.right:rect.left;});
          const spread=starts.length>=2?Math.max(...starts)-Math.min(...starts):null;
          result('콘텐츠 키라인 · '+device,spread!==null&&spread<=2,spread!==null?
            starts.length+'개 요소 · 시작점 간 최대 차이 '+spread.toFixed(1)+'px':'같은 시작선에 표시한 요소가 두 개보다 적습니다.','note');
        }
        if(layout){
          const usable=el=>shown(el)&&el.getBoundingClientRect().width>=8&&el.getBoundingClientRect().height>=4;
          const root=[...body.querySelectorAll('[data-mo-composition]')].find(usable);
          const lead=root?.querySelector(':scope > [data-mo-region="lead"]');
          const list=root?.querySelector(':scope > [data-mo-region="collection"]');
          const items=list?[...list.children].filter(usable):[];
          let fits=false;
          const minimum=['grid','index'].includes(layout)?2:1;
          if(root?.dataset.moComposition===layout&&usable(lead)&&usable(list)&&items.length>=minimum){
            const a=lead.getBoundingClientRect(),b=list.getBoundingClientRect();
            const first=items[0].getBoundingClientRect(),next=items[1]?.getBoundingClientRect();
            const stacked=b.top>=a.bottom-2, rows=!next||next.top>=first.bottom-2;
            const across=b.left>=a.right-2&&Math.abs(a.top-b.top)<5;
            const actualContent=el=>Boolean(el.innerText?.trim()||el.querySelector('input,button,img,svg,canvas,video'));
            if(innerWidth<640)fits=stacked&&rows;
            else if(layout==='editorial')fits=across&&a.width>b.width;
            else if(layout==='sidebar')fits=across&&a.width<b.width;
            else if(layout==='grid')fits=stacked&&next.left>=first.right-2&&Math.abs(first.top-next.top)<5;
            else if(layout==='index')fits=stacked&&rows;
            else if(layout==='focus')fits=stacked&&rows&&getComputedStyle(lead).textAlign==='center'&&root.getBoundingClientRect().width<=34*parseFloat(getComputedStyle(document.documentElement).fontSize)+2;
            fits=fits&&actualContent(lead)&&items.slice(0,2).every(actualContent);
          }
          result('후보 레이아웃 · '+(innerWidth<640?'모바일':'데스크톱'),Boolean(fits),
            layout+' · '+innerWidth+'px · '+(fits?'주요 영역과 콘텐츠 목록의 실측 배치 일치':'첫 화면의 주요 영역, 콘텐츠 또는 배치 방향이 선택한 후보와 다릅니다.'),'block');
        }
        async function verifyMap(){
          if(!inspectMap)return;
          if(!body.querySelector('.mo-place-map')&&layoutOnly)for(const test of cases)await runCase(test,()=>{});
          if(!body.querySelector('.mo-place-map')){
            const open=[...body.querySelectorAll('#openMap,[aria-controls="map"],[aria-controls="location"],[data-route="map"],[data-route="location"]')].find(shown);
            if(open){open.click();for(let i=0;i<8&&!body.querySelector('.mo-place-map');i++)await wait(50);}
          }
          const map=body.querySelector('.mo-place-map'),form=map?.querySelector('.mo-map-form');
          let passes=false;
          if(form){
            form.elements.place.value='검수 핀';form.elements.lat.value='37.125';form.elements.lon.value='127.25';form.requestSubmit();
            const button=[...map.querySelectorAll('.mo-map-pins [data-pin]')].find(el=>el.textContent.startsWith('검수 핀 ·'));
            button?.click();
            const dot=map.querySelector('.mo-coordinate-plot [aria-pressed="true"]');
            passes=Boolean(button&&dot?.title==='검수 핀'&&map.querySelector('[role="status"]').textContent.includes('127.25'));
            map.querySelector('[aria-label="검수 핀 삭제"]')?.click();
            passes=passes&&![...map.querySelectorAll('.mo-map-pins [data-pin]')].some(el=>el.textContent.startsWith('검수 핀 ·'));
          }
          result('지도 핀 선택과 이동',passes,innerWidth+'px · 좌표 입력, 핀 선택과 좌표 표시, 삭제 '+(passes?'확인':'미확인'),'block');
        }
        if(layoutOnly){await verifyMap();parent.postMessage({officeProbe:ticket,checks:output.filter(row=>row.label.startsWith('후보 레이아웃')||row.label.startsWith('화면 그리드')||row.label.startsWith('콘텐츠 키라인')||row.label==='지도 핀 선택과 이동')},'*');return;}
        const contentWidth = document.documentElement.scrollWidth;
        const fits = contentWidth > 0 && contentWidth <= viewport + 2;
        result('모바일 가로 너비',fits,viewport + 'px 창에서 콘텐츠 너비는 ' + contentWidth + 'px입니다.','note');
        const targetSize=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mo-platform-touch'));
        if([44,48].includes(targetSize)){
          const controls=[...body.querySelectorAll('button:not(:disabled),a.mo-button[href],nav a[href]')].filter(shown);
          const tooSmall=controls.filter(control=>{
            const rect=control.getBoundingClientRect();
            return rect.width+.5<targetSize || rect.height+.5<targetSize;
          });
          const misses=tooSmall.slice(0,3).map(el=>{
            const rect=el.getBoundingClientRect();
            return (el.getAttribute('aria-label')||el.textContent.trim()||el.tagName).slice(0,28)+' '+Math.round(rect.width)+'×'+Math.round(rect.height);
          });
          if(controls.length)result('앱 터치 영역',!tooSmall.length,targetSize+'×'+targetSize+' CSS px 기준 · 첫 화면 버튼·탐색 '+controls.length+'개 실측'+(misses.length?' · 작은 요소 '+misses.join(', '):' 모두 충족'),'block');
        }
        if (local) {
          const readCount = () => Number(document.getElementById('total').textContent);
          const previous = readCount();
          const title = document.getElementById('title-input'), attr = document.getElementById('attr');
          title.value = '브라우저 검사 기록';
          attr.value = ({number:'1250',date:'2031-01-03','datetime-local':'2031-01-03T14:15'})[attr.type] || '검수';
          document.getElementById('entry-form').requestSubmit();
          const added = readCount() === previous + 1;
          const input = document.getElementById('search');
          input.value = title.value || '브라우저 검사 기록'; input.dispatchEvent(new Event('input'));
          const records = document.querySelectorAll('#records article');
          const action = records[0]?.querySelector('[aria-pressed]'); action?.click();
          const marked = document.querySelector('#records article [aria-pressed]')?.getAttribute('aria-pressed') === 'true';
          document.querySelector('#records .quiet')?.click();
          const flow = [['등록', added], ['검색', records.length === 1], ['상태 변경', marked], ['삭제', added && readCount() === previous]];
          result('핵심 작업 실행', flow.every(item => item[1]), flow.map(item => item[0] + ' ' + (item[1] ? '성공' : '미확인')).join(' · '),'block');
        } else {
          const controls = [...body.querySelectorAll('button,input,select,textarea,a[href]')].filter(el => !el.disabled && shown(el) && el.getBoundingClientRect().width > 0);
          const first = controls[0];
          if (first) first.focus();
          // A hidden cross-origin frame is not given focus, so focus() leaves the body active there.
          // In that case, check that the first control is in the keyboard tab order.
          const reachable = Boolean(first) && (document.activeElement === first || (!document.hasFocus() && first.tabIndex >= 0 && !first.closest('[inert]')));
          result('초기 조작 요소', reachable, first ? '표시된 조작 요소 ' + controls.length + '개와 첫 요소의 키보드 포커스를 검사했습니다.' : '초기 화면에서 조작 요소를 찾지 못했습니다. 정적 화면이거나 추가 확인이 필요합니다.', 'note');
          if (!cases.length) result('핵심 기능 시나리오',false,'미검증 · 생성된 소스에 실행용 기능 시나리오가 제공되지 않았습니다.','note');
          for (const test of cases) await runCase(test,result);
          if (strictFeatures) reportCoverage(result);
        }
        if(componentLabels&&!layoutOnly){
          observeComponents();
          result('화면 컴포넌트 실행',seenComponents.size>0,seenComponents.size?'검수 중 화면에 표시된 유형 · '+[...seenComponents].join(', '):'이번 실행에서 데이터가 있는 컴포넌트의 표시를 확인하지 못했습니다.','note');
        }
        if(measuredLabels.size)result('버튼·라벨 글자 대비',!lowContrast.size,'단색 배경의 텍스트 '+measuredLabels.size+'개 실측 · '+(lowContrast.size?[...lowContrast].slice(0,3).join(', '):'글자 크기별 대비 기준 충족'),'block');
        if(measuredGlyphs.size)result('탐색 아이콘 크기',!smallGlyphs.size,'탐색 아이콘 '+measuredGlyphs.size+'개 실측 · '+(smallGlyphs.size?[...smallGlyphs].slice(0,3).join(', '):'모두 18px 이상'),'note');
        if(checkAssets)result('실제 이미지 표시',!badArtwork.size,badArtwork.size?'기획한 이미지 대신 직접 그린 큰 그림 요소가 있습니다. 해당 요소를 지우거나 기획한 이미지로 바꾸세요 · '+[...badArtwork].slice(0,6).join(', '):'검수 중 표시한 화면에서 모델 이미지와 큰 시각 요소를 대조했습니다.',checkAssets);
        await verifyMap();
        // Last, because pressing everything leaves the app in whatever state the presses produce.
        if (strictFeatures && !local) await pressEverything(result);
      } catch(e) { faults.push(String(e.message || e).slice(0,160)); }
      result('초기 실행 오류',faults.length === 0, faults.length ? faults.join(' · ').slice(0,340) : '초기 실행에서 JavaScript 예외와 처리되지 않은 비동기 오류가 관찰되지 않았습니다.', 'block');
      parent.postMessage({officeProbe:ticket,checks:output,viewport:{width:innerWidth,height:innerHeight}},'*');
    },140),{once:true});
  }
  async function verifyArtifact(project) {
    const samples=project.generatedSpec?.sampleData;
    const source = renderArtifact(project), plan = acceptancePlan(project), fingerprint = reviewSignature(source,plan,project.composition,samples);
    if (!source || checks(project,false).some(row => !row.ok && row.severity === 'block')) {
      return { fingerprint, checks: [check('브라우저 실행 검사', false, '먼저 소스의 차단 항목을 해결하세요.')] };
    }
    if (typeof document === 'undefined' || !document.body) return { fingerprint, checks: [check('브라우저 실행 검사', false, '브라우저 실행 환경이 필요합니다.',needsMobileReview(project)?'block':'note')] };
    const font=await globalThis.OfficeProjectFonts?.load(project.fontId);
    const displayed=font?renderArtifact(project,font):source;
    function inspectViewport(width,layoutOnly,{height=800,sampleGroup,journeyOnly=false}={}){return new Promise(resolve => {
      const host = document.createElement('div'), frame = document.createElement('iframe'), ticket = crypto.randomUUID();
      host.setAttribute('aria-hidden','true');
      host.style.cssText = 'position:fixed;left:0;top:0;width:'+width+'px;height:'+height+'px;overflow:hidden;clip-path:inset(100%);pointer-events:none';
      frame.setAttribute('sandbox','allow-scripts allow-forms'); frame.setAttribute('aria-hidden','true'); frame.tabIndex = -1;
      frame.width = String(width); frame.height = String(height); frame.style.cssText = 'display:block;border:0';
      const container = host.attachShadow({mode:'closed'});
      const finish = (rows,viewport=null) => { clearTimeout(timer); window.removeEventListener('message', receive); host.remove(); resolve({rows,viewport}); };
      const receive = evt => {
        if (evt.source === frame.contentWindow && evt.data?.officeProbe === ticket && Array.isArray(evt.data.checks)) finish(evt.data.checks,evt.data.viewport);
      };
      const scenarios = journeyOnly ? [plan.journey] : plan.cases;
      const timeout=sampleGroup?7000+sampleGroup.records.length*5000:6500+scenarios.reduce((n,t)=>n+t.steps.length*550,0)+(plan.strict?2500:0);
      const timer = setTimeout(() => finish([{...check('브라우저 검수 환경',false,'검사 프레임에서 제한 시간 안에 결과를 받지 못했습니다. 스튜디오 탭을 표시한 뒤 현재 소스로 다시 검수해 주세요.', 'block'),environment:true}]),timeout);
      window.addEventListener('message',receive);
      // With no planned artwork there is no image to connect, so a large decorative element is reported without blocking the handoff.
      const checkAssets=project.visualAssetsVersion===1&&project.stage>=3&&!(project.stage===3&&project.generatedHtml===project.prototypeHtml)&&(project.generatedSpec?.visualAssets?.length?'block':'note');
      const features = plan.features || (project.generatedSpec?.featureDetails||[]).map(detail=>detail.name).filter(name=>typeof name==='string'&&name);
      const args=sampleGroup?[ticket,sampleGroup]:[ticket,typeof project.generatedHtml!=='string',layoutOnly&&!mapInstalled?[]:scenarios,project.composition?.layout||null,layoutOnly,mapInstalled,componentLabels,referenceGrid,checkAssets,
        (plan.strict||plan.devices)&&!layoutOnly?features:null,journeyOnly];
      const inspect=sampleGroup?globalThis.OfficeSampleData.browserProbe:browserProbe;
      // Both probes measure the settled layout: an element still fading or sliding in reads as hidden or undersized.
      const settled='<style>*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}</style>';
      const probe = settled + frameLinks + '<script>(' + inspect.toString() + ')(...' + encodeData(args) + ');<\/script>';
      frame.srcdoc = displayed.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, policy => policy + probe);
      document.body.append(host);
      container.append(frame);
    });}
    const mapInstalled=Boolean(globalThis.OfficeMaps?.installed(source));
    const componentKit=globalThis.OfficeScreenComponents;
    const componentLabels=componentKit?.installed(source)?Object.fromEntries(componentKit.catalog().map(({kind,label})=>[kind,label])):null;
    const referenceGrid=source.includes('<meta name="mo-ui-reference" content="1">')?globalThis.OfficeDesignLibrary?.layoutGrid:null;
    const desktop = project.composition || mapInstalled || referenceGrid ? inspectViewport(1024,true) : null;
    const deviceRuns = [];
    let all;
    if (plan.devices) {
      const reports = await Promise.all(plan.devices.map(async device => {
        // Build scenarios can change the screen. Replay the planning contract in its own clean copy.
        const [features,journey] = await Promise.all([
          inspectViewport(device.width,false,{height:device.height}),
          inspectViewport(device.width,false,{height:device.height,journeyOnly:true})
        ]);
        const dimensionsMatch = [features,journey].every(run =>
          run.viewport?.width === device.width && run.viewport?.height === device.height);
        const scenario = (test,row,kind) => {
          const observed = row?.label === '기능 · '+test.label ? row : null;
          return {kind,label:test.label,ok:observed?.ok === true,detail:observed?.detail || '실행 결과를 받지 못했습니다.'};
        };
        const results = features.rows.filter(item => item.label.startsWith('기능 · '));
        const planned = journey.rows.find(item => item.label.startsWith('기능 · '));
        const scenarios = [scenario(plan.journey,planned,'journey'),...plan.cases.map((test,i) => scenario(test,results[i],'feature'))];
        const failures = [...journey.rows,...features.rows].filter(row => !row.ok && row.severity === 'block');
        const ok = dimensionsMatch && !failures.length && scenarios.every(item => item.ok);
        const run = {target:device.target,device:device.device,width:journey.viewport?.width ?? null,height:journey.viewport?.height ?? null,ok,scenarios};
        const detail = [];
        if (dimensionsMatch) detail.push(device.width+' × '+device.height+' CSS px');
        else detail.push(device.width+' × '+device.height+' CSS px로 동선을 실행했는지 확인하지 못했습니다.');
        detail.push('기획 동선 「'+plan.journey.label+'」 '+(scenarios[0].ok?'통과':'실패'));
        if (plan.cases.length) detail.push('기능 시나리오 '+scenarios.slice(1).filter(row=>row.ok).length+'/'+plan.cases.length+'개 통과');
        for (const row of failures.slice(0,3)) detail.push(row.label+' · '+row.detail);
        const row = check('에뮬레이터 · '+device.device,ok,detail.join(' · '),'block');
        if (failures.some(item => item.environment)) row.environment = true;
        return {run,row,features};
      }));
      deviceRuns.push(...reports.map(item=>item.run));
      all = [...reports[0].features.rows,...reports.map(item=>item.row)];
    } else {
      all = (await inspectViewport(375,false)).rows;
    }
    if (desktop) all.push(...(await desktop).rows);
    for (const sampleGroup of samples?.collections || []) {
      const device = plan.devices?.[0];
      const sample = await inspectViewport(device?.width || 375,false,{height:device?.height,sampleGroup});
      all.push(...sample.rows);
    }
    if (mapInstalled) {
      const mapRows=all.filter(row=>row.label==='지도 핀 선택과 이동');
      const passes=mapRows.length===2&&mapRows.every(row=>row.ok);
      all = [...all.filter(row=>row.label!=='지도 핀 선택과 이동'),check('지도 핀 선택과 이동',passes,mapRows.map(row=>row.detail).join(' · ')||'핀 조작 결과를 확인하지 못했습니다.','block')];
    }
    return {fingerprint,checks:all,...(plan.devices?{deviceRuns}:{})};
  }

  const officialSources = {
    web: [{title:'Vercel 웹 배포',url:'https://vercel.com/docs/deployments'},{title:'Vercel CLI 배포',url:'https://vercel.com/docs/cli/deploy'}],
    ios: [{title:'Capacitor 설정',url:'https://capacitorjs.com/docs/getting-started'},{title:'iOS 개발 환경',url:'https://capacitorjs.com/docs/ios'},{title:'App Store Connect 제출 과정',url:'https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-workflow/'}],
    android: [{title:'Capacitor 설정',url:'https://capacitorjs.com/docs/getting-started'},{title:'Android 개발 환경',url:'https://capacitorjs.com/docs/android'},{title:'Google Play 앱 설정',url:'https://support.google.com/googleplay/android-developer/answer/9859152'}]
  };
  function storeGuide(platform,lang='ko') {
    if(!['ios','android'].includes(platform))return null;
    const ios=platform==='ios',pick=(ko,en)=>lang==='en'?en:ko;
    const apple='https://developer.apple.com/kr/help/app-store-connect/';
    const play=id=>'https://support.google.com/googleplay/android-developer/answer/'+id+'?hl=ko';
    const step=(ko,en,bodyKo,bodyEn,url,commands=[])=>({title:pick(ko,en),detail:pick(bodyKo,bodyEn),url,commands});
    const os=ios?'ios':'android',tool=ios?'Xcode':'Android Studio';
    const consoleName=ios?'App Store Connect':'Google Play Console';
    return {
      title:pick(consoleName+' 제출 가이드',consoleName+' submission guide'),
      intro:pick('나오너에서 검수가 끝나면 소스 ZIP을 내려받으세요. 실제 기기에서 실행하고 서명한 뒤, 본인 개발자 계정에서 심사를 요청합니다.',
        'Download the source ZIP after the studio review. Run it on a device, sign a release build, then submit it for review from your developer account.'),
      steps:[
        ios?step('개발자 계정과 앱 등록','Set up the developer account and app record',
          'Apple Developer Program에 가입한 팀에서 고유한 Bundle ID를 등록하세요. App Store Connect → 앱 → + → 신규 앱에서 플랫폼, 앱 이름, 기본 언어, Bundle ID, SKU를 입력하세요.',
          'Register a unique Bundle ID in your Apple Developer Program team. In App Store Connect, open Apps → + → New App and enter the platform, name, primary language, Bundle ID and SKU.',apple+'create-an-app-record/add-a-new-app/'):
        step('Play Console에 앱 만들기','Create an app in Play Console',
          '본인 확인이 완료된 개발자 계정으로 로그인하세요. 모든 앱 → 앱 만들기에서 앱 이름, 기본 언어, 앱 또는 게임, 유료 또는 무료를 선택하세요. 첫 업로드 전에 고유한 패키지 이름을 정하세요.',
          'Sign in with a verified developer account. Under All apps → Create app, choose the name, default language, app or game, and pricing. Choose your unique package name before the first upload.',play('9859152')),
        step('ZIP을 풀고 기기에서 실행','Unpack the ZIP and run it on a device',
          '압축을 푼 폴더에서 capacitor.config.json의 appId와 appName을 맞추세요. '+(ios?'macOS에 Xcode와 Node.js':'Android Studio, Android SDK와 Node.js')+'를 설치하고 아래 명령을 순서대로 실행하세요. '+tool+'에서 실제 기기를 선택해 로그인과 주요 기능을 시험하세요.',
          'Set appId and appName in capacitor.config.json. Install '+(ios?'Node.js and Xcode on macOS':'Node.js, Android Studio and the Android SDK')+', then run these commands from the extracted folder. Select a physical device in '+tool+' and test sign-in and the main task.',
          'https://capacitorjs.com/docs/'+os,['npm install','npx cap add '+os,'npx cap sync '+os,'npx cap open '+os]),
        ios?step('Xcode에서 서명하고 빌드 업로드','Sign and upload the build from Xcode',
          '앱 타깃의 Signing & Capabilities에서 팀과 Bundle Identifier를 확인하고 버전 및 빌드 번호를 설정하세요. 배포 대상 기기를 선택한 뒤 Product → Archive → Distribute App → App Store Connect로 업로드하세요. 빌드 처리 완료 후 앱 버전에서 해당 빌드를 선택하세요.',
          'Select your team and Bundle Identifier in Signing & Capabilities and set the version and build number. Choose a distribution device destination, then Product → Archive → Distribute App → App Store Connect. After processing, select that build on the app version.',apple+'manage-builds/upload-builds/'):
        step('서명한 Android App Bundle 만들기','Build a signed Android App Bundle',
          'Android Studio에서 패키지 이름과 versionCode를 확인하세요. Build → Generate Signed Bundle / APK → Android App Bundle에서 업로드 키와 release를 선택해 .aab 파일을 만드세요. 키와 비밀번호는 안전하게 보관하고 Play 앱 서명을 설정하세요.',
          'Check the package name and versionCode. In Android Studio choose Build → Generate Signed Bundle / APK → Android App Bundle. Select your upload key and the release variant to create the .aab. Store the key and password securely and configure Play App Signing.',
          'https://developer.android.com/studio/publish/app-signing'),
        ios?step('상품 페이지와 심사 자료 준비','Prepare the product page and review details',
          '앱 설명, 기기별 스크린샷, 지원 URL, 개인정보 처리방침 URL, 앱 개인정보, 연령 등급과 가격·배포 지역을 입력하세요. 로그인해야 쓰는 기능은 심사 메모에 작동하는 데모 계정과 접근 방법을 넣으세요. 필요하면 TestFlight로 먼저 시험하세요.',
          'Complete the description, device screenshots, support and privacy policy URLs, app privacy, age rating, pricing and regions. Provide working demo credentials and access instructions for gated features. Use TestFlight for a beta if desired.',
          'https://developer.apple.com/kr/app-store/review/guidelines/'):
        step('스토어 등록정보와 앱 콘텐츠 작성','Complete the listing and app content',
          '스토어 등록정보에 설명, 아이콘, 그래픽 이미지, 스크린샷과 연락처를 올리세요. 앱 콘텐츠에서 개인정보 처리방침, 데이터 보안, 콘텐츠 등급, 광고, 대상 연령과 앱 액세스 권한을 실제 동작에 맞게 작성하세요. 로그인 기능에는 심사용 계정과 접근 방법을 제공하세요.',
          'Add descriptions, icon, feature graphic, screenshots and contact information. In App content, declare privacy, data safety, ratings, ads, audience and app access based on the build. Supply a working reviewer account and instructions for gated features.',play('9859455')),
        ios?step('버전을 심사에 제출','Submit the version for App Review',
          '앱의 해당 iOS 버전에서 빌드와 필수 항목을 확인하고 ‘심사에 추가’를 누르세요. 이어서 심사 제출 페이지에서 ‘심사를 위해 제출’을 눌러야 접수됩니다. 계정 소유자, 관리 또는 앱 관리 역할로 진행하세요.',
          'Open the iOS version, check the build and required fields, and select Add for Review. On the submission page select Submit for Review to send it. An Account Holder, Admin or App Manager can submit.',apple+'manage-submissions-to-app-review/submit-an-app/'):
        step('계정에 필요한 테스트 마치기','Complete the testing required for your account',
          '2023년 11월 13일 이후 만든 개인 계정은 비공개 테스트에 12명 이상이 연속 14일간 참여를 선택한 상태여야 합니다. 조건 충족 후 대시보드에서 피드백과 개선 사항을 적어 프로덕션 액세스를 신청하세요. 다른 계정은 본인 대시보드의 요구사항을 확인하세요.',
          'For personal accounts created after November 13, 2023, at least 12 testers must stay opted in to a closed test for 14 consecutive days. Then apply for production access from the dashboard and describe feedback and improvements. Other accounts should follow their dashboard requirements.',play('14151465')),
        ios?step('심사 결과 확인과 공개','Check the review result and release',
          '버전의 출시 옵션에서 자동 출시, 직접 출시 또는 지정일 이후 자동 출시를 선택하세요. 보완 요청은 App Store Connect에서 답변하고, 코드가 바뀌면 빌드 번호를 올려 다시 업로드하세요. 직접 출시를 골랐다면 승인 후 ‘이 버전 출시’를 누르고 스토어 주소를 확인하세요.',
          'Choose automatic, manual or scheduled automatic release. Respond to review messages and increment the build number before uploading a code fix. For manual release, release the approved version and verify the public listing.',apple+'manage-your-apps-availability/select-an-app-store-version-release-option/'):
        step('프로덕션 버전 심사와 공개','Submit the production release and publish',
          '프로덕션 액세스가 있으면 테스트 및 출시 → 프로덕션에서 새 버전을 만드세요. 서명한 .aab, 출시 노트, 배포 국가를 확인하고 게시 개요에서 변경사항을 검토용으로 보내세요. 관리형 게시를 켰다면 승인 뒤 직접 게시하세요. 공개된 스토어 페이지에서 설치까지 확인하세요.',
          'Once you have production access, create a release under Test and release → Production. Check the signed .aab, release notes and regions. Send changes for review from Publishing overview. With managed publishing, publish after approval. Verify an install from the public listing.',play('9859348'))
      ]
    };
  }
  function researchLinks(project) {
    const sources = [...(officialSources[project.target] || officialSources.web)];
    const discovered = [project.research?.sources, project.releaseReview?.sources, project.sources].filter(Array.isArray).flat();
    for (const item of discovered) {
      const raw = typeof item === 'string' ? item : item?.url;
      try {
        const url = new URL(raw);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          const found = sources.find(s => s.url === url.href);
          const claim = text(item?.claim,1200);
          if (!found) sources.push({title:text(item?.title,160) || url.hostname,url:url.href,claim});
          else if (claim) sources[sources.indexOf(found)] = {...found,claim};
        }
      } catch { /* Missing URLs carry no citation. */ }
    }
    return sources;
  }
  function handoff(project, model, sources) {
    const lines = ['# ' + model.name, '', '## 실행과 배포', ''];
    if (project.target === 'web') lines.push(
      '로컬에서는 public/index.html을 브라우저로 열어 핵심 흐름을 확인합니다.',
      '1. 압축을 해제하고 루트 디렉터리에서 `npx vercel login`으로 본인 계정에 로그인합니다.',
      '2. `npx vercel`에서 계정과 프로젝트를 선택해 프리뷰 URL을 생성합니다.',
      '3. 실제 주소에서 기능·모바일·데이터 보존을 확인한 뒤 `npx vercel --prod`로 운영 버전을 배포합니다.',
      'Vercel에 전송할 정적 파일은 public 폴더에 있습니다. 출력 디렉터리는 vercel.json에 지정했습니다.'
    );
    else {
      const guide=storeGuide(project.target);
      lines.push(guide.intro,'','www/index.html에 앱 소스가 있습니다. 웹 자산을 바꾸면 `npx cap sync '+project.target+'`로 반영하세요.');
      guide.steps.forEach((s,i)=>{
        lines.push('','### '+(i+1)+'. '+s.title,'',s.detail);
        if(s.commands.length)lines.push('','```sh',...s.commands,'```');
        lines.push('','[공식 안내]('+s.url+')');
      });
    }
    lines.push('', '## 인계 자료', '', '기획·디자인.json에서 요구와 선택한 디자인을, 검수.json에서 현재 소스에 수행한 검사와 외부 확인 항목을 볼 수 있습니다. 소스에 설정된 보안 정책은 외부 네트워크 사용을 제한합니다.', '', '## 참고한 문서', '', ...sources.map(s => '- ' + s.title + ' — ' + s.url));
    return lines.join('\n') + '\n';
  }
  function androidPackageId(project) {
    return 'com.littleoffice.app'+sourceSignature(String(project.id)).split('-')[1];
  }
  function packageFiles(project,{inlineNotices=false}={}) {
    const report = checks(project), blocking = report.filter(row => row.severity === 'block' && !row.ok);
    if (blocking.length) throw new Error('출고 전 확인이 필요합니다. ' + blocking.map(row => row.label).join(', '));
    const font=globalThis.OfficeProjectFonts?.get(project.fontId),fontAsset=font&&globalThis.OfficeProjectFonts.asset(font.id);
    if(font && !fontAsset)throw new Error('프로젝트 글꼴 파일을 불러온 뒤 패키지를 만들 수 있습니다.');
    let html = renderArtifact(project,fontAsset);
    const model = spec(project), sources = researchLinks(project);
    const notices = {...globalThis.OfficeDesignLibrary?.licenses(html),...globalThis.OfficeGalleryReferences?.licenses(html)};
    if(font)notices['licenses/'+font.id+'-OFL.txt']=fontAsset.license;
    // Web hosting and Play ship a single HTML file; keep the bundled assets' notices with it.
    if(inlineNotices && Object.keys(notices).length){
      const text=JSON.stringify(notices).replace(/</g,'\\u003c');
      html=html.replace(/<\/head\s*>/i,()=>'<script type="application/json" id="naoner-license-notices">'+text+'</script></head>');
    }
    const plan = { name: model.name, brief: project.brief, target: project.target, mode: project.mode, sourceKind: typeof project.generatedHtml === 'string' ? 'model-generated' : 'local-template', spec: model, answers: project.answers || {}, wireLayout: project.wireLayout, design: chosenDesign(project) };
    const appliedRequests=(project.stageRequests||[]).filter(row=>!row.state||row.state==='applied')
      .sort((a,b)=>(a.at||a.created||0)-(b.at||b.created||0));
    if (appliedRequests.length) plan.stageRequests=appliedRequests.map(({stage,text})=>({stage,text}));
    const review = project.research || project.releaseReview || {};
    const reportData = { inspectedAt: new Date().toISOString(), sourceVersion: sourceSignature(html), acceptanceTests: acceptancePlan(project).cases, checks: report, sources, research: text(review.summary,4000), reviewedAt: text(review.reviewedAt,80), outstanding: list(review.outstanding,30) };
    if(needsMobileReview(project))reportData.deviceRuns=project.browserReview.deviceRuns;
    const json = obj => JSON.stringify(obj,null,2) + '\n';
    if(project.agentReviews)reportData.agentReviews=project.agentReviews;
    const files = {'배포-안내.md':handoff(project,model,sources),'기획·디자인.json':json(plan),'검수.json':json(reportData),...notices};
    if(model.featureDetails?.length&&globalThis.OfficeFeaturePlan)files['feature-data-flow.mmd']=globalThis.OfficeFeaturePlan.diagram(model);
    if (project.target === 'web') {
      files['public/index.html'] = html;
      files['vercel.json'] = json({framework:null,outputDirectory:'public',headers:[{source:'/(.*)',headers:[{key:'Content-Security-Policy',value:(globalThis.OfficeMaps?.policy(sourcePolicy,html)||sourcePolicy) + "; frame-ancestors 'none'"},{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'}]}]});
    } else {
      const platform = project.target === 'ios' ? 'ios' : 'android';
      const appSlug = androidPackageId(project).split('.').at(-1);
      files['www/index.html'] = html;
      files['capacitor.config.json'] = json({appId:'com.littleoffice.' + appSlug,appName:model.name,webDir:'www'});
      files['package.json'] = json({name:appSlug,version:'1.0.0',private:true,dependencies:{'@capacitor/core':'^8.0.0',['@capacitor/'+platform]:'^8.0.0'},devDependencies:{'@capacitor/cli':'^8.0.0'}});
    }
    return files;
  }
  // ZIP, stored entries, CRC32, and UTF-8 filenames. No network dependency.
  const crcTable = Uint32Array.from({length:256},(_,i)=>{
    let n=i;
    for(let bit=0;bit<8;bit++) n=(n&1) ? 0xedb88320 ^ (n>>>1) : n>>>1;
    return n>>>0;
  });
  function archive(files) {
    const encoder = new TextEncoder(), parts = [], central = [];
    let position = 0, directoryLength = 0;
    const stamp = new Date();
    const zipTime = (stamp.getHours()<<11) | (stamp.getMinutes()<<5) | (stamp.getSeconds()>>1);
    const zipDate = ((stamp.getFullYear()-1980)<<9) | ((stamp.getMonth()+1)<<5) | stamp.getDate();
    for (const [filename, value] of Object.entries(files)) {
      const name = encoder.encode(filename), bytes = encoder.encode(value);
      let crc = 0xffffffff;
      for (const byte of bytes) crc = crcTable[(crc ^ byte)&255] ^ (crc>>>8);
      crc = (crc ^ 0xffffffff) >>> 0;
      const local = new Uint8Array(30), lv = new DataView(local.buffer);
      lv.setUint32(0,0x04034b50,true); lv.setUint16(4,20,true); lv.setUint16(6,2048,true); lv.setUint16(10,zipTime,true); lv.setUint16(12,zipDate,true);
      lv.setUint32(14,crc,true); lv.setUint32(18,bytes.length,true); lv.setUint32(22,bytes.length,true); lv.setUint16(26,name.length,true);
      parts.push(local,name,bytes);
      const dir = new Uint8Array(46), dv = new DataView(dir.buffer);
      dv.setUint32(0,0x02014b50,true); dv.setUint16(4,20,true); dv.setUint16(6,20,true); dv.setUint16(8,2048,true);
      dv.setUint16(12,zipTime,true); dv.setUint16(14,zipDate,true); dv.setUint32(16,crc,true); dv.setUint32(20,bytes.length,true); dv.setUint32(24,bytes.length,true); dv.setUint16(28,name.length,true); dv.setUint32(42,position,true);
      central.push(dir,name); directoryLength += dir.length + name.length; position += local.length + name.length + bytes.length;
    }
    const end = new Uint8Array(22), ev = new DataView(end.buffer), count=Object.keys(files).length;
    ev.setUint32(0,0x06054b50,true); ev.setUint16(8,count,true); ev.setUint16(10,count,true); ev.setUint32(12,directoryLength,true); ev.setUint32(16,position,true);
    return new Blob([...parts,...central,end],{type:'application/zip'});
  }
  async function exportProject(project) {
    await globalThis.OfficeProjectFonts?.load(project.fontId);
    const blob = archive(packageFiles(project));
    const filename = (spec(project).name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0,55).replace(/[. ]+$/,'') || '나오너') + '-' + (platforms[project.target] || 'web') + '.zip';
    const href = URL.createObjectURL(blob), link = document.createElement('a');
    link.href=href; link.download=filename; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(href),30000);
    return {filename,blob};
  }
  // A page shown through srcdoc resolves "#section" against the studio's own address, so following such a link
  // would load the studio inside the frame. The link is turned into a move within the framed page instead.
  const frameLinks='<script data-mo-frame-links>addEventListener("click",e=>{const a=e.target instanceof Element&&e.target.closest(\'a[href^="#"]\');if(!a||e.defaultPrevented)return;e.preventDefault();const id=a.getAttribute("href");if(id.length>1)location.hash=id;else scrollTo(0,0);});<\/script>';
  function inFrame(html){return typeof html==='string'&&!html.includes('data-mo-frame-links')&&/<\/body>/i.test(html)?html.replace(/<\/body>(?![\s\S]*<\/body>)/i,frameLinks+'</body>'):html;}
  window.OfficeEngine = Object.freeze({createProject,inFrame,questions,spec,designs,designCandidates,chosenDesign,palettes,neutralColors,topicPalette,resolvePalette,contrastInk:accentInk,applyProjectKit,checks,renderArtifact,verifyArtifact,exportProject,packageFiles,androidPackageId,archive,storeGuide});
})();
