const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

async function main(){
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.route('https://wire-screen.test/',route=>route.fulfill({contentType:'text/html',body:'<main id="board"></main>'}));
    await page.goto('https://wire-screen.test/');
    await page.addScriptTag({path:path.join(__dirname,'../dist/design-board.js')});
    const docs=await page.evaluate(()=>{
      const screens=['서점 지도','신간 목록','책 상세','감상 작성','독서 통계','원고 업로드','지난 기록'];
      const featureDetails=[
        {screen:screens[3],name:'감상 쓰기',action:'책의 감상을 작성한다',sourceIds:['review']},
        {screen:screens[4],name:'읽은 분량',action:'독서량을 살펴본다',sourceIds:['log']}
      ];
      const dataSources=[{id:'review',method:'manual',fields:['책 제목','감상']},{id:'log',method:'feed',fields:['읽은 쪽수']}];
      const collection=screen=>({screen,records:[
        {name:'섬의 저녁',detail:'작은 섬에 남은 기록',children:['첫 번째 장','두 번째 장']},
        {name:'도시의 정원',detail:'도시의 식물 안내'},
        {name:'바다의 길',detail:'항해 기록'}
      ]});
      const spec={name:'동네책방',screens,features:['독서량 분석'],featureDetails,dataSources,
        userFlow:[{screen:screens[0],action:'근처 서점을 지도에서 찾는다'},{screen:screens[3],action:'책의 감상을 작성한다'}],
        sampleData:{collections:[collection(screens[1]),collection(screens[2])]},
        visualAssets:[{screen:screens[1],kind:'illustration',alt:'표지 그림'},{screen:screens[2],kind:'photo',alt:'이 책의 표지'}]};
      const release=OfficeBoard.mount(document.querySelector('#board'),{id:'wire-screens',target:'web'},spec,
        {name:'Design',colors:['#ff00ff','#ffffff','#00ff00']},{wireframe:true});
      const result=[...document.querySelectorAll('.board-frame iframe')].map(f=>f.srcdoc);
      release();
      return result;
    });
    assert.equal(docs.length,7);
    const parsed=await page.evaluate(docs=>docs.map(source=>{
      const root=new DOMParser().parseFromString(source,'text/html').querySelector('main');
      return {type:root.dataset.view,text:root.textContent,rows:[...root.querySelectorAll('.wf-item strong')].map(el=>el.textContent),
        fields:[...root.querySelectorAll('.field-label')].map(el=>el.textContent),images:root.querySelectorAll('.wf-media').length};
    }),docs);
    assert.deepEqual(parsed.map(doc=>doc.type),['map','list','detail','form','metrics','upload','list']);
    assert.deepEqual(parsed[1].rows,['섬의 저녁','도시의 정원','바다의 길']);
    assert.equal(parsed[1].images,3);assert.match(parsed[1].text,/예시 데이터/);
    assert.match(parsed[2].text,/이 책의 표지/);assert.match(parsed[2].text,/섬의 저녁.*작은 섬에 남은 기록/);
    assert.deepEqual(parsed[2].rows,['첫 번째 장','두 번째 장']);
    assert.deepEqual(parsed[3].fields,['책 제목','감상']);assert.doesNotMatch(parsed[3].text,/읽은 쪽수/);
    assert.match(parsed[4].text,/읽은 쪽수/);assert.doesNotMatch(parsed[4].text,/\d%|[0-9]건/);
    assert.match(parsed[5].text,/파일 선택/);assert.deepEqual(parsed[6].rows,['제목']);
    for(const doc of docs)assert.doesNotMatch(doc,/<script|<iframe|#ff00ff|#00ff00|src="https?:/i);
    const legacy=await page.evaluate(()=>{
      const screens=['우리 동네 서점','신간 상세','내 책장','홈'];
      const actions=['근처 서점을 고른다','책장에 담는다','책을 읽고 메모를 작성한다','메모를 작성한다'];
      const spec={name:'동네책방',features:['서점 찾기','관심 도서 저장'],screens,userFlow:screens.map((screen,i)=>({screen,action:actions[i]}))};
      const release=OfficeBoard.mount(document.querySelector('#board'),{id:'old-plan',target:'web'},spec,{}, {wireframe:true});
      const result=[...document.querySelectorAll('.board-frame iframe')].map(frame=>{
        const doc=new DOMParser().parseFromString(frame.srcdoc,'text/html');
        const main=doc.querySelector('main');
        return {type:main.dataset.view,action:main.querySelector('.action')?.textContent,media:main.querySelectorAll('.wf-media').length,
          heading:main.querySelector('h2')?.textContent,description:main.querySelector('.wf-description strong')?.textContent,
          item:main.querySelector('.wf-item strong')?.textContent,cover:main.querySelector('.wf-figure')?.dataset.aspect};
      });
      release();return result;
    });
    assert.deepEqual(legacy.map(screen=>screen.type),['list','detail','list','home']);
    assert.equal(legacy[0].item,'서점 이름');assert.equal(legacy[0].media,3);
    assert.equal(legacy[1].cover,'portrait');assert.equal(legacy[1].heading,'도서명');
    assert.equal(legacy[1].description,'책 소개');assert.equal(legacy[1].action,'책장에 담기');
    assert.equal(legacy[2].item,'도서명');assert.equal(legacy[2].action,'메모 작성');
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:820});
      await page.setContent(docs[0]);
      const metrics=await page.evaluate(()=>({height:document.querySelector('.wf-map').getBoundingClientRect().height,
        overflow:document.documentElement.scrollWidth>innerWidth}));
      assert.ok(metrics.height>=190);assert.equal(metrics.overflow,false);
    }
    console.log('Verified seven project-specific wireframes, real sample labels, scoped form fields, and offline maps across three viewport sizes.');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
