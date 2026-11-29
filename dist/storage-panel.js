(() => {
  'use strict';
  const t=(ko,en)=>window.OfficeLocale.t(ko,en);
  const h=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const size=n=>!Number.isFinite(n)?'—':n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
  function metric(title,value,note){
    return '<div><dt>'+h(title)+'</dt><dd>'+h(value)+'</dd><small>'+h(note)+'</small></div>';
  }
  async function mountPassword(section,connection,account){
    if(typeof connection.workspacePasswordSet!=='function')return;
    const set=await connection.workspacePasswordSet().catch(()=>null);
    if(set===null||!section.isConnected)return;
    const state=section.querySelector('[data-password-state]'),form=section.querySelector('form'),feedback=section.querySelector('[data-password-feedback]'),button=form.querySelector('button');
    const show=done=>{
      state.textContent=(done
        ?t('작업실 암호가 정해져 있습니다. 같은 Codex 계정으로 로그인한 다른 기기에서 작업실 열기를 누르고 이 암호를 한 번 입력하면 같은 작업실이 열립니다.','A workspace password is set. On another device signed in to the same Codex account, open the studio and enter it once to use this workspace.')
        :t('작업실 암호를 정하면 같은 Codex 계정으로 로그인한 다른 기기에서 암호를 한 번 입력해 이 작업실을 엽니다. 복구 파일을 옮기지 않아도 됩니다.','Set a workspace password to open this workspace from another device signed in to the same Codex account. No recovery file is needed.'))+
        (account.backupEnabled?'':' '+t('프로젝트까지 함께 열려면 클라우드 백업을 켜 주세요.','Turn on cloud backup so your projects follow you.'));
      button.textContent=done?t('암호 바꾸기','Change password'):t('작업실 암호 정하기','Set workspace password');
    };
    show(set);section.hidden=false;
    form.onsubmit=async event=>{
      event.preventDefault();
      const password=form.elements.password.value;
      if(password!==form.elements.again.value){feedback.textContent=t('두 암호가 서로 다릅니다.','The two passwords do not match.');return;}
      button.disabled=true;feedback.textContent=t('암호를 저장하고 있습니다.','Saving the password.');
      try{await connection.setWorkspacePassword(password);form.reset();show(true);feedback.textContent=t('작업실 암호를 저장했습니다. 암호는 다시 볼 수 없으니 따로 기억해 두세요.','Workspace password saved. It cannot be shown again, so keep it somewhere safe.');}
      catch(error){feedback.textContent=error.message;}
      finally{button.disabled=false;}
    };
  }
  async function mount(host,{vault,connection,projects,refresh,say}){
    const account=connection.workspace;
    host.innerHTML='<h2>'+t('저장 공간','Project storage')+'</h2><p role="status">'+t('저장 위치별 사용량을 확인하고 있습니다.','Checking usage at each storage location.')+'</p>';
    const results=await Promise.allSettled([vault.read(),connection.api('vault/usage',{}),account.cloudAvailable?connection.cloud('vault/usage',{}):null]);
    if(!host.isConnected)return;
    const [rows,pc,cloud]=results.map(r=>r.status==='fulfilled'?r.value:null);
    const local=Array.isArray(rows)?new Map(rows.filter(r=>!r.deleted).map(r=>[r.id,r])):null;
    const pcData=typeof pc?.directory==='string'&&Array.isArray(pc.records)?pc:null;
    const cloudData=Array.isArray(cloud?.records)?cloud:null;
    const total=local?[...local.values()].reduce((sum,r)=>sum+r.data.byteLength,0):null;
    const pcRows=new Map((pcData?.records||[]).map(r=>[r.id,r]));
    const cloudRows=new Map((cloudData?.records||[]).map(r=>[r.id,r]));
    const projectRows=projects.map(p=>{
      const r=local?.get(p.id),disk=pcRows.get(p.id),remote=cloudRows.get(p.id);
      const status=(exists,synced)=>exists?(synced?t('최신','Current'):t('이전 버전','Older version')):t('대기','Pending');
      return '<tr><th scope="row">'+h(p.name||p.brief)+'</th><td>'+size(r?.data.byteLength)+'</td><td>'+size(disk?.bytes)+(pcData?' · '+status(disk,!!r?.base&&r.base===r.tag):'')+'</td><td>'+size(remote?.bytes)+(cloudData&&account.backupEnabled?' · '+status(remote,!!r?.cloudBase&&r.cloudBase===r.tag):'')+'</td><td><button type="button" class="quiet" data-project-file="'+h(p.id)+'">'+t('파일로 보관','Save a file')+'</button></td></tr>';
    });
    const cloudState=account.backupEnabled?t('켜짐','On'):t('꺼짐','Off');
    host.innerHTML='<h2>'+t('저장 공간','Project storage')+'</h2><dl class="storage-usage">'+
      metric(t('이 브라우저','This browser'),size(total),t('최신 프로젝트의 암호화 데이터','Encrypted data for current projects'))+
      metric(t('내 컴퓨터','My computer'),size(pcData?.bytes),t('PC 백업 파일의 전체 버전 합계','All versions of the backup files'))+
      metric(t('클라우드 백업','Cloud backup'),cloudData?size(cloudData.bytes)+' / '+size(cloudData.limit):'—',cloudState+(cloudData?' · '+t('프로젝트당 ','Per project ')+size(cloudData.perProjectLimit):''))+'</dl>'+
      '<details><summary>'+t('정확한 저장 위치와 프로젝트별 용량','Storage locations and individual project sizes')+'</summary><div class="storage-details"><dl><dt>'+t('브라우저','Browser')+'</dt><dd><code>'+h(location.origin)+' → IndexedDB → '+h(vault.db?.name||'')+' → projects</code></dd><dt>'+t('PC 백업 폴더','PC backup folder')+'</dt><dd><code>'+h(pcData?.directory||t('최신 실행기를 연결하면 실제 경로가 표시됩니다.','Connect the current launcher to see its folder.'))+'</code></dd><dt>'+t('클라우드','Cloud')+'</dt><dd>'+h(account.cloudAvailable?t('본인 계정 전용 Vercel Blob · ','Private Vercel Blob for your account · ')+cloudState:t('연결 전','Unavailable'))+'</dd></dl>'+
      (projectRows.length?'<div class="storage-table"><table><thead><tr>'+[t('프로젝트','Project'),t('브라우저','Browser'),t('PC 백업','PC backup'),t('클라우드','Cloud'),t('파일','File')].map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+projectRows.join('')+'</tbody></table></div>':'')+
      '<p>'+t('원하는 폴더에 .mo-project 파일을 보관하세요. 이 파일은 현재 작업실의 키로 암호화됩니다. 다른 기기에서는 같은 계정으로 연결하고 기존 작업실 키를 복구한 뒤 가져오세요. 가져온 프로젝트는 새 사본으로 추가됩니다.','Keep the .mo-project file in a folder you choose. It is encrypted with this workspace’s key. On another device, connect the same account and recover the original workspace key before importing. Each import creates a new copy.')+'</p></div></details>'+
      '<button type="button" class="quiet" data-import-project>'+t('프로젝트 파일 가져오기','Import a project file')+'</button><input hidden type="file" accept=".mo-project" data-import-file><p role="status" class="storage-feedback"></p>'+
      '<section class="workspace-password" data-workspace-password hidden><h3>'+t('다른 기기에서 열기','Open on another device')+'</h3><p data-password-state></p>'+
      '<form><input type="password" name="password" required minlength="8" maxlength="256" autocomplete="new-password" aria-label="'+t('작업실 암호','Workspace password')+'" placeholder="'+t('작업실 암호 (8자 이상)','Workspace password (8+ characters)')+'">'+
      '<input type="password" name="again" required minlength="8" maxlength="256" autocomplete="new-password" aria-label="'+t('작업실 암호 확인','Confirm workspace password')+'" placeholder="'+t('한 번 더 입력','Enter it again')+'">'+
      '<button type="submit" class="quiet"></button></form><p role="status" data-password-feedback></p></section>';
    void mountPassword(host.querySelector('[data-workspace-password]'),connection,account);
    const feedback=host.querySelector('.storage-feedback'),input=host.querySelector('[data-import-file]');
    const message=s=>{feedback.textContent=s;say(s);};
    host.querySelector('[data-import-project]').onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      input.value='';
      try{const imported=await window.OfficeProjectFiles.importProject(file,vault);await refresh();say(t('새 사본을 가져왔습니다. ','Imported a new copy. ')+(imported.name||''));}
      catch(e){message(e.message);}
    };
    for(const button of host.querySelectorAll('[data-project-file]')){
      button.onclick=async()=>{
        button.disabled=true;
        try{
          const id=button.dataset.projectFile,project=projects.find(p=>p.id===id);
          const name=(project?.name||'project').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,72)+'.mo-project';
          let handle=null;
          if(window.showSaveFilePicker){
            try{handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'MO project',accept:{'application/octet-stream':['.mo-project']}}]});}
            catch(error){if(!['SecurityError','NotSupportedError'].includes(error.name))throw error;}
          }
          const {blob,filename}=await window.OfficeProjectFiles.exportProject(id,vault);
          if(handle){const writer=await handle.createWritable();await writer.write(blob);await writer.close();}
          else{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
          message(handle?t('선택한 파일에 저장했습니다.','Saved to the selected file.'):t('브라우저 다운로드에서 프로젝트 파일을 확인하세요.','Find the project file in your browser downloads.'));
        }catch(e){if(e.name!=='AbortError')message(e.message);}
        finally{button.disabled=false;}
      };
    }
  }
  window.OfficeStoragePanel=Object.freeze({mount});
})();
