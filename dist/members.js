(() => {
  'use strict';
  function mount(host, subject) {
    host.innerHTML = `<div class="title"><div><h1>작업실 초대</h1><p>가입한 사람은 자신의 ChatGPT 계정과 개인 실행기로 로그인해 자기 프로젝트를 이어갑니다.</p></div></div>
      <section class="invite-guide"><h2>처음 들어오는 순서</h2>
      <ol><li><strong>주소 알려 주기</strong><p>초대 없이 가입이 열려 있으면 나오너 주소만 알려 주면 됩니다. 닫아 두었다면 아래에서 초대 링크를 만들어 보내세요. 링크 하나를 여러 사람이 쓸 수 있습니다.</p>
      <button type="button" data-copy-guide class="quiet">상대방용 안내 복사</button></li>
      <li><strong>상대방이 실행기 켜기</strong><p>상대방은 Node.js 22 이상과 공식 Codex CLI를 설치하고, 운영체제에 맞는 실행기의 압축을 풀어 엽니다. Windows에서는 <code>start-naoner.cmd</code>, Mac에서는 <code>start-naoner.command</code>입니다.</p>
      <a class="quiet" href="/assets/naoner-windows.zip" download>Windows 실행기 받기</a> <a class="quiet" href="/assets/naoner-macos.zip" download>macOS 실행기 받기</a></li>
      <li><strong>상대방이 작업실 열기</strong><p>실행기 창을 켜 둔 채 나오너나 받은 초대 링크를 열고 <b>내 PC 계정으로 작업실 열기</b>를 누릅니다. 브라우저가 로컬 네트워크 연결을 요청하면 허용하세요. 가입한 사람은 아래 목록에 나타납니다.</p></li></ol>
      <details><summary>연결 문제 해결하기</summary>
      <p>초대받은 사람만 가입할 수 있다는 메시지가 보이면 초대 없이 가입을 열거나 초대 링크를 다시 보내세요. 사용 인원이 가득 찼다는 메시지가 보이면 아래 목록에서 쓰지 않는 사용자를 해제하세요. 연결에 실패하면 실행기 창과 브라우저의 로컬 네트워크 권한을 확인하세요.</p>
      <a href="https://nodejs.org/en/download" target="_blank" rel="noopener">Node.js 받기</a> · <a href="https://developers.openai.com/codex/cli/" target="_blank" rel="noopener">Codex CLI 설치 안내</a></details></section>
      <section class="invite-link"><h2>초대 없이 가입</h2>
      <p data-open-state>가입 설정을 확인하고 있습니다.</p>
      <div class="invite-row"><button type="button" class="quiet" data-open-toggle hidden></button></div></section>
      <section class="invite-link"><h2>초대 링크</h2>
      <p data-link-state>초대 링크 상태를 확인하고 있습니다.</p>
      <div class="invite-row" data-link-row hidden><input readonly aria-label="초대 링크" data-link-url><button type="button" class="primary" data-link-copy>링크 복사</button></div>
      <div class="invite-row"><button type="button" class="quiet" data-link-create>초대 링크 만들기</button><button type="button" class="quiet" data-link-off hidden>링크 끄기</button></div></section>
      <section class="member-panel"><details><summary>공개키로 직접 초대</summary>
      <form><p>링크를 쓰지 않고 한 사람만 등록할 때 사용합니다. 상대방이 실행기 폴더에서 <code>--public-key</code> 옵션으로 확인한 공개키를 받으세요.</p>
      <label>사용자 별칭<input name="label" required maxlength="60" placeholder="작업실을 구분할 이름"></label>
      <label>공개키 파일 선택<input type="file" accept=".pem,text/plain" data-pem></label>
      <label>실행기 공개키<textarea name="publicKey" required maxlength="1000" rows="4" placeholder="-----BEGIN PUBLIC KEY-----"></textarea></label>
      <button type="submit" class="primary">작업실 초대</button></form></details></section>
      <section class="member-list"><h2>가입한 사용자</h2><p data-member-count hidden></p><p role="status">목록을 불러오는 중입니다.</p><ul></ul></section>`;
    const t=(ko,en)=>OfficeLocale.t(ko,en);
    const form=host.querySelector('form'), status=host.querySelector('[role="status"]'), list=host.querySelector('ul');
    const openState=host.querySelector('[data-open-state]'), openToggle=host.querySelector('[data-open-toggle]'), memberCount=host.querySelector('[data-member-count]');
    let openNow=false;
    const linkState=host.querySelector('[data-link-state]'), linkRow=host.querySelector('[data-link-row]'), linkUrl=host.querySelector('[data-link-url]');
    const linkCreate=host.querySelector('[data-link-create]'), linkOff=host.querySelector('[data-link-off]'), linkCopy=host.querySelector('[data-link-copy]');
    host.querySelector('[data-copy-guide]').onclick=async event=>{
      const studio='https://me-owner.vercel.app';
      const downloads='Windows · '+studio+'/assets/naoner-windows.zip (start-naoner.cmd)\nmacOS · '+studio+'/assets/naoner-macos.zip (start-naoner.command)';
      // While anyone may join, the studio address is enough; otherwise the guide carries the invitation link.
      const direct=openNow&&!linkUrl.value;
      const link=direct?studio:linkUrl.value||OfficeLocale.t('(따로 보내는 초대 링크)','(the invitation link I send separately)');
      const guide=OfficeLocale.t(
        'MO 작업실 초대 안내\n1. Node.js 22 이상과 공식 Codex CLI를 설치하고 본인의 ChatGPT 계정으로 Codex에 로그인하세요. https://developers.openai.com/codex/cli/\n2. 사용하는 운영체제에 맞는 실행기를 받아 압축을 풀고 괄호 안의 파일을 여세요. 실행기 창은 켜 두세요.\n'+downloads+'\n3. '+(direct?'아래 주소를 열고':'초대 링크를 열고')+' ‘내 PC 계정으로 작업실 열기’를 누르세요. 브라우저가 로컬 네트워크 접근을 요청하면 허용해 주세요.\n'+link,
        'MO studio invitation\n1. Install Node.js 22 or later and the official Codex CLI, then sign in to Codex with your ChatGPT account. https://developers.openai.com/codex/cli/\n2. Download the launcher for your operating system, extract the ZIP and open the file in parentheses. Keep its window open.\n'+downloads+'\n3. Open the '+(direct?'address below':'invitation link')+' and select “Open with my PC account”. Allow local network access if prompted.\n'+link
      );
      try {await navigator.clipboard.writeText(guide);event.target.textContent='안내를 복사했습니다';}
      catch {const area=document.createElement('textarea');area.readOnly=true;area.value=guide;area.setAttribute('aria-label','상대방에게 전달할 안내');event.target.after(area);area.focus();area.select();}
    };
    form.querySelector('[data-pem]').onchange=async event=>{
      const file=event.target.files[0];if(!file)return;
      try {
        if(file.size>1024)throw Error();
        const pem=(await file.text()).trim();
        if(!/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----$/.test(pem))throw Error();
        form.elements.publicKey.value=pem;status.textContent='공개키를 읽었습니다. 별칭을 확인한 뒤 작업실 초대를 누르세요.';
      }catch {event.target.value='';form.elements.publicKey.value='';status.textContent='실행기가 만든 owner-public.pem 파일을 선택해 주세요.';}
    };
    async function account(action, body={}) {
      const reply=await fetch('/api/account/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,expectedSubject:subject}),cache:'no-store'});
      let result;
      try { result=await reply.json(); } catch { throw Error('작업실에서 응답하지 않았습니다. 잠시 후 다시 시도해 주세요.'); }
      if(!reply.ok)throw Error(result.reason||'초대 목록을 불러오지 못했습니다.');
      return result;
    }
    function showLink(data, message) {
      const available=data.cloudAvailable!==false, code=available&&typeof data.joinCode==='string'?data.joinCode:'';
      linkUrl.value=code?location.origin+'/#join='+code:'';
      linkRow.hidden=!code;linkOff.hidden=!code;linkCreate.disabled=!available;
      linkCreate.textContent=code?'새 링크로 바꾸기':'초대 링크 만들기';
      linkCopy.textContent='링크 복사';
      linkState.textContent=message||(!available?'계정 저장소가 연결되어야 초대 링크를 만들 수 있습니다.':code
        ?'이 링크를 받은 사람은 자신의 실행기를 켜고 링크를 열면 바로 가입됩니다. 링크를 끄거나 바꾸면 이전 링크로는 가입할 수 없고, 이미 가입한 사람은 그대로 남습니다.'
        :'초대 링크가 꺼져 있습니다. 링크를 만들면 받은 사람이 운영자 승인 없이 가입합니다.');
    }
    function showOpen(data, message) {
      const available=data.cloudAvailable!==false;
      openNow=available&&data.openJoin===true;
      openToggle.hidden=!available;openToggle.disabled=false;
      openToggle.setAttribute('aria-pressed',String(openNow));
      openToggle.textContent=openNow?t('초대 없이 가입 닫기','Stop open sign-up'):t('초대 없이 가입 열기','Allow open sign-up');
      openState.textContent=message||(!available?t('계정 저장소가 연결되어야 가입을 받을 수 있습니다.','Connect account storage to accept new members.'):openNow
        ?t('열려 있습니다. 실행기를 켠 사람은 초대 링크 없이 나오너에서 ‘내 PC 계정으로 작업실 열기’를 누르면 가입됩니다. 사용 인원이 가득 차면 새로 들어오는 사람에게 가득 찼다고 알립니다.','Open. Anyone running the launcher joins by selecting “Open with my PC account” on MO, without an invitation link. When the studio is full, newcomers are told so.')
        :t('닫혀 있습니다. 초대 링크나 공개키로 초대한 사람만 가입합니다. 이미 가입한 사람은 그대로 접속합니다.','Closed. Only people with an invitation link or a registered public key can join. Existing members keep their access.'));
    }
    function update(data, message) {
      list.replaceChildren();
      const people=data.members||[];
      form.querySelector('button').disabled=data.cloudAvailable===false;
      status.textContent=message||(data.cloudAvailable===false?'계정 저장소 연결을 확인해 주세요.':people.length?'':'아직 가입한 사용자가 없습니다.');
      const limit=Number.isSafeInteger(data.memberLimit)?data.memberLimit:0;
      memberCount.hidden=!limit;
      memberCount.textContent=limit?t('사용 인원 '+people.length+'명 / 최대 '+limit+'명','Members '+people.length+' of '+limit)+(people.length>=limit?t(' · 가득 찼습니다. 새로 가입하려는 사람은 들어올 수 없습니다.',' · Full. New people cannot join.'):''):'';
      showLink(data);showOpen(data);
      for(const person of people) {
        const row=document.createElement('li'), name=document.createElement('strong'), remove=document.createElement('button');
        name.textContent=person.label||'초대한 사용자';
        remove.type='button';remove.className='quiet';remove.textContent='초대 해제';remove.setAttribute('aria-label',name.textContent+' 초대 해제');
        row.append(name,remove);list.append(row);
        remove.onclick=async()=>{
          if(!window.confirm(name.textContent+'의 작업실 접속 초대를 해제할까요? 저장한 프로젝트는 보관됩니다.'+(openNow?' 초대 없이 가입이 열려 있어 이 사용자가 다시 가입할 수 있습니다.':'')))return;
          remove.disabled=true;
          try { update(await account('remove',{subject:person.subject}),'초대를 해제했습니다.'); }
          catch(error){remove.disabled=false;status.textContent=error.message;}
        };
      }
    }
    async function setLink(enabled) {
      if(enabled&&linkUrl.value&&!window.confirm('새 링크를 만들면 지금 링크로는 더 가입할 수 없습니다. 바꿀까요?'))return;
      linkCreate.disabled=linkOff.disabled=true;
      try { const result=await account('link',{enabled});update(result);if(!enabled)showLink(result,'초대 링크를 껐습니다. 이미 가입한 사람은 그대로 접속할 수 있습니다.'); }
      catch(error){linkState.textContent=error.message;}
      finally{linkCreate.disabled=linkOff.disabled=false;}
    }
    openToggle.onclick=async()=>{
      const enabled=!openNow;
      if(enabled&&!window.confirm(t('초대 없이 가입을 열면 나오너 실행기를 켠 사람은 누구나 가입합니다. 열까요?','Anyone running the MO launcher will be able to join. Open sign-up?')))return;
      openToggle.disabled=true;
      try { update(await account('open',{enabled})); }
      catch(error){openState.textContent=error.message;openToggle.disabled=false;}
    };
    linkCreate.onclick=()=>setLink(true);
    linkOff.onclick=()=>setLink(false);
    linkCopy.onclick=async()=>{
      try {await navigator.clipboard.writeText(linkUrl.value);linkCopy.textContent='링크를 복사했습니다';}
      catch {linkUrl.focus();linkUrl.select();}
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form), publicKey=String(data.get('publicKey')).trim();
      if(!/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----$/.test(publicKey)){status.textContent='실행기가 제공하는 공개키 전체를 확인해 주세요.';return;}
      const button=form.querySelector('button');button.disabled=true;
      try { const result=await account('invite',{publicKey,label:String(data.get('label')).trim()});form.reset();update(result,'초대를 등록했습니다. 상대방이 자신의 실행기로 로그인할 수 있습니다.'); }
      catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    };
    account('status').then(result=>update(result)).catch(error=>{status.textContent=error.message;linkState.textContent=error.message;openState.textContent=error.message;});
  }
  window.OfficeMembers=Object.freeze({mount});
})();
