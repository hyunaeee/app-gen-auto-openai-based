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
    for(const file of ['ui-kit-data','ui-kits','gallery-references','screen-components','map-runtime','ui-mock-reference','visual-assets','engine']){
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
    const artChecks=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
      const slot={id:'book-icon',kind:'icon',screen:'목록',subject:'책',alt:'책 아이콘',aspect:'square'};
      const p=OfficeEngine.createProject('도서 목록','auto','ios');
      Object.assign(p,{stage:4,visualAssetsVersion:1,designKit:null,generatedSpec:{screens:[slot.screen],visualAssets:[slot]},visualAssetFiles:{
        [slot.id]:{assetId:slot.id,alt:slot.alt,provider:'higgsfield',model:'nano_banana_pro',workspaceType:'private',stage:'visual-asset',dataUrl:canvas.toDataURL()}}});
      async function check(extra){
        p.generatedHtml='<!doctype html><html><head><title>도서 목록</title><meta name="viewport" content="width=device-width"></head><body><section data-office-screen="0"><h1>도서 목록</h1><img width="64" height="64" data-mo-asset="book-icon">'+extra+'</section></body></html>';
        const result=await OfficeEngine.verifyArtifact(p);return result.checks.find(r=>r.label==='실제 이미지 표시');
      }
      return {managed:await check('<button><svg width="24" height="24"></svg>찾기</button>'),chart:await check('<figure data-mo-data-chart><svg width="80" height="64"></svg></figure>'),
        svg:await check('<svg width="64" height="64"></svg>'),css:await check('<div class="thumbnail" style="width:80px;height:60px;background:blue"></div>'),
        emoji:await check('<span style="display:block;width:64px;height:64px;font-size:52px">📚</span>')};
    });
    for(const key of ['managed','chart'])assert.equal(artChecks[key]?.ok,true,JSON.stringify(artChecks[key]));
    for(const key of ['svg','css','emoji'])assert.equal(artChecks[key]?.ok,false,JSON.stringify(artChecks[key]));
    const keylines=await page.evaluate(async()=>{
      const p=OfficeEngine.createProject('전시표 목록','auto','ios');
      const html=(offset)=>'<!doctype html><html><head><title>전시표</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="mo-ui-reference" content="1"><style>'+OfficeDesignLibrary.screenGridCSS+'body{margin:0}</style></head><body><main data-office-screen="0" class="mo-screen-grid"><h1 data-mo-keyline="content">전시표</h1><button data-mo-keyline="content" style="margin-inline-start:'+offset+'px">보관</button></main></body></html>';
      const inspect=offset=>OfficeEngine.verifyArtifact({...p,generatedHtml:html(offset)}).then(v=>v.checks);
      return {aligned:await inspect(0),shifted:await inspect(12)};
    });
    for(const device of ['모바일','데스크톱']){
      assert.equal(keylines.aligned.find(row=>row.label==='화면 그리드 · '+device)?.ok,true);
      assert.equal(keylines.aligned.find(row=>row.label==='콘텐츠 키라인 · '+device)?.ok,true);
      assert.match(keylines.shifted.find(row=>row.label==='콘텐츠 키라인 · '+device)?.detail,/12\.0px/);
    }
    console.log('Verified route-specific art direction, measured contrast and navigation icons, and legacy output compatibility.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
