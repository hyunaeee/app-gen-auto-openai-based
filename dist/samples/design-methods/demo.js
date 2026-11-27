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
  if(!Object.hasOwn(variants,id)){frame.closest('.board-runtime-device').remove();notice.textContent='비교 페이지에서 실행할 앱을 선택해 주세요.';return;}
  // The iPhone frame is 428 × 868px. Keep the app's 390px viewport and scale the whole device to the page.
  const shell=frame.closest('.board-runtime-device'),device=shell.firstElementChild;
  const fitDevice=()=>{
    // Leave the whole phone on screen below the page heading whenever the window allows it.
    const room=innerHeight-(shell.getBoundingClientRect().top+scrollY)-16;
    const factor=Math.min(1,shell.clientWidth/428,Math.max(480,room)/868);
    Object.assign(device.style,{transformOrigin:'top left',transform:'scale('+factor.toFixed(3)+')',marginLeft:Math.max(0,(shell.clientWidth-428*factor)/2)+'px'});
    shell.style.height=Math.ceil(868*factor)+'px';
  };
  fitDevice();addEventListener('resize',fitDevice);
  const [name,shelfKey]=variants[id],source='app-'+id+'.txt';
  const title='동네책방 '+id.toUpperCase()+' · '+name;
  document.getElementById('title').textContent=frame.title=title;
  const download=document.getElementById('download');
  download.download='동네책방-'+id.toUpperCase()+'.html';
  // Only this example's shelf keys pass through the opaque preview frame.
  const demoKey='mo.public-demo.bookshop.v1.'+id;
  const privateMode='이 브라우저는 저장을 제한하고 있어 책장은 이 화면에서만 유지됩니다.';
  const allowed=new Map([[shelfKey,demoKey]]);
  function shelfBridge(keys,initial,parentOrigin){
    const allowed=new Set(keys),saved=new Set(initial);
    function change(key,value){
      if(!allowed.has(key))return;
      if(value)saved.add(key);else saved.delete(key);
      parent.postMessage({demoShelf:{key,value}},parentOrigin);
    }
    const storage={
      getItem(key){return saved.has(key)?'saved':null;},
      setItem(key,value){if(value==='saved')change(key,true);},
      removeItem(key){change(key,false);}
    };
    Object.defineProperty(window,'localStorage',{value:Object.freeze(storage)});
    window.addEventListener('message',event=>{
      if(event.source!==parent||event.origin!==parentOrigin)return;
      const update=event.data?.demoStorage;
      if(!allowed.has(update?.key)||typeof update.value!=='boolean'||saved.has(update.key)===update.value)return;
      if(update.value)saved.add(update.key);else saved.delete(update.key);
      window.dispatchEvent(new StorageEvent('storage',{key:update.key,newValue:update.value?'saved':null}));
    });
  }
  window.addEventListener('message',event=>{
    if(event.origin!=='null'||event.source!==frame.contentWindow)return;
    const update=event.data?.demoShelf;
    if(!allowed.has(update?.key)||typeof update.value!=='boolean')return;
    const key=allowed.get(update.key);
    try{if(update.value)localStorage.setItem(key,'saved');else localStorage.removeItem(key);}
    catch{notice.textContent=privateMode;}
  });
  window.addEventListener('storage',event=>{
    if(event.storageArea!==localStorage)return;
    for(const [key,parentKey] of allowed){
      if(event.key===parentKey||event.key===null)
        frame.contentWindow?.postMessage({demoStorage:{key,value:event.newValue==='saved'}},'*');
    }
  });
  async function start(){
    const response=await fetch(source,{credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error();
    const html=await response.text();
    // A static host may send its own .txt filename. Package the same source under the app's HTML filename.
    download.href=URL.createObjectURL(new Blob([html],{type:'application/octet-stream'}));
    download.hidden=false;
    if(id==='f'){
      const catalog=new DOMParser().parseFromString(html,'text/html').getElementById('bookshop-catalog');
      for(const store of JSON.parse(catalog.textContent)){
        for(const book of store.books){
          if(!/^[a-z][a-z0-9-]{0,48}$/.test(book.id))throw Error('Invalid sample book ID');
          allowed.set(shelfKey+'/'+book.id,demoKey+'/'+book.id);
        }
      }
    }
    const saved=[];
    let available=true;
    try{for(const [key,parentKey] of allowed)if(localStorage.getItem(parentKey)==='saved')saved.push(key);}catch{available=false;}
    const bridge='<script>('+shelfBridge.toString()+')('+[[...allowed.keys()],saved,location.origin].map(value=>JSON.stringify(value)).join(',')+');<\/script>';
    frame.srcdoc=html.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+bridge);
    notice.textContent=available?'가상의 서점과 책을 담은 시연 앱입니다. 책장은 이 브라우저에 저장됩니다.':privateMode;
  }
  start().catch(()=>{notice.textContent='앱 파일을 불러오지 못했습니다. 페이지를 새로고침해 주세요.';});
})();
