(() => {
  'use strict';
  const settings=globalThis.OfficeUIMock, t=(ko,en)=>globalThis.OfficeLocale?.t?.(ko,en)||ko;
  const invalid=()=>new Error(t('열 수 있는 PNG 또는 JPEG 파일을 골라 주세요.','Choose a readable PNG or JPEG file.'));
  async function prepare(file,budget=settings.maxBytes,artwork=false) {
    if(!file||!['image/jpeg','image/png',...(artwork?['image/webp']:[])].includes(file.type)||file.size>16*1024*1024)throw invalid();
    const bytes=new Uint8Array(await file.arrayBuffer());
    const size=file.type==='image/webp'?globalThis.OfficeVisualAssets.webpDimensions(bytes):settings.dimensions(bytes,file.type);
    if(!size||size.some(v=>v<1)||size[0]*size[1]>40e6)throw invalid();
    const image=await createImageBitmap(file).catch(()=>{throw invalid();});
    try {
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{alpha:artwork});
      const limit=Math.min(budget,settings.maxBytes);
      let ratio=Math.min(1,settings.maxSide/Math.max(image.width,image.height));
      for(let i=0;i<8;i++){
        canvas.width=Math.max(1,Math.round(image.width*ratio));
        canvas.height=Math.max(1,Math.round(image.height*ratio));
        if(!artwork){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        let dataUrl=file.type==='image/png'?canvas.toDataURL('image/png'):'';
        const fits=url=>url && (url.length-url.indexOf(',')-1)*3/4<=limit;
        if(!fits(dataUrl))dataUrl=canvas.toDataURL(artwork&&file.type!=='image/jpeg'?'image/webp':'image/jpeg',.87);
        if(fits(dataUrl)){
          const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(dataUrl)))].map(n=>n.toString(16).padStart(2,'0')).join('');
          return {dataUrl,width:canvas.width,height:canvas.height,digest};
        }
        ratio*=.78;
      }
      throw new Error(t('이 프로젝트에 시안을 저장할 공간이 부족합니다.','This project has too little space for the reference.'));
    } finally {image.close();}
  }
  function showBrief(details,getPrompt,host){
    const reveal=document.createElement('button');reveal.type='button';reveal.className='quiet';
    reveal.textContent=t('Nano Banana Pro 프롬프트 보기','View the Nano Banana Pro prompt');
    reveal.setAttribute('aria-expanded','false');
    const panel=document.createElement('div');panel.hidden=true;panel.className='mock-brief';
    const note=document.createElement('p');
    note.textContent=t('Higgsfield 개인 워크스페이스에서 Nano Banana Pro를 선택하고 프롬프트를 붙여넣으세요. 완성한 첫 화면을 PNG나 JPEG로 저장해 여기에 첨부하세요.','Choose Nano Banana Pro in your personal Higgsfield workspace and paste the prompt. Attach the finished screen as a PNG or JPEG.');
    const field=document.createElement('textarea');field.readOnly=true;field.rows=6;field.spellcheck=false;
    field.setAttribute('aria-label',t('이 프로젝트의 UI 프롬프트','UI prompt for this project'));
    const copy=document.createElement('button');copy.type='button';copy.className='quiet';copy.textContent=t('프롬프트 복사','Copy prompt');
    const open=document.createElement('a');open.href='https://higgsfield.ai/';open.target='_blank';open.rel='noopener noreferrer';open.textContent=t('Higgsfield 열기','Open Higgsfield')+' ↗';
    const status=document.createElement('p');status.setAttribute('role','status');
    function update(){
      field.value=getPrompt();copy.disabled=!field.value;
      status.textContent=field.value?'':t('먼저 만들고 싶은 앱을 입력하세요.','Enter your app idea first.');
    }
    reveal.onclick=()=>{
      panel.hidden=!panel.hidden;reveal.setAttribute('aria-expanded',String(!panel.hidden));status.textContent='';
      if(!panel.hidden){update();field.focus({preventScroll:true});}
    };
    host.closest('.mo-compose')?.addEventListener('input',e=>{if(!panel.hidden&&['brief','target'].includes(e.target.id))update();});
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(field.value);status.textContent=t('프롬프트를 복사했어요.','Prompt copied.');}
      catch{field.focus();field.select();status.textContent=t('선택한 프롬프트를 복사하세요.','Copy the selected prompt.');}
    };
    const actions=document.createElement('div');actions.className='mock-actions';actions.append(copy,open);
    panel.append(note,field,actions,status);details.append(reveal,panel);
  }
  function rulesView(r){
    const panel=document.createElement('details');panel.className='mock-rules';
    const summary=document.createElement('summary');summary.textContent=t('시안에서 읽은 디자인 규칙','Design rules read from the mockup');panel.append(summary);
    const observations=document.createElement('ul');
    for(const text of r.observations){const li=document.createElement('li');li.textContent=text;observations.append(li);}
    const metrics=document.createElement('p');
    const names={insetLeftPx:t('왼쪽 여백','Left inset'),insetRightPx:t('오른쪽 여백','Right inset'),photoAspect:t('사진 가로/세로','Photo aspect'),titlePx:t('제목 크기','Title size'),buttonHeightPx:t('버튼 높이','Button height'),sectionGapPx:t('단락 간격','Section gap')};
    metrics.textContent=t('화면 너비 '+r.referenceWidth+'px로 환산한 추정값','Estimates at '+r.referenceWidth+'px width')+' · '+Object.entries(r.estimates).filter(([,v])=>v!==null).map(([key,value])=>names[key]+' '+value+(key==='photoAspect'?'∶1':'px')).join(' · ');
    panel.append(observations,metrics);
    if(r.palette.length){const p=document.createElement('p');p.textContent=t('추정 색상','Estimated colors')+' · '+r.palette.join(' / ');panel.append(p);}
    if(r.uncertainties.length){const p=document.createElement('p');p.textContent=t('화면만으로 확인하기 어려운 항목','Uncertain from the image')+' · '+r.uncertainties.join(' ');panel.append(p);}
    return panel;
  }
  function mount(host,{asset,available,editable=true,budget,onSave,refresh,generate,providers,getPrompt,order,onOrder,rules,orderAvailable,showAccount=true}) {
    const attached=settings.valid(asset);
    const details=document.createElement('details');
    details.className='ui-mock-picker';
    details.open=attached;
    details.innerHTML='<summary>'+t('참고 시안·Figma','Reference mockup and Figma')+(attached?' · '+t('첨부됨','Attached'):'')+'</summary>'+
      '<p>'+t('GPT나 Higgsfield에서 만든 화면 시안을 첨부하세요. 최종 화면을 만들거나 수정할 때 이 이미지를 Codex에 보내 레이아웃과 스타일을 참고합니다.','Attach a UI mockup from GPT or Higgsfield. Codex receives it as a visual reference when building or revising the final interface.')+'</p>';
    if(attached){
      const img=document.createElement('img');img.src=asset.dataUrl;img.alt=t('프로젝트에 첨부한 UI 시안','Attached UI design reference');details.append(img);
    }
    if(onOrder){
      const label=document.createElement('label');label.textContent=t('시안 제작 순서','Design method')+' ';
      const select=document.createElement('select');
      select.add(new Option(t('규칙 먼저 · 그리드를 정하고 그리기','Rules first · set a grid before drawing'),'rules-first'));
      select.add(new Option(t('시안 먼저 · 그림에서 규칙 읽기','Image first · read the rules from the mockup'),'image-first'));
      select.value=order||'rules-first';select.disabled=!editable||!orderAvailable;
      const note=document.createElement('small');note.textContent=t('시안 먼저를 고르면 Codex가 이미지를 한 번 더 읽습니다. 관찰한 배치와 추정 수치를 저장한 뒤 앱을 제작하며, 모델 호출 한 번의 토큰과 시간이 추가됩니다.','Image first adds one Codex call. It reads the image, saves the observed layout and estimated dimensions, then builds the app. This uses additional tokens and time.');
      const status=document.createElement('p');status.setAttribute('role','status');
      select.onchange=async()=>{
        select.disabled=true;
        try{await onOrder(select.value);order=select.value;status.textContent='';const field=details.querySelector('.mock-brief textarea');if(field)field.value=getPrompt();}
        catch(error){select.value=order||'rules-first';status.textContent=error.message;}
        finally{select.disabled=!editable||!orderAvailable;}
      };
      label.append(select);details.append(label,note,status);
    }
    if(attached&&settings.validRules(rules,asset.digest))details.append(rulesView(rules));
    if(showAccount&&!providers?.higgsfield){
      const setup=document.createElement('p');
      if(globalThis.OfficeConnection?.workspace?.personalImageLoginVersion===1){
        const connect=document.createElement('button');connect.type='button';connect.className='quiet';connect.dataset.personalImageConnect='';
        connect.textContent=t('Higgsfield 개인 계정 연결','Connect personal Higgsfield');details.append(connect);
      }
      setup.textContent=(globalThis.OfficeConnection?.workspace?.personalImageLoginVersion===1
        ?t('이 컴퓨터에 Higgsfield CLI를 설치한 뒤 위 버튼을 누르세요. 열린 공식 창에서 로그인하면 개인 워크스페이스가 연결됩니다.','Install the Higgsfield CLI on this computer, then use the button above and sign in to connect your personal workspace.')
        :t('PC에 Higgsfield CLI를 설치하세요. 실행기 폴더의 SETUP.txt 안내에 따라 --higgsfield-login 옵션으로 개인 워크스페이스에 로그인한 뒤 작업실을 다시 여세요.','Install the Higgsfield CLI, then follow SETUP.txt in your launcher folder to sign in with --higgsfield-login to your personal workspace. Reconnect your studio afterwards.'))+' ';
      const instructions=document.createElement('a');instructions.href='https://github.com/higgsfield-ai/cli#quickstart';instructions.target='_blank';instructions.rel='noopener noreferrer';
      instructions.textContent=t('Windows·Mac 설치 안내','Windows and Mac setup')+' ↗';setup.append(instructions);details.append(setup);
    }
    if(getPrompt)showBrief(details,getPrompt,host);
    const field=document.createElement('input');field.type='file';field.accept='image/png,image/jpeg';
    const label=document.createElement('label');label.textContent=t('시안 파일 · PNG, JPEG','Mockup file · PNG, JPEG');label.append(field);details.append(label);
    const clear=document.createElement('button');clear.type='button';clear.className='quiet';clear.textContent=t('시안 제거','Remove reference');if(attached)details.append(clear);
    field.disabled=!available||!editable;clear.disabled=!editable;
    const status=document.createElement('p');status.setAttribute('role','status');
    if(!available)status.textContent=t('최신 Windows 또는 macOS 실행기로 다시 연결하면 시안을 첨부할 수 있습니다.','Reconnect with the latest Windows or macOS launcher to attach a reference.');
    details.append(status);
    if(generate)globalThis.OfficeUIMockGeneration?.mount(details,{editable,available,generate,providers});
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
  globalThis.OfficeUIMockPicker=Object.freeze({prepare,mount,rulesView});
})();
