(() => {
  'use strict';
  // The generator already receives a matching example from this gallery through OfficeGalleryReferences.
  const designGallery={id:'design-gallery',name:'디자인 갤러리',url:'https://hyunaeee.github.io/design-gallery/',topic:'웹·앱 디자인',pattern:'직접 만든 웹사이트와 모바일 앱의 화면 구성과 인터랙션을 한곳에서 둘러보세요.'};
  const sources = [
    {id:'lapa',name:'Lapa Ninja',url:'https://www.lapa.ninja/',topic:'랜딩 페이지',pattern:'첫 화면에 서비스의 결과물과 주요 행동을 함께 배치하고, 이어지는 섹션에서 사용 사례를 보여준다.',keywords:['랜딩','쇼핑','스토어','브랜드','포트폴리오','landing','store','product']},
    {id:'one-page',name:'One Page Love',url:'https://onepagelove.com/',topic:'한 페이지 웹사이트',pattern:'소개, 기능, 가격, 문의 중 필요한 구간을 정하고 긴 페이지에 섹션 탐색을 제공한다.',keywords:['소개','행사','홍보','요금','가격','문의','원페이지','event','pricing','portfolio']},
    {id:'curated',name:'Curated Design',url:'https://curated.design/',topic:'웹사이트 구성과 타이포그래피',pattern:'브랜드 성격에 맞춰 제목의 크기 대비와 본문 행 길이를 정하고 대표 이미지 하나로 시선을 모은다.',keywords:['브랜드','전시','기사','매거진','스튜디오','편집','editorial','magazine','brand']},
    {id:'component-gallery',name:'The Component Gallery',url:'https://component.gallery/components/',topic:'컴포넌트 비교',pattern:'검색, 필터, 탭 중 과업에 맞는 조작을 고르고 선택·오류·빈 상태를 같은 규칙으로 표현한다.',keywords:['필터','검색','목록','탭','채팅','모바일','search','filter','list','chat','app']},
    {id:'layout',name:'web.dev Layout patterns',url:'https://web.dev/patterns/layout',topic:'반응형 레이아웃',pattern:'콘텐츠의 최소 너비를 기준으로 열을 접고 좁은 화면에서도 읽기 순서와 핵심 조작을 유지한다.',keywords:['그리드','피드','갤러리','카드','반응형','모바일','grid','gallery','feed','responsive']},
    {id:'govuk',name:'GOV.UK Design System',url:'https://design-system.service.gov.uk/patterns/',topic:'가입·입력·확인 흐름',pattern:'한 번에 한 가지 결정을 묻고 필드별 오류와 제출 전 답변 확인 화면을 배치한다.',keywords:['가입','온보딩','신청','예약','결제','입력','주문','form','booking','checkout','onboarding','signup']},
    {id:'shadcn',name:'shadcn/ui Blocks',url:'https://ui.shadcn.com/blocks',topic:'대시보드와 사이드바',pattern:'자주 쓰는 탐색을 한곳에 모으고 목록의 검색·정렬·상세 열기 조작을 같은 영역에서 제공한다.',keywords:['관리','대시보드','테이블','작업실','업무','통계','admin','dashboard','table','workspace']}
  ];
  const platformNavigation={
    ios:{id:'ios-tabs',name:'Apple Human Interface Guidelines',url:'https://developer.apple.com/design/human-interface-guidelines/tab-bars',topic:'iOS 탭 탐색',pattern:'동등한 상위 화면을 오갈 때 탭 막대를 사용한다. 각 탭에 짧은 이름을 붙이고 현재 위치를 표시한다.'},
    android:{id:'android-nav',name:'Android Developers',url:'https://developer.android.com/develop/ui/compose/components/navigation-bar',topic:'Android 탐색 막대',pattern:'동등한 주요 목적지가 3~5개일 때 탐색 막대를 고려한다. 선택한 목적지를 구분하고 아이콘에 이름을 제공한다.'}
  };
  const appSources=[
    {id:'ionic-search',name:'Ionic Searchbar',url:'https://ionicframework.com/docs/api/searchbar',topic:'모바일 검색',pattern:'목록을 좁히는 검색창을 결과 가까이에 배치한다. 입력한 검색어를 지워 전체 목록으로 돌아가게 한다.',keywords:['검색','탐색','필터','찾기','search','filter','find']},
    {id:'ionic-list',name:'Ionic List',url:'https://ionicframework.com/docs/api/list',topic:'모바일 목록',pattern:'반복되는 항목을 한 줄씩 정렬한다. 관련 항목은 같은 목록에 모으고 목록의 용도를 이름으로 표시한다.',keywords:['목록','피드','메시지','채팅','list','feed','message','chat','catalog']}
  ];
  function entry({id,name,url,topic,pattern}) { return {id,name,url,topic,pattern}; }
  function select({brief='',target='web',answers={},stageRequests=[]}={}) {
    const words=[brief,...Object.values(answers||{})].join(' ').toLowerCase();
    const edits=(stageRequests||[]).filter(r=>r&&(!r.state||r.state==='applied')).map(r=>String(r.text).toLowerCase());
    const mobile=Object.hasOwn(platformNavigation,target);
    const options=mobile?[...appSources,...sources.filter(r=>r.id==='govuk')]:sources;
    const fallback=mobile?'ionic-list':'layout';
    function relevance(ref,text) { return ref.keywords.filter(term=>text.includes(term)).length; }
    function score(ref) {
      const base=relevance(ref,words)*4||(ref.id===fallback?2:ref.id==='component-gallery'?1:0);
      for(let i=edits.length-1;i>=0;i--){
        const matches=relevance(ref,edits[i]);
        if(matches)return base+1000*(i+1)+4*matches;
      }
      return base;
    }
    const ranked=options.map(ref=>({ref,score:score(ref)})).sort((a,b)=>b.score-a.score).map(r=>r.ref);
    return (mobile?[platformNavigation[target],ranked[0]]:ranked.slice(0,2)).map(entry);
  }
  globalThis.OfficeWebReferences=Object.freeze({list:()=>[entry(designGallery),...sources.map(entry),...Object.values(platformNavigation).map(entry),...appSources.map(entry)],select});
})();
