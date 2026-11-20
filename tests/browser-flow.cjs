// Run with Playwright installed and both local servers running against the enrolled account.
// Model endpoints are fixtures. The browser, owner bridge, cookie gate, IndexedDB and export are real.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const base=process.env.OFFICE_TEST_URL||'http://127.0.0.1:4318', local='http://127.0.0.1:4317';
    // Synthetic UI projects must never enter the signed-in owner's PC backup.
    const testRecords=new Map();
    const mockVault=async route=>{
      const kind=route.request().url().split('/').pop();
      const body=route.request().postDataJSON()||{}, old=testRecords.get(body.id);
      let payload, status=200;
      if(kind==='list')payload={records:[...testRecords.values()].map(({id,revision,tag})=>({id,revision,tag}))};
      else if(kind==='get')payload={record:old};
      else if((old?.tag??null)!==body.base){status=409;payload={code:'vault_conflict'};}
      else{
        const tag=createHash('sha256').update(Buffer.from(body.iv,'base64')).update(Buffer.from(body.data,'base64')).digest('hex');
        const record={id:body.id,revision:body.revision,iv:body.iv,data:body.data,tag};
        testRecords.set(body.id,record);payload={record};
      }
      await route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':base},body:JSON.stringify(payload)});
    };
    await page.context().route(local+'/api/vault/**',mockVault);
    const isolateCloud=ctx=>ctx.route(base+'/api/project-vault/**',mockVault);
    await isolateCloud(page.context());
    if(base.startsWith('https://'))await page.context().grantPermissions(['local-network-access'],{origin:base});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.goto(base);
    await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).waitFor();
    const keyColor=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--key').trim());
    assert.equal(await keyColor(),'#85dbc0');
    await page.evaluate(()=>localStorage.setItem('little-office.key-color.v1','#658cff'));
    await page.reload();
    assert.equal(await keyColor(),'#85dbc0');
    assert.equal(await page.getByRole('button',{name:'스튜디오 키컬러 선택'}).count(),0);
    assert.match(await page.title(),/나오너/);
    const tagline=/나오너\s*쓰면\s*[,，]?\s*나오나\s*\?/;
    assert.match(await page.locator('body').innerText(),tagline);
    const campaign=page.locator('img.campaign-image');
    await campaign.waitFor({state:'visible'});
    await campaign.evaluate(img=>img.decode());
    assert.ok(await campaign.evaluate(img=>img.naturalWidth>0&&img.naturalHeight>0));
    const radioGroup=page.getByRole('radiogroup');
    const mobileDev=radioGroup.getByRole('radio',{name:'모바일 개발자',exact:true});
    const analyst=radioGroup.getByRole('radio',{name:'데이터 분석가',exact:true});
    assert.equal(await radioGroup.getByRole('radio').count(),15);
    await page.setViewportSize({width:390,height:844});
    await mobileDev.click();
    assert.equal(await mobileDev.getAttribute('aria-checked'),'true');
    await mobileDev.press('End');
    assert.equal(await analyst.getAttribute('aria-checked'),'true');
    assert.ok(await analyst.evaluate(r=>document.activeElement===r));
    assert.doesNotMatch(await radioGroup.innerText(),/로이|해솔/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await page.evaluate(()=>window.OfficeTheme.selected),'#85dbc0');
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:path.join(os.tmpdir(),'naoner-gate.png')});
    await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).click();
    await page.getByRole('heading',{name:'스튜디오 홈'}).waitFor({timeout:45000});
    assert.equal(await keyColor(),'#85dbc0');
    assert.equal(await page.getByRole('button',{name:'스튜디오 키컬러 선택'}).count(),0);
    await page.screenshot({path:path.join(os.tmpdir(),'naoner-dashboard.png')});
    const probeRows=await page.evaluate(async()=>{
      const rule=document.createElement('style');
      rule.textContent='iframe {display:none!important}';
      document.head.append(rule);
      try {
        const candidate=OfficeEngine.createProject('숫자 증가','guided','web');
        candidate.generatedHtml='<!doctype html><html><head><title>Counter</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>main{position:fixed;inset:0}</style></head><body><main><button id="add">+</button><output id="count">0</output></main><script>document.querySelector("#add").onclick=()=>document.querySelector("#count").textContent="1"</script></body></html>';
        candidate.acceptanceTests=[{label:'증가',steps:[{action:'click',selector:'#add'},{action:'assertText',selector:'#count',value:'1'}]}];
        return (await OfficeEngine.verifyArtifact(candidate)).checks;
      } finally { rule.remove(); }
    });
    assert.equal(probeRows.find(row=>row.label==='브라우저 렌더링')?.ok,true);
    assert.match(probeRows.find(row=>row.label==='모바일 가로 너비')?.detail,/^375px/);
    assert.equal(probeRows.find(row=>row.label==='기능 · 증가')?.ok,true);
    if(process.env.OFFICE_LIVE_BROWSER==='1'){
      await page.locator('#brief').fill('혼자 쓰는 한국어 카운터 웹앱. 한 화면에 현재 숫자, 1 증가 버튼과 0으로 초기화 버튼만 필요합니다. 새로고침 시 0부터 시작합니다.');
      await page.getByRole('button',{name:'제작 시작'}).click();
      let previous='';
      for(let n=0;n<120;n++){
        const state=await page.locator('.stage-panel header h2').textContent({timeout:20000});
        if(state!==previous){console.log('Live stage: '+state);previous=state;}
        if(await page.locator('.issue').count())throw new Error(await page.locator('.issue').innerText());
        if(await page.getByRole('heading',{name:'배포 인계'}).count())break;
        await page.waitForTimeout(5000);
      }
      await page.getByRole('heading',{name:'배포 인계'}).waitFor({timeout:1000});
      assert.ok(await page.locator('.report a').count()>0);
      const ready=page.waitForEvent('download');
      await page.getByRole('button',{name:'패키지 다운로드'}).click();
      assert.match((await ready).suggestedFilename(),/\.zip$/);
      assert.deepEqual(errors,[]);
      console.log('Passed real subscription, source generation, runtime checks, verified research and ZIP export.');
      return;
    }
    const fixture=await page.evaluate(()=>window.OfficeEngine.renderArtifact(window.OfficeEngine.createProject('읽은 책을 기록하는 앱','auto','web')));
    await page.getByRole('button',{name:'전체 15명 보기'}).click();
    assert.equal(await page.locator('.crew-card').count(),15);
    await page.locator('[data-member="moa"].crew-card').click();
    assert.match(await page.locator('.crew-feature').innerText(),/비주얼·모션 디자이너/);
    assert.doesNotMatch(await page.locator('.crew-feature').innerText(),/모아의|모아\s*[·•]/);
    await page.reload();
    await page.locator('.crew-feature').waitFor();
    assert.match(await page.locator('.crew-feature').innerText(),/힉스필드|Higgsfield/i);
    await page.getByRole('button',{name:'스튜디오 홈'}).click();
    const results={plan:{available:true,spec:{name:'책 기록장',audience:'독자',description:'책과 독서 감상을 기록합니다.',features:['책 등록','감상 메모'],screens:['책 목록','새 기록']},questions:[{id:'audience',label:'주로 누가 사용하나요?',options:['혼자','친구와 함께']}],recommendations:{answers:[{id:'audience',value:'혼자'}],wireLayout:1,designSlot:1,reason:'개인 독서 기록에 집중합니다.'}},build:{available:true,html:fixture},review:{available:true,summary:'시험용 검수 결과',sources:[{title:'Vercel',url:'https://vercel.com/docs/deployments',claim:'시험 자료'}],verified:true,outstanding:['계정 연결'],reviewedAt:new Date().toISOString()}};
    await page.route(/\/api\/(?:plan|build|review)$/,async route=>{
      const kind=route.request().url().split('/').pop();
      await route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'POST,OPTIONS'},body:JSON.stringify(results[kind])});
    });
    await page.getByRole('button',{name:'질문하며 진행'}).click();
    await page.locator('#brief').fill('독서 기록과 감상 메모를 만드는 앱');
    await page.getByRole('button',{name:'제작 시작'}).click();
    await page.getByRole('button',{name:'혼자',exact:true}).click();
    await page.getByRole('button',{name:'기획 확정'}).click();
    await page.getByRole('button',{name:'사이드 탐색'}).click();
    await page.reload();
    await page.getByRole('button',{name:'와이어프레임 승인'}).click();
    await page.getByRole('button',{name:'검수 확인'}).click();
    await page.getByRole('button',{name:'다른 5개 보기'}).click();
    assert.equal(await page.locator('.design').count(),5);
    await page.locator('.project-key').filter({hasText:/흑백/}).waitFor();
    await page.getByRole('button',{name:'색 조합 고르기'}).click();
    const paletteDialog=page.locator('#color-dialog');
    await paletteDialog.getByRole('radio',{name:'직접 선택',exact:true}).check();
    await page.getByRole('textbox',{name:'HEX 색상 코드'}).fill('#FF5500');
    const firstChoices=await paletteDialog.locator('[data-palette]').evaluateAll(rows=>rows.map(row=>row.dataset.palette));
    await paletteDialog.locator('[data-more]').click();
    const moreChoices=await paletteDialog.locator('[data-palette]').evaluateAll(rows=>rows.map(row=>row.dataset.palette));
    assert.equal(moreChoices.length,4);
    assert.ok(moreChoices.every(id=>!firstChoices.includes(id)));
    await paletteDialog.locator('[data-palette]').nth(2).click();
    const selectedColors=await paletteDialog.locator('.palette-values code').allTextContents();
    assert.equal(selectedColors[2],'#FF5500');
    await page.getByRole('button',{name:'이 조합 적용'}).click();
    await page.locator('.project-key').filter({hasText:/ff5500/i}).waitFor();
    await page.reload();
    await page.getByRole('button',{name:'색 조합 고르기'}).click();
    assert.deepEqual(await paletteDialog.locator('.palette-values code').allTextContents(),selectedColors);
    assert.equal(await paletteDialog.locator('[data-palette][aria-pressed=true]').getAttribute('data-palette'),moreChoices[2]);
    await paletteDialog.getByRole('button',{name:'취소'}).click();
    assert.equal(await keyColor(),'#85dbc0');
    await page.locator('.design').nth(3).click();
    await page.getByRole('button',{name:'이 디자인으로 제작'}).click();
    await page.getByRole('button',{name:'최종 검수 실행'}).click();
    await page.getByRole('heading',{name:'배포 인계'}).waitFor({timeout:15000});
    let download=page.waitForEvent('download');
    await page.getByRole('button',{name:'패키지 다운로드'}).click();
    assert.match((await download).suggestedFilename(),/\.zip$/);
    await page.getByRole('button',{name:'스튜디오 홈'}).click();
    await page.getByRole('button',{name:'알아서 진행'}).click();
    await page.locator('#brief').fill('읽은 책과 완독 일자를 기록하는 안드로이드 앱');
    await page.getByRole('button',{name:'제작 시작'}).click();
    await page.getByRole('heading',{name:'배포 인계'}).waitFor({timeout:20000});
    await page.getByRole('link',{name:'Google Play Console 로그인'}).waitFor();
    const lastProjectUrl=page.url();
    await page.getByRole('button',{name:'스튜디오 홈'}).click();
    await page.getByRole('button',{name:'최근 작업 이어가기'}).click();
    assert.equal(page.url(),lastProjectUrl);
    const fresh=await browser.newContext();
    if(base.startsWith('https://'))await fresh.grantPermissions(['local-network-access'],{origin:base});
    await fresh.route(local+'/api/vault/**',mockVault);
    await isolateCloud(fresh);
    const restored=await fresh.newPage();
    const id=new URL(lastProjectUrl).hash.split('/').pop(), backup=testRecords.get(id);
    assert.ok(backup);
    testRecords.delete(id);
    await restored.goto(lastProjectUrl);
    await restored.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).click();
    await restored.getByRole('heading',{name:'프로젝트를 찾는 중입니다'}).waitFor();
    assert.equal(restored.url(),lastProjectUrl);
    testRecords.set(id,backup);
    await restored.getByRole('button',{name:'다시 동기화'}).click();
    await restored.getByRole('link',{name:'Google Play Console 로그인'}).waitFor();
    assert.equal(restored.url(),lastProjectUrl);
    await fresh.close();
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
    await page.getByRole('button',{name:'메뉴',exact:true}).click();
    await page.getByRole('button',{name:'로그아웃'}).click();
    await page.getByRole('button',{name:'내 PC 계정으로 작업실 열기'}).waitFor();
    assert.equal(await page.locator('#brief').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Passed: campaign image, role navigation, theme, owner login, guided choices, refresh, next 5, source ZIP, autonomous Android workflow, mobile, logout.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
