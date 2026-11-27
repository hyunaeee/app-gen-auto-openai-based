(() => {
  'use strict';
  // The wireframe uses the same fictional stores and catalog as app-f.txt.
  const catalog=[
    {name:'모퉁이책방',detail:'성북동 · 에세이와 짧은 소설',books:[
      ['골목을 걷는 문장들','한여름 지음 · 낮은책'],['밤 우체국에서','윤새봄 지음 · 등불문고'],['찻잔의 자리','문다정 지음 · 작은식탁']
    ]},
    {name:'초록문서점',detail:'정릉동 · 식물과 자연 관찰',books:[
      ['고사리의 안부','이보리 지음 · 그늘숲'],['씨앗을 세는 저녁','강솔 지음 · 한뼘밭'],['이끼가 그린 지도','송해준 지음 · 돌틈']
    ]},
    {name:'물결서가',detail:'연남동 · 여행기와 사진집',books:[
      ['마지막 배가 닿는 곳','장은파 지음 · 항구의책'],['창가의 여행자','백지안 지음 · 완행열차'],['물때를 적는 노트','오유경 지음 · 물가출판']
    ]}
  ];
  const shops=catalog.map(({name,detail,books})=>({name,detail,children:books.map(([title])=>title)}));
  const newBooks=catalog.flatMap(({books})=>books.map(([name,detail])=>({name,detail,children:[]})));
  const [home,releases,shelf]=['우리 동네 서점','서점의 신간','내 책장'];
  const spec={
    name:'동네책방',
    description:'서울의 독립서점을 둘러보고 읽고 싶은 신간을 책장에 담습니다.',
    audience:'독립서점을 찾는 독자',features:['서점 탐색','신간 확인','책장에 담기'],
    screens:[home,releases,shelf],
    userFlow:[
      {screen:home,action:'서점을 골라 그곳의 신간을 봅니다.',trigger:{kind:'item',label:'서점 선택'}},
      {screen:releases,action:'읽고 싶은 책을 책장에 담습니다.',trigger:{kind:'button',label:'책장에 담기'}},
      {screen:shelf,action:'방금 담은 책을 확인합니다.',trigger:{kind:'none',label:''}}
    ],
    sampleData:{reason:'서점 세 곳에 서로 다른 신간을 세 권씩 준비했습니다.',collections:[
      {id:'shops',screen:home,kind:'related',saved:'children',records:shops},
      {id:'releases',screen:releases,kind:'list',saved:'records',records:newBooks}
    ]}
  };
  const project={id:'public-bookshop-wireframe',target:'ios',wireLayout:0};
  globalThis.OfficeBookshopWireSample=Object.freeze({spec});
  const board=globalThis.document?.getElementById('sample-board');
  if(board)globalThis.OfficeBoard.mount(board,project,spec,{platform:'ios',kitId:'ionic'},{embedded:true,wireframe:true});
})();
