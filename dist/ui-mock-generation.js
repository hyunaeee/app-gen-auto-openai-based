(() => {
  'use strict';
  const t=(ko,en)=>globalThis.OfficeLocale?.lang==='en'?en:ko;
  function mount(details,{editable,available,generate,canGenerate}){
    const action=document.createElement('button');
    action.type='button';action.className='quiet';action.textContent=t('GPT Image로 UI 시안 만들기','Generate a UI mockup with GPT Image');
    action.disabled=!editable||!available||!canGenerate;
    const note=document.createElement('small');
    note.textContent=canGenerate?t('버튼을 누르면 개인 OpenAI API로 화면 시안 한 장을 생성해요. 이미지 사용료가 별도로 들어요.','Creates one mockup using your separately billed OpenAI API.'):
      t('직접 생성하려면 개인 실행기에 OpenAI API 키를 연결하세요. 이미 만든 시안은 위에서 첨부할 수 있어요.','Connect an OpenAI API key on your launcher to generate an image. You can also attach an existing mockup above.');
    const message=document.createElement('p');message.setAttribute('role','status');
    action.onclick=async()=>{
      action.disabled=true;
      try{await generate();}catch(error){message.textContent=error.message;globalThis.dispatchEvent(new CustomEvent('mo-mock-error',{detail:error.message}));}
      finally{action.disabled=!editable||!available||!canGenerate;}
    };
    details.append(action,note,message);
  }
  globalThis.OfficeUIMockGeneration=Object.freeze({mount});
})();
