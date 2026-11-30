// Writes bridge/site-templates.json: the MIT website templates published at https://github.com/8bsite,
// each pinned to the commit that was current when this ran. Usage: node launcher/import-site-templates.mjs (needs the gh CLI)
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// What a Korean request would call each kind of business.
const terms={
  accountant:'세무사 회계사 세무 기장', 'accounting-firm':'회계법인 세무법인 회계 사무소', 'app-landing-page':'앱 소개 앱 랜딩 어플 소개',
  'arcade-bar':'오락실 게임바 아케이드', architecture:'건축 건축사 설계 사무소', 'art-gallery':'갤러리 미술관 화랑 전시 작가',
  bakery:'베이커리 빵집 제과 빵', 'bike-rental':'자전거 대여 자전거', 'birth-center':'산부인과 조산원 산후조리 출산',
  'board-game-cafe':'보드게임 보드게임카페', 'boat-tour':'유람선 보트 요트 투어', 'boutique-hotel':'호텔 숙소 스테이 게스트하우스 한옥 숙박',
  'bowling-alley':'볼링 볼링장', brewery:'양조장 맥주 브루어리 수제맥주 막걸리 전통주', 'bubble-tea-shop':'버블티 밀크티 음료 주스',
  'burger-restaurant':'버거 햄버거 수제버거', 'car-detailing':'디테일링 광택 차량 관리 썬팅', 'car-wash':'세차 세차장',
  'ceramic-tile':'타일 세라믹 도기', 'cheese-shop':'치즈 식료품 델리 반찬', 'coding-school':'코딩 개발 부트캠프 프로그래밍 교육',
  'coffee-roaster':'카페 커피 로스터리 원두 로스팅', 'comedy-club':'코미디 공연장 소극장 스탠드업', community:'커뮤니티 동호회 모임 동아리',
  'construction-company':'건설 시공 건축 공사', 'cooking-school':'요리 쿠킹 클래스 요리 교실', coworking:'공유 오피스 코워킹 스터디카페 작업실 대관',
  'creative-agency':'에이전시 광고 대행사 크리에이티브', 'dance-studio':'댄스 무용 춤 발레', daycare:'어린이집 유치원 돌봄 키즈',
  'design-studio':'디자인 스튜디오 디자이너 포트폴리오', 'driving-school':'운전 학원 운전면허', 'electric-moped':'전기 오토바이 스쿠터 이륜차',
  'electric-scooter':'킥보드 전동 킥보드', electrician:'전기 공사 전기 기사 설비', event:'행사 컨퍼런스 세미나 밋업 해커톤 스터디',
  'farm-delivery':'농장 농산물 직송 꾸러미 정기 배송 과일 채소', 'fashion-brand':'패션 의류 옷 브랜드', 'film-festival':'영화제 페스티벌 축제',
  'fitness-app-landing-page':'운동 앱 헬스 앱 피트니스 앱', fitness:'헬스 헬스장 피트니스 PT 체육관', florist:'꽃집 플라워 꽃 화원',
  'football-club':'축구 구단 스포츠 클럽 풋살', genealogy:'족보 가계도 기록 아카이브', glamping:'글램핑 캠핑 캠핑장 펜션',
  'graphic-design-studio':'그래픽 디자인 일러스트 브랜딩', 'group-fitness':'크로스핏 그룹 운동 스피닝 클라이밍', 'hair-salon':'미용실 헤어 살롱 바버샵 이발',
  'hardware-store':'철물점 공구 자재', 'home-renovation':'리모델링 인테리어 시공 집수리', 'ice-cream-shop':'아이스크림 젤라또 빙수 디저트',
  'interior-design':'인테리어 디자인 실내 공간 디자인', 'it-support':'IT 지원 유지보수 컴퓨터 수리 전산', jewelry:'주얼리 보석 반지 귀금속 액세서리',
  'korean-restaurant':'한식 한식당 식당 밥집 고깃집 국밥 분식', landscaping:'조경 정원 가드닝', 'language-course':'어학 회화 영어 강의 온라인 강의',
  'language-school':'어학원 외국어 학원 학원', 'law-firm':'법률 변호사 법무법인 법무사', 'lighting-store':'조명 가구 리빙 소품',
  'marketing-agency':'마케팅 홍보 대행 컨설팅', 'modeling-agency':'모델 에이전시 엔터 매니지먼트', 'mortgage-broker':'대출 금융 보험 부동산 중개',
  'motion-design-studio':'모션 영상 제작 프로덕션 영상', 'movie-theater':'영화관 극장 상영', museum:'박물관 전시관 기념관',
  'music-school':'음악 학원 피아노 기타 레슨 실용음악', 'nail-salon':'네일 네일샵 속눈썹 뷰티 왁싱', nonprofit:'비영리 후원 기부 재단 봉사',
  'outdoor-gear-rental':'캠핑 장비 등산 장비 대여 아웃도어', perfumery:'향수 향 디퓨저 캔들 화장품', 'pet-boarding':'애견 호텔 반려동물 펫 유치원 미용',
  pharmacy:'약국 약 건강', 'pilates-studio':'필라테스 요가 스튜디오', pizzeria:'피자 화덕 이탈리안 파스타',
  planetarium:'천문대 과학관 체험관', plumber:'배관 누수 설비 수리 기사', podcast:'팟캐스트 라디오 방송 뉴스레터',
  podiatrist:'병원 의원 정형외과 클리닉 진료 치과 한의원 피부과 내과 검진', 'pottery-studio':'도자기 공방 원데이 클래스 공예', 'print-shop':'인쇄 출력 명함 현수막',
  'print-studio':'판화 리소 인쇄 스튜디오 독립출판 책방', 'product-landing-page':'제품 소개 상품 출시 신제품', 'repair-shop':'수리 수선 정비 카센터',
  restaurant:'레스토랑 다이닝 식당 맛집 예약', 'roller-rink':'롤러 스케이트 아이스링크', 'running-race':'마라톤 러닝 대회 달리기',
  'saas-landing-page':'서비스 소개 SaaS 솔루션 스타트업 구독 요금', sauna:'사우나 찜질방 스파 목욕', 'self-storage':'창고 보관 이사 물류',
  'smart-home':'스마트홈 가전 IoT 기기', 'sneaker-store':'신발 스니커즈 운동화', 'speech-therapist':'언어치료 상담 심리 치료 센터',
  'stationery-shop':'문구 문구점 소품샵 굿즈', stonemason:'석재 석공 공방 목공', 'streetwear-brand':'스트릿 의류 브랜드 굿즈 편집숍',
  'swimming-pool':'수영장 수영 수영 강습', tailor:'맞춤 정장 양복 수선 한복', 'tile-store':'타일 매장 건축 자재 벽지',
  'toy-store':'장난감 완구 키즈 유아용품', 'trampoline-park':'트램폴린 키즈카페 놀이 방방', 'travel-agency':'여행사 여행 투어 패키지',
  veterinary:'동물병원 수의사 반려동물 진료', 'water-park':'워터파크 물놀이 놀이공원 테마파크', 'wedding-planner':'웨딩 결혼 예식 스냅 돌잔치',
  'wellness-studio':'명상 마사지 테라피 웰니스 피부 관리 에스테틱'
};
const gh=(...args)=>execFileSync('gh',['api',...args],{encoding:'utf8',maxBuffer:32*1024*1024});
const repos=JSON.parse('['+gh('users/8bsite/repos?per_page=100','--paginate','--jq','.[] | select(.license.spdx_id=="MIT" and (.name|test("-template$"))) | {name,default_branch}').trim().split('\n').join(',')+']');
const rows=[];
for(const {name,default_branch} of repos){
  const id=name.replace(/-website-template$|-template$/,'');
  if(!terms[id]){console.error('no search words for',id);continue;}
  const sha=gh('repos/8bsite/'+name+'/commits/'+default_branch,'--jq','.sha').trim();
  const files=gh('repos/8bsite/'+name+'/git/trees/'+sha,'--jq','.tree[] | select(.path=="index.html") | .size').trim();
  if(!/^[0-9a-f]{40}$/.test(sha)||!files)continue;
  rows.push({id,repo:name,sha,size:Number(files),terms:[...terms[id].split(' '),...id.split('-').filter(word=>word.length>3)]});
}
writeFileSync(fileURLToPath(new URL('../bridge/site-templates.json',import.meta.url)),JSON.stringify({owner:'8bsite',license:'MIT',copyright:'Copyright (c) 2026 8B (https://8b.com)',importedAt:new Date().toISOString().slice(0,10),templates:rows},null,1)+'\n');
console.log(rows.length,'templates');
