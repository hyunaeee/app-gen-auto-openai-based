// ADB is a fixture. Render the exact launcher response with CSP and execute the journey in Edge.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const {verifyAndroidEmulator}=await import('../bridge/android-emulator.mjs');
  // Resolve Android's host-loopback alias locally. Edge sends the receipt bytes and HTTP
  // framing itself, just as Chrome on the AVD does; no Playwright interception or re-encoding.
  const browser=await chromium.launch({channel:'msedge',args:['--no-proxy-server','--host-resolver-rules=MAP 10.0.2.2 127.0.0.1']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:800}});
    const errors=[];
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    page.on('pageerror',err=>errors.push(err.message));
    page.on('response',r=>{if(r.request().method()==='POST'&&r.status()>=400)errors.push('POST '+r.status());});
    const command=async(file,args)=>{
      if(args[0]==='devices')return 'emulator-5554\tdevice';
      if(args[2]==='emu')return 'BrowserFixture\nOK';
      if(args[3]==='getprop')return '1';
      if(args[3]==='pm')return 'package:/fixture.apk';
      await page.goto(args[args.indexOf('-d')+1]);return 'Starting: Intent';
    };
    const journey={label:'책 반납 처리',steps:[{action:'click',selector:'#give',value:''},{action:'assertText',selector:'#status',value:'반납됨'}]};
    const html=extra=>'<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>도서 대출</title><style>'+extra+'</style></head><body>'+
      '<button id="give">반납</button><p id="status">대출 중</p><script>give.onclick=()=>document.querySelector("#status").textContent="반납됨"</script></body></html>';
    const options={find:async()=>({adb:'adb',emulator:'emulator'}),command};
    for(const [extra,expected] of [['',true],['body:after{content:"";position:fixed;inset:0;z-index:2}',false]]){
      const result=await verifyAndroidEmulator({html:html(extra),journey},options).catch(e=>{throw Error(e.message+' '+errors.join(' · '));});
      assert.equal(result.ok,expected,result.detail);
      assert.deepEqual([result.width,result.height],[390,800]);
      assert.ok(await page.frameLocator('iframe').getByRole('button',{name:'반납'}).isVisible(),'Result tab still displays the app after disconnect');
      if(expected){
        assert.equal(result.steps.length,2);
        assert.match(result.detail,/확인한 결과 · 반납됨/);
        assert.match(result.steps.at(-1).detail,/반납됨/);
      }
      else assert.match(result.detail,/#give/);
    }
    const unrelated={label:'반납 확인하기',steps:[journey.steps[0],{action:'click',selector:'#confirm',value:''},journey.steps[1]]};
    const earlyResult=html('').replace('<p id="status">','<button id="confirm">확인</button><p id="status">');
    const late=await verifyAndroidEmulator({html:earlyResult,journey:unrelated},options);
    assert.equal(late.ok,false);
    assert.match(late.detail,/2단계 #confirm.*마지막 조작 직전/);
    const valuePlan={label:'반납 수량',steps:[journey.steps[0],{action:'assertValue',selector:'#qty',value:'1'}]};
    const valueSource=html('').replace('<p id="status">','<input id="qty" value="0" readonly><p id="status">')
      .replace('document.querySelector("#status").textContent="반납됨"','document.querySelector("#qty").value="1"');
    const value=await verifyAndroidEmulator({html:valueSource,journey:valuePlan},options);
    assert.equal(value.ok,true,value.detail);
    assert.match(value.detail,/확인한 결과 · 1$/);
    console.log('Verified the Android preview page in Edge with fixture ADB, including the sandbox, observed result, covered control and retained tab.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
