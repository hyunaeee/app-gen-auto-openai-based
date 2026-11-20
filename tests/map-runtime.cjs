const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const page=await context.newPage();
    await context.route('https://studio-test.example/',route=>route.fulfill({contentType:'text/html',body:'<main>검수</main>'}));
    await page.goto('https://studio-test.example/');
    for(const file of ['ui-kit-data','ui-kits','web-references','gallery-references','map-runtime','engine']){
      await page.addScriptTag({path:path.join(__dirname,'../dist/'+file+'.js')});
    }
    const inspected=await page.evaluate(async()=>{
      const project=OfficeEngine.createProject('장소 지도','guided','web');
      project.designIndex=3;
      project.composition={id:3,layout:'sidebar',version:1};
      const review=await OfficeEngine.verifyArtifact(project);
      project.browserReview=review;
      const files=OfficeEngine.packageFiles(project);
      return {checks:review.checks,html:OfficeEngine.renderArtifact(project),config:files['vercel.json']};
    });
    for(const name of ['지도 핀 선택과 이동','핵심 작업 실행','후보 레이아웃 · 모바일','후보 레이아웃 · 데스크톱']){
      assert.ok(inspected.checks.some(row=>row.ok&&row.label===name),JSON.stringify(inspected.checks));
    }
    assert.ok(inspected.config.includes('https://www.openstreetmap.org/export/embed.html'));
    const app='https://test-map.example/app';
    await context.route(app,route=>route.fulfill({contentType:'text/html',body:inspected.html}));
    const osm=[];
    await context.route('https://www.openstreetmap.org/**',route=>{
      osm.push(new URL(route.request().url()));
      return route.fulfill({contentType:'text/html',body:'<main>OSM embed fixture</main>'});
    });
    await page.goto(app);
    const form=page.locator('.mo-map-form');
    await form.getByLabel('장소 이름').fill('저장 위치');await form.getByLabel('위도').fill('37.42');await form.getByLabel('경도').fill('126.52');
    await form.getByRole('button',{name:'핀 추가'}).click();
    assert.equal(osm.length,0);
    await page.getByRole('button',{name:'거리 지도 열기'}).click();
    await page.frameLocator('.mo-map-embed iframe').getByText('OSM embed fixture').waitFor();
    assert.equal(osm[0].pathname,'/export/embed.html');assert.equal(osm[0].searchParams.get('marker'),'37.42,126.52');
    await page.reload();await page.locator('.mo-map-pins').getByRole('button',{name:/저장 위치 ·/}).click();
    await context.setOffline(true);
    await page.getByRole('button',{name:'거리 지도 열기'}).click();
    assert.equal(await page.locator('.mo-map-embed iframe').count(),0);
    assert.ok(await page.locator('.mo-map-status').innerText().then(value=>value.includes('오프라인')));
    await page.getByRole('button',{name:'저장 위치 삭제'}).click();
    assert.equal(await page.locator('.mo-map-pins li').count(),0);
    await context.setOffline(false);
    const spa='https://test-map.example/dynamic';
    const routing='document.addEventListener("click",e=>{const m=document.querySelector("main");if(e.target.id==="openMap")m.innerHTML="<section id=map data-office-screen=1><button id=back>Back</button></section>";if(e.target.id==="back")m.innerHTML="<button id=openMap>Map</button>";});';
    await page.goto('https://studio-test.example/');
    await page.addScriptTag({path:path.join(__dirname,'../dist/map-runtime.js')});
    const dynamic=await page.evaluate(script=>OfficeMaps.apply('<!doctype html><html><head><title>여행</title></head><body><main><button id=openMap>Map</button></main><script>'+script+'</script></body></html>'),routing);
    await context.route(spa,route=>route.fulfill({contentType:'text/html',body:dynamic}));await page.goto(spa);
    assert.equal(await page.locator('.mo-place-map').count(),0);
    for(let i=0;i<2;i++){
      await page.locator('#openMap').click();
      await page.frameLocator('#map .mo-map-embed iframe').getByText('OSM embed fixture').waitFor();
      assert.equal(osm.at(-1).searchParams.has('marker'),false);
      assert.equal(await page.locator('.mo-place-map').count(),1);
      await page.locator('#back').click();assert.equal(await page.locator('.mo-place-map').count(),0);
    }
    console.log('Passed generated map geometry, both viewport probes, exported CSP, consented embed, persistence and offline controls.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
