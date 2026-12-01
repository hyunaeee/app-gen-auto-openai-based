'use strict';

const byId = id => document.getElementById(id);
const localAddress = window.location.protocol === 'http:' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
let snapshot = null;
let busy = false;

function statusMessage(message, isError = false) {
  const status = byId('status');
  status.textContent = message;
  status.dataset.error = String(isError);
}

function setBusy(value) {
  busy = value;
  byId('import-fields').disabled = busy || !localAddress;
  byId('model-fields').disabled = busy || !snapshot || !localAddress;
  byId('local-button').disabled = busy || !snapshot || !localAddress;
}

function clearProposal() {
  byId('proposal').hidden = true;
  byId('proposal-path').textContent = '';
  byId('patch').textContent = '';
}

function resetSnapshot() {
  snapshot = null;
  byId('preview').hidden = true;
  byId('analysis').hidden = true;
  byId('openai-key').value = '';
  byId('files').replaceChildren();
  for (const id of ['issue-title', 'issue-body', 'repository', 'commit', 'source-warnings']) {
    byId(id).textContent = '';
  }
  clearProposal();
  statusMessage('');
  setBusy(busy);
}

async function post(path, body, headers = {}) {
  if (!localAddress) throw new Error('이 화면은 로컬 서버에서 여세요.');
  let response;
  try {
    response = await fetch(path, {
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error('로컬 서버에 연결하지 못했습니다. 서버가 실행 중인지 확인하세요.');
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new Error('로컬 서버의 응답을 읽지 못했습니다.');
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : '요청을 처리하지 못했습니다.');
  return data;
}

function showSnapshot(data) {
  const { issue, source, files } = data;
  const entries = Object.entries(files);
  byId('issue-title').textContent = issue.title;
  byId('issue-body').textContent = issue.body || 'Issue 본문이 비어 있습니다.';
  byId('repository').textContent = source.repository;
  byId('commit').textContent = source.commit;
  byId('files-heading').textContent = '코드 파일 ' + entries.length + '개';
  for (const [path, content] of entries) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = path;
    const pre = document.createElement('pre');
    pre.textContent = content;
    pre.tabIndex = 0;
    pre.setAttribute('aria-label', path);
    details.append(summary, pre);
    byId('files').append(details);
  }
  const warnings = source.warnings || [];
  byId('source-warnings').textContent = warnings.join(' ');
  byId('source-warnings').hidden = warnings.length === 0;
  snapshot = { issue, files, source };
  byId('preview').hidden = false;
  byId('analysis').hidden = false;
}

for (const id of ['issue-url', 'paths']) {
  byId(id).addEventListener('input', resetSnapshot);
}

byId('import-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !localAddress) return;
  const token = byId('github-token').value.trim();
  byId('github-token').value = '';
  resetSnapshot();
  setBusy(true);
  statusMessage('GitHub에서 Issue와 코드를 가져오는 중입니다.');
  try {
    const paths = byId('paths').value.split(/\r?\n/).map(path => path.trim()).filter(Boolean);
    const body = { issueUrl: byId('issue-url').value.trim() };
    if (paths.length) body.paths = paths;
    const data = await post('/api/github-issue', body, token ? { 'X-GitHub-Token': token } : {});
    showSnapshot(data);
    statusMessage('가져온 Issue와 코드 파일을 확인하세요.');
  } catch (error) {
    statusMessage(error.message, true);
  } finally {
    setBusy(false);
  }
});

async function propose(useModel) {
  if (busy || !snapshot || !localAddress) return;
  const body = { ...snapshot, allowModel: useModel };
  const headers = {};
  if (useModel) {
    headers['X-OpenAI-Key'] = byId('openai-key').value.trim();
    byId('openai-key').value = '';
    body.model = byId('model').value.trim();
  }
  clearProposal();
  setBusy(true);
  statusMessage(useModel ? 'OpenAI에 수정안을 요청했습니다.' : '로컬 규칙으로 수정안을 만드는 중입니다.');
  try {
    const result = await post('/api/analyze', body, headers);
    byId('proposal-path').textContent = result.path;
    byId('patch').textContent = result.patch;
    byId('proposal').hidden = false;
    statusMessage('변경 제안을 아래에서 확인하세요.');
    byId('patch').focus();
  } catch (error) {
    statusMessage(error.message, true);
  } finally {
    setBusy(false);
  }
}

byId('model-form').addEventListener('submit', event => {
  event.preventDefault();
  propose(true);
});
byId('local-button').addEventListener('click', () => propose(false));
if (!localAddress) statusMessage('로컬 서버를 실행한 뒤 localhost 또는 127.0.0.1 주소로 접속하세요.', true);
setBusy(false);
