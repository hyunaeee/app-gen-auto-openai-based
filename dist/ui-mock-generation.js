(() => {
  'use strict';
  const t=(ko,en)=>globalThis.OfficeLocale?.lang==='en'?en:ko;
  function mount(details,{editable,available,generate,providers}){
    const group=document.createElement('div');group.className='mock-actions';
    const message=document.createElement('p');message.setAttribute('role','status');
    for(const id of ['codex','higgsfield','openai']){
      if(id==='codex'&&!providers.codex)continue;
      const action=document.createElement('button');
      action.type='button';action.className='quiet';
      action.textContent=id==='codex'?t('ChatGPT 구독으로 UI 시안 만들기','Generate with your ChatGPT subscription'):id==='higgsfield'?t('Nano Banana Pro로 UI 시안 만들기','Generate with Nano Banana Pro'):t('GPT Image로 UI 시안 만들기','Generate a UI mockup with GPT Image');
      action.disabled=!editable||!available||!providers[id];
      action.onclick=async()=>{
        const controls=[...group.querySelectorAll('button')],states=controls.map(el=>el.disabled);
        controls.forEach(el=>el.disabled=true);
        try{await generate(id);}catch(error){message.textContent=error.message;globalThis.dispatchEvent(new CustomEvent('mo-mock-error',{detail:error.message}));}
        finally{controls.forEach((el,index)=>el.disabled=states[index]);}
      };
      group.append(action);
    }
    const note=document.createElement('small');
    note.textContent=(providers.codex?t('ChatGPT 구독은 추가 요금 없이 구독 사용 한도를 씁니다. ','The ChatGPT subscription uses its own allowance at no extra charge. '):'')+t('Nano Banana Pro는 Higgsfield 개인 워크스페이스 크레딧을 씁니다. GPT Image 2는 개인 OpenAI API로 결제하며, 버튼을 누르면 한 장을 요청합니다.','Each button requests one image. Nano Banana Pro uses credits in your personal Higgsfield workspace. GPT Image 2 uses your OpenAI API billing.');
    details.append(group,note,message);
  }
  globalThis.OfficeUIMockGeneration=Object.freeze({mount});
})();
