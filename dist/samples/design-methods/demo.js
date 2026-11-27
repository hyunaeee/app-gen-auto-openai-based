(() => {
  'use strict';
  const variants={
    a:['요구사항만','dongne-bookshop:shelf:v1'],
    b:['GPT Image 2 시안 참고','dongne-bookshelf.v1.alley-essay'],
    c:['Nano Banana 2 시안 참고','dongnechaekbang:shelf:golmok-v1'],
    d:['규칙을 먼저 정한 Nano Banana Pro','dongne-bookshop:shelf:pro-grid:v1'],
    e:['이미지부터 만든 Nano Banana Pro','dongne-bookshop:shelf:pro-extracted:v1'],
    f:['사진과 표지까지 만든 동네책방','dongne-bookshop:shelf:pro-assets:v1']
  };
  const id=new URLSearchParams(location.search).get('app');
  const frame=document.getElementById('app'),notice=document.getElementById('notice');
  if(!Object.hasOwn(variants,id)){frame.remove();notice.textContent='비교 페이지에서 실행할 앱을 선택해 주세요.';return;}
  const [name,shelfKey]=variants[id],source='app-'+id+'.txt';
  const title='동네책방 '+id.toUpperCase()+' · '+name;
  document.getElementById('title').textContent=frame.title=title;
  const download=document.getElementById('download');
  download.download='동네책방-'+id.toUpperCase()+'.html';
  // The parent stores only this example's one book flag. The iframe keeps its opaque origin.
  const demoKey='mo.public-demo.bookshop.v1.'+id;
  const privateMode='이 브라우저는 저장을 제한하고 있어 책장은 이 화면에서만 유지됩니다.';
  function shelfBridge(shelfKey,saved,parentOrigin){
    const change=value=>{saved=value;parent.postMessage({demoShelf:value},parentOrigin);};
    const storage={
      getItem(key){return key===shelfKey&&saved?'saved':null;},
      setItem(key,value){if(key===shelfKey&&value==='saved')change(true);},
      removeItem(key){if(key===shelfKey)change(false);}
    };
    Object.defineProperty(window,'localStorage',{value:Object.freeze(storage)});
  }
  window.addEventListener('message',event=>{
    if(event.origin!=='null'||event.source!==frame.contentWindow||typeof event.data?.demoShelf!=='boolean')return;
    try{if(event.data.demoShelf)localStorage.setItem(demoKey,'saved');else localStorage.removeItem(demoKey);}
    catch{notice.textContent=privateMode;}
  });
  async function start(){
    const response=await fetch(source,{credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error();
    const html=await response.text();
    // A static host may send its own .txt filename. Package the same source under the app's HTML filename.
    download.href=URL.createObjectURL(new Blob([html],{type:'application/octet-stream'}));
    download.hidden=false;
    let saved=false,available=true;
    try{saved=localStorage.getItem(demoKey)==='saved';}catch{available=false;}
    const bridge='<script>('+shelfBridge.toString()+')('+[shelfKey,saved,location.origin].map(value=>JSON.stringify(value)).join(',')+');<\/script>';
    frame.srcdoc=html.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+bridge);
    notice.textContent=available?'가상의 서점 예시입니다. 책장에 담은 책은 이 브라우저에서 앱별로 저장됩니다.':privateMode;
  }
  start().catch(()=>{notice.textContent='앱 파일을 불러오지 못했습니다. 페이지를 새로고침해 주세요.';});
})();
