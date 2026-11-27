const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const {artDirection}=await import('../bridge/art-direction.mjs');
  const routes=[{index:0,screen:'일정',kind:'event-card'},{index:1,screen:'참가 신청',kind:'form-section'}];
  const direction=artDirection({screenComponents:routes,design:{layout:'sidebar'}});
  assert.deepEqual(direction.routes.map(r=>r.kind),['event-card','form-section']);
  assert.notEqual(direction.routes[0].arrangement,direction.routes[1].arrangement);
  assert.match(direction.layout,/column/);
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage();
    await page.route('https://studio.test/',route=>route.fulfill({contentType:'text/html',body:'<title>Studio</title>'}));
    await page.goto('https://studio.test/');
    for(const file of ['ui-kit-data','ui-kits','gallery-references','screen-components','map-runtime','engine']){
      await page.addScriptTag({path:path.join(__dirname,'../dist',file+'.js')});
    }
    const cases=await page.evaluate(async()=>{
      const audit=async(marker,color,size)=>{
        const source='<!doctype html><html><head><title>신간</title><meta name="viewport" content="width=device-width,initial-scale=1">'+marker+
          '</head><body style="background:white"><section data-office-screen="0"><h1>신간</h1><span class="mo-chip" style="background:white;color:'+color+'">에세이</span>'+
          '<nav><button>책장<span data-mo-icon="book"><svg width="'+size+'" height="'+size+'"></svg></span></button></nav></section></body></html>';
        const project=OfficeEngine.createProject('책장','auto','ios');
        project.generatedHtml=source;
        return (await OfficeEngine.verifyArtifact(project)).checks;
      };
      const mark='<meta name="mo-art-direction" content="1">';
      return {legacy:await audit('','#fafafa',12),poor:await audit(mark,'#fafafa',12),good:await audit(mark,'#19353b',22)};
    });
    for(const name of ['버튼·라벨 글자 대비','탐색 아이콘 크기']){
      assert.equal(cases.legacy.find(check=>check.label===name),undefined);
      assert.equal(cases.poor.find(check=>check.label===name)?.ok,false);
      assert.equal(cases.good.find(check=>check.label===name)?.ok,true);
    }
    console.log('Verified route-specific art direction, measured contrast and navigation icons, and legacy output compatibility.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
