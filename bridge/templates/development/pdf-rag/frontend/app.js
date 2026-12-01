const byId = id => document.getElementById(id);
let documentAccess;

async function responseData(response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
  return data;
}

byId('upload').onclick = async () => {
  const file = byId('document').files[0];
  if (!file) { byId('status').textContent = 'PDF 파일을 선택하세요.'; return; }
  byId('upload').disabled = true;
  byId('submit').disabled = true;
  byId('result').textContent = '';
  documentAccess = null;
  try {
    documentAccess = await responseData(await fetch('/api/documents', {method: 'POST', headers: {'Content-Type': 'application/pdf'}, body: file}));
    byId('status').textContent = file.name + ' · ' + documentAccess.pages + '쪽을 읽었습니다.';
    byId('submit').disabled = false;
  } catch (error) { byId('status').textContent = error.message; }
  finally { byId('upload').disabled = false; }
};

byId('ask').onsubmit = async event => {
  event.preventDefault();
  if (!documentAccess) return;
  try {
    const data = await responseData(await fetch('/api/questions', {method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + documentAccess.accessToken},
      body: JSON.stringify({documentId: documentAccess.documentId, question: byId('question').value})}));
    byId('result').textContent = data.answer + data.citations.map(item => ' [' + item.page + '쪽]').join('');
  } catch (error) { byId('result').textContent = error.message; }
};
