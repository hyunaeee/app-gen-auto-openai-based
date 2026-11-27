const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage();
    await page.route('https://sample.test/',r=>r.fulfill({contentType:'text/html',body:'<title>Studio</title>'}));
    await page.goto('https://sample.test/');
    for(const file of ['sample-data','engine'])await page.addScriptTag({path:path.join(__dirname,'../dist',file+'.js')});
    const results=await page.evaluate(async()=>{
      const records=['마루','구름','토리'].map((name,i)=>({name,detail:['산책 에세이','그림책','사진집'][i],children:[name+'의 봄',name+'의 여름']}));
      const group={id:'shops',screen:'서점',kind:'related',saved:'children',records};
      const p={...OfficeEngine.createProject('동네서점','auto'),designKit:null,stage:2,sampleDataVersion:1,
        generatedSpec:{screens:['서점'],sampleData:{reason:'서점 선택과 책 보관을 시험한다.',collections:[group]}}};
      const run=async variant=>{
        const details=records.map((r,i)=>{
          const key='shops-'+(i+1);
          return '<section hidden data-mo-sample-detail="'+key+'"><h2>'+r.name+'</h2><p>'+r.detail+'</p>'+
            r.children.map((name,j)=>'<p data-mo-sample-child="'+key+'-'+(j+1)+'">'+(variant==='wrongChild'&&i===2?'다른 책':name)+
              '<button data-mo-sample-save="'+key+'-'+(j+1)+'">담기</button></p>').join('')+'</section>';
        }).join('');
        function events(variant){
          document.addEventListener('click',e=>{
            const b=e.target,d=b.dataset,list=document.querySelector('main'),shelf=document.querySelector('aside');
            if(d.moSampleRecord||d.moSampleNav){
              list.hidden=d.moSampleNav!=='shops';
              shelf.hidden=d.moSampleNav!=='shops-saved';
              document.querySelectorAll('[data-mo-sample-detail]').forEach(el=>{el.hidden=el.dataset.moSampleDetail!==d.moSampleRecord;});
            }else if(d.moSampleSave){
              const li=document.createElement('li'),button=document.createElement('button');li.dataset.moSampleSaved=d.moSampleSave;
              li.append(b.parentElement.firstChild.textContent);button.dataset.moSampleRemove=d.moSampleSave;button.textContent='빼기';
              li.append(button);shelf.querySelector('ul').append(li);shelf.querySelector('p').hidden=true;
            }else if(d.moSampleRemove){
              if(variant==='deleteAll')shelf.querySelector('ul').replaceChildren();else b.parentElement.remove();
              shelf.querySelector('p').hidden=Boolean(shelf.querySelector('li'));
            }
          });
        }
        p.generatedHtml='<!doctype html><html><head><title>서점</title><meta name="viewport" content="width=device-width"></head><body>'+
          '<button data-mo-sample-nav="shops">서점</button><button data-mo-sample-nav="shops-saved">책장</button><main data-mo-sample-list="shops"><h1>서점</h1><p data-mo-sample-notice="shops">가상 서점</p>'+
          records.map((r,i)=>'<button data-mo-sample-record="shops-'+(i+1)+'" '+(variant==='hidden'&&i?'hidden':'')+'>'+r.name+'</button>').join('')+'</main>'+details+
          '<aside hidden data-mo-sample-shelf="shops-saved"><ul></ul><p data-mo-sample-empty="shops">담은 책이 없습니다.</p></aside>'+
          '<script>('+events.toString()+')('+JSON.stringify(variant)+');</'+'script></body></html>';
        p.browserReview=await OfficeEngine.verifyArtifact(p);
        return OfficeEngine.checks(p).filter(row=>row.sampleId==='shops');
      };
      const good=await run('good'),hidden=await run('hidden'),wrongChild=await run('wrongChild'),deleteAll=await run('deleteAll');
      let blocks=false;
      try{OfficeEngine.packageFiles(p);}catch(err){blocks=err.message.includes('예시 데이터');}
      p.generatedSpec.sampleData.collections[0].records[0].name='새 이름';
      const stale=OfficeEngine.checks(p).some(c=>!c.ok&&c.severity==='block'&&c.label==='브라우저 실행 검사');
      return {good,hidden,wrongChild,deleteAll,blocks,stale};
    });
    assert.equal(results.good[0]?.ok,true,JSON.stringify(results));
    for(const key of ['hidden','wrongChild','deleteAll'])assert.equal(results[key][0]?.ok,false,key);
    assert.equal(results.blocks,true);assert.equal(results.stale,true);
    console.log('Edge verified three stores, six books, separate saves, removal and the empty shelf. Hidden rows, a wrong book, bulk removal and stale results blocked release.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
