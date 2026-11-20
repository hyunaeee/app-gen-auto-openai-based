(() => {
  'use strict';
  function mount(host, subject) {
    host.innerHTML = `<div class="title"><div><h1>작업실 초대</h1><p>초대받은 사람은 자신의 ChatGPT 계정과 개인 실행기로 로그인해 자기 프로젝트를 이어갑니다.</p></div></div>
      <section class="invite-guide"><h2>처음 초대하는 순서</h2>
      <ol><li><strong>상대방에게 실행기 보내기</strong><p>상대방의 운영체제에 맞는 실행기를 전달하세요. Node.js 22 이상과 공식 Codex CLI가 필요합니다.</p>
      <a class="quiet" href="/assets/naoner-windows.zip" download>Windows 실행기 받기</a> <a class="quiet" href="/assets/naoner-macos.zip" download>macOS 실행기 받기</a> <button type="button" data-copy-guide class="quiet">상대방용 안내 복사</button></li>
      <li><strong>상대방의 공개키 받기</strong><p>압축을 풀고 Windows에서는 <code>start-naoner.cmd</code>, Mac에서는 <code>start-naoner.command</code>를 엽니다. 본인의 ChatGPT 계정으로 Codex에 로그인한 뒤 실행기에 표시된 <code>owner-public.pem</code> 파일을 운영자에게 보냅니다.</p></li>
      <li><strong>운영자가 아래에 초대 등록하기</strong><p>알아보기 쉬운 별칭을 정하고 받은 PEM 파일을 선택하세요. 메모장으로 열어 BEGIN부터 END까지 붙여넣어도 됩니다. 등록하면 아래 목록에서 확인할 수 있습니다.</p></li>
      <li><strong>상대방이 작업실 열기</strong><p>실행기 창을 켜 둔 상태로 MO 홈페이지에서 <b>내 PC 계정으로 작업실 열기</b>를 누릅니다. 브라우저가 로컬 네트워크 연결을 요청하면 허용하세요. 로그인 후 상대방 본인의 프로젝트가 나타납니다.</p></li></ol>
      <details><summary>공개키를 다시 찾거나 연결 문제 해결하기</summary>
      <p>압축을 푼 폴더에서 다음 명령으로 공개키를 다시 확인할 수 있습니다.</p>
      <p>Windows · PowerShell<br><code>.\\start-naoner.cmd --public-key</code><br>macOS · Terminal<br><code>./start-naoner.command --public-key</code></p>
      <p>초대가 필요하다는 메시지가 보이면 등록한 공개키를 확인하세요. 연결에 실패하면 실행기 창과 브라우저의 로컬 네트워크 권한을 확인하세요.</p>
      <a href="https://nodejs.org/en/download" target="_blank" rel="noopener">Node.js 받기</a> · <a href="https://developers.openai.com/codex/cli/" target="_blank" rel="noopener">Codex CLI 설치 안내</a></details></section>
      <section class="member-panel"><h2>새 사용자 초대</h2>
      <form><label>사용자 별칭<input name="label" required maxlength="60" placeholder="작업실을 구분할 이름"></label>
      <label>공개키 파일 선택<input type="file" accept=".pem,text/plain" data-pem></label>
      <label>실행기 공개키<textarea name="publicKey" required maxlength="1000" rows="4" placeholder="-----BEGIN PUBLIC KEY-----"></textarea></label>
      <p>상대방의 개인 실행기가 만든 초대용 공개키를 붙여넣으세요.</p>
      <button type="submit" class="primary">작업실 초대</button></form></section>
      <section class="member-list"><h2>초대한 사용자</h2><p role="status">목록을 불러오는 중입니다.</p><ul></ul></section>`;
    const form=host.querySelector('form'), status=host.querySelector('[role="status"]'), list=host.querySelector('ul');
    host.querySelector('[data-copy-guide]').onclick=async event=>{
      const studio='https://me-owner.vercel.app';
      const downloads='Windows · '+studio+'/assets/naoner-windows.zip (start-naoner.cmd)\nmacOS · '+studio+'/assets/naoner-macos.zip (start-naoner.command)';
      const guide=OfficeLocale.t(
        'MO 작업실 초대 안내\n1. Node.js 22 이상과 공식 Codex CLI를 설치하세요. https://developers.openai.com/codex/cli/\n2. 사용하는 운영체제에 맞는 실행기를 받아 압축을 풀고 괄호 안의 파일을 여세요.\n'+downloads+'\n3. 본인의 ChatGPT 계정으로 Codex에 로그인하고, 실행기 창에 표시된 owner-public.pem 파일을 저에게 보내주세요.\n4. 초대 등록 후 실행기를 켜 두고 '+studio+' 에서 ‘내 PC 계정으로 작업실 열기’를 누르세요. 브라우저가 로컬 네트워크 접근을 요청하면 허용해 주세요.',
        'MO studio invitation\n1. Install Node.js 22 or later and the official Codex CLI. https://developers.openai.com/codex/cli/\n2. Download the launcher for your operating system, extract the ZIP and open the file in parentheses.\n'+downloads+'\n3. Sign in to Codex with your ChatGPT account. Send me the owner-public.pem file shown in the launcher.\n4. Once invited, keep the launcher open and select “Open with my PC account” at '+studio+'. Allow local network access if prompted.'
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
    function update(data, message) {
      list.replaceChildren();
      const people=data.members||[];
      form.querySelector('button').disabled=data.cloudAvailable===false;
      status.textContent=message||(data.cloudAvailable===false?'계정 저장소 연결을 확인해 주세요.':people.length?'':'아직 초대한 사용자가 없습니다.');
      for(const person of people) {
        const row=document.createElement('li'), name=document.createElement('strong'), remove=document.createElement('button');
        name.textContent=person.label||'초대한 사용자';
        remove.type='button';remove.className='quiet';remove.textContent='초대 해제';remove.setAttribute('aria-label',name.textContent+' 초대 해제');
        row.append(name,remove);list.append(row);
        remove.onclick=async()=>{
          if(!window.confirm(name.textContent+'의 작업실 접속 초대를 해제할까요? 저장한 프로젝트는 보관됩니다.'))return;
          remove.disabled=true;
          try { update(await account('remove',{subject:person.subject}),'초대를 해제했습니다.'); }
          catch(error){remove.disabled=false;status.textContent=error.message;}
        };
      }
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form), publicKey=String(data.get('publicKey')).trim();
      if(!/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----$/.test(publicKey)){status.textContent='실행기가 제공하는 공개키 전체를 확인해 주세요.';return;}
      const button=form.querySelector('button');button.disabled=true;
      try { const result=await account('invite',{publicKey,label:String(data.get('label')).trim()});form.reset();update(result,'초대를 등록했습니다. 상대방이 자신의 실행기로 로그인할 수 있습니다.'); }
      catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    };
    account('status').then(result=>update(result)).catch(error=>{status.textContent=error.message;});
  }
  window.OfficeMembers=Object.freeze({mount});
})();
