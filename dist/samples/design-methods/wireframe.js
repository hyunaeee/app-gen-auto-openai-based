(() => {
  'use strict';
  // These records are excerpted from the fictional catalog in app-f.txt.
  const shops=[
    {name:'모퉁이책방',detail:'성북동 · 에세이와 짧은 소설'},
    {name:'초록문서점',detail:'정릉동 · 식물과 자연 관찰'},
    {name:'물결서가',detail:'연남동 · 여행기와 사진집'}
  ];
  const newBooks=[
    {name:'골목을 걷는 문장들',detail:'한여름 지음 · 낮은책'},
    {name:'밤 우체국에서',detail:'윤새봄 지음 · 등불문고'},
    {name:'찻잔의 자리',detail:'문다정 지음 · 작은식탁'}
  ];
  const [home,releases,shelf]=['우리 동네 서점','서점의 신간','내 책장'];
  const spec={
    name:'동네책방',
    description:'서울의 독립서점을 둘러보고 읽고 싶은 신간을 책장에 담습니다.',
    audience:'독립서점을 찾는 독자',features:['서점 탐색','신간 확인','책장에 담기'],
    screens:[home,releases,shelf],
    userFlow:[
      {screen:home,action:'서점 세 곳 중 모퉁이책방을 고릅니다.'},
      {screen:releases,action:'신간 두 권을 책장에 담고 내 책장을 엽니다.'},
      {screen:shelf,action:'모퉁이책방에서 담은 책 두 권을 확인합니다.'}
    ],
    sampleData:{collections:[
      {screen:home,records:shops},{screen:releases,records:newBooks},{screen:shelf,records:newBooks.slice(0,2)}
    ]}
  };
  const project={id:'public-bookshop-wireframe',target:'ios',wireLayout:0};
  window.OfficeBoard.mount(document.getElementById('sample-board'),project,spec,{platform:'ios',kitId:'ionic'},{embedded:true,wireframe:true});
})();
