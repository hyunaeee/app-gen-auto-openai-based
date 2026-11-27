(() => {
  'use strict';
  const settings=globalThis.OfficeUIMock, t=(ko,en)=>globalThis.OfficeLocale?.t?.(ko,en)||ko;
  const invalid=()=>new Error(t('열 수 있는 PNG 또는 JPEG 파일을 골라 주세요.','Choose a readable PNG or JPEG file.'));
  async function prepare(file,budget=settings.maxBytes) {
    if(!file||!['image/jpeg','image/png'].includes(file.type)||file.size>16*1024*1024)throw invalid();
    const size=settings.dimensions(new Uint8Array(await file.arrayBuffer()),file.type);
    if(!size||size.some(v=>v<1)||size[0]*size[1]>40e6)throw invalid();
    const image=await createImageBitmap(file).catch(()=>{throw invalid();});
    try {
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{alpha:false});
      const limit=Math.min(budget,settings.maxBytes);
      let ratio=Math.min(1,settings.maxSide/Math.max(image.width,image.height));
      for(let i=0;i<8;i++){
        canvas.width=Math.max(1,Math.round(image.width*ratio));
        canvas.height=Math.max(1,Math.round(image.height*ratio));
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
        let dataUrl=file.type==='image/png'?canvas.toDataURL('image/png'):'';
        const fits=url=>url && (url.length-url.indexOf(',')-1)*3/4<=limit;
        if(!fits(dataUrl))dataUrl=canvas.toDataURL('image/jpeg',.87);
        if(fits(dataUrl)){
          const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(dataUrl)))].map(n=>n.toString(16).padStart(2,'0')).join('');
          return {dataUrl,width:canvas.width,height:canvas.height,digest};
        }
        ratio*=.78;
      }
      throw new Error(t('이 프로젝트에 시안을 저장할 공간이 부족합니다.','This project has too little space for the reference.'));
    } finally {image.close();}
  }
  function mount(host,{asset,available,editable=true,budget,onSave,refresh,generate,canGenerate}) {
    const attached=settings.valid(asset);
    const details=document.createElement('details');
    details.className='ui-mock-picker';
    details.open=attached;
    details.innerHTML='<summary>'+t('UI 시안 첨부','UI design reference')+(attached?' · '+t('첨부됨','Attached'):'')+'</summary>'+
      '<p>'+t('GPT나 Higgsfield에서 만든 화면 시안을 첨부하세요. 최종 화면을 만들거나 수정할 때 이 이미지를 Codex에 보내 레이아웃과 스타일을 참고합니다.','Attach a UI mockup from GPT or Higgsfield. Codex receives it as a visual reference when building or revising the final interface.')+'</p>';
    if(attached){
      const img=document.createElement('img');img.src=asset.dataUrl;img.alt=t('프로젝트에 첨부한 UI 시안','Attached UI design reference');details.append(img);
    }
    const field=document.createElement('input');field.type='file';field.accept='image/png,image/jpeg';
    const label=document.createElement('label');label.textContent=t('시안 파일 · PNG, JPEG','Mockup file · PNG, JPEG');label.append(field);details.append(label);
    const clear=document.createElement('button');clear.type='button';clear.className='quiet';clear.textContent=t('시안 제거','Remove reference');if(attached)details.append(clear);
    field.disabled=!available||!editable;clear.disabled=!editable;
    const status=document.createElement('p');status.setAttribute('role','status');
    if(!available)status.textContent=t('최신 Windows 또는 macOS 실행기로 다시 연결하면 시안을 첨부할 수 있습니다.','Reconnect with the latest Windows or macOS launcher to attach a reference.');
    details.append(status);
    if(generate)globalThis.OfficeUIMockGeneration?.mount(details,{editable,available,budget,generate,canGenerate,save:async value=>{await onSave(value);refresh();}});
    const change=async file=>{
      field.disabled=true;clear.disabled=true;details.setAttribute('aria-busy','true');
      status.textContent=t('시안을 저장하고 있습니다.','Saving the reference…');
      try {
        const value=file?await prepare(file,budget):null;
        if(!host.isConnected)return;
        await onSave(value);refresh();
      } catch(error){status.textContent=error.message;field.value='';}
      finally{field.disabled=!available||!editable;clear.disabled=!editable;details.removeAttribute('aria-busy');}
    };
    field.onchange=()=>{if(field.files[0])void change(field.files[0]);};
    clear.onclick=()=>void change(null);
    host.append(details);
  }
  globalThis.OfficeUIMockPicker=Object.freeze({prepare,mount});
})();
