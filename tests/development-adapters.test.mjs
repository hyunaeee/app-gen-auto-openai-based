import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDevelopmentScaffold, suggestProjectType} from '../bridge/development-adapters.mjs';
import {validateDevelopmentFiles} from '../bridge/development-workspace.mjs';

const pdf = 'PDF를 업로드하면 문서 내용을 분석하고 질문에 답변하며 답변의 근거 페이지를 표시하는 웹앱을 만들어줘.';
const issue = 'GitHub Issue를 분석하고 관련 코드를 탐색한 뒤 수정안을 생성하고 테스트하는 AI Agent를 만들어줘.';

test('type suggestions preserve prototypes and reuse the same classifier as the studio', () => {
  assert.equal(suggestProjectType('동네책방 앱'), 'app');
  assert.equal(suggestProjectType(pdf), 'fullstack');
  assert.equal(suggestProjectType(issue), 'agent');
  assert.equal(suggestProjectType('PDF 업로드 와이어프레임'), 'app');
});

test('PDF scaffold locks its offline parser and maps each required function to code and a probe', async () => {
  const project = await createDevelopmentScaffold({projectType:'fullstack', brief:pdf});
  assert.equal(project.adapterId, 'pdf-rag');
  assert.doesNotThrow(() => validateDevelopmentFiles(project.files));
  const wheel = Buffer.from(project.files['vendor/pypdf-7.2.0-py3-none-any.whl.b64'], 'base64');
  assert.match(project.files['requirements.lock'], new RegExp(createHash('sha256').update(wheel).digest('hex')));
  assert.deepEqual(project.requirements.map(r => r.id), ['pdf-upload','pdf-citation','pdf-missing','pdf-access']);
  for (const requirement of project.requirements) {
    assert.deepEqual(requirement.evidenceIds, [requirement.id]);
    assert.equal(requirement.status, 'IMPLEMENTED_UNVERIFIED');
    for (const path of requirement.files) assert.ok(Object.hasOwn(project.files, path));
  }
  assert.deepEqual(JSON.parse(project.files['docs/architecture.json']).files, Object.keys(project.files).sort());
  assert.match(project.files['frontend/style.css'], /--accent: #[\da-f]{6}/);
});

test('extra scope and external requirements cannot be marked verified by the base PDF tests', async () => {
  const {requirements} = await createDevelopmentScaffold({projectType:'fullstack',brief:pdf+' OAuth 로그인과 결제, 메모 공유도 추가해줘.',
    spec:{features:['사용자 초대'],featureDetails:[{name:'사용자 초대',acceptance:['초대받은 사용자만 접근한다.']}]}});
  assert.equal(requirements.find(r=>r.id==='requested-scope').status, 'MANUAL_VERIFICATION_REQUIRED');
  assert.equal(requirements.find(r=>r.id==='accounts').status, 'INTEGRATION_REQUIRED');
  assert.deepEqual(requirements.find(r=>r.name==='사용자 초대').acceptance, ['초대받은 사용자만 접근한다.']);
});

test('scope checks recognize supported paraphrases and keep unknown modifiers open', async () => {
  const covered=[
    ['fullstack','PDF 문서를 올리면 질문에 답하고 출처 쪽수를 보여주는 웹앱을 만들어 주세요.'],
    ['fullstack','Build a web app where I upload a PDF, ask questions about the document and see answers with page references.'],
    ['agent','GitHub 이슈와 관련 코드를 찾아 수정안을 제안하고 테스트하는 AI 에이전트를 만들어줘.'],
    ['agent','Build an AI agent to inspect GitHub issues, find related source files, propose a patch and run tests.']
  ];
  for(const [projectType,brief] of covered){
    const {requirements}=await createDevelopmentScaffold({projectType,brief});
    assert.ok(!requirements.some(r=>r.id==='requested-scope'),brief);
    if(projectType==='agent')assert.equal(requirements.find(r=>r.id==='issue-freeform').status,'INTEGRATION_REQUIRED');
  }
  for(const extension of [' Share private links.',' Also add OAuth.',' OCR도 지원해줘.',' with vector embeddings.',' 답변만 표시해줘.',' the first 50 pages.']){
    const {requirements}=await createDevelopmentScaffold({projectType:'fullstack',brief:covered[0][1]+extension});
    assert.equal(requirements.find(r=>r.id==='requested-scope')?.status,'MANUAL_VERIFICATION_REQUIRED',extension);
  }
  for(const brief of ['Upload questions and create a PDF document from the answers.',
    'Upload a PDF, ask questions and see answers with page citations. Display the uploaded document.']){
    const {requirements}=await createDevelopmentScaffold({projectType:'fullstack',brief});
    assert.ok(requirements.some(r=>r.id==='requested-scope'),brief);
  }
});

test('Issue scaffold has a local testable snapshot and separates free-form model use', async () => {
  const {files, adapterId, requirements} = await createDevelopmentScaffold({projectType:'agent',brief:issue});
  assert.equal(adapterId, 'issue-agent');
  assert.doesNotThrow(() => validateDevelopmentFiles(files));
  const input = JSON.parse(files['examples/issue.json']);
  assert.match(input.files['greeting.py'], /Helo/);
  assert.match(input.files['tests/test_greeting.py'], /Hello/);
  assert.equal(requirements.find(r=>r.id==='issue-freeform').status, 'INTEGRATION_REQUIRED');
  assert.ok(files['backend/mcp.py']);
  assert.ok(files['backend/mcp_client.py']);
  assert.match(files['README.md'],/python -m backend\.mcp_client examples\/issue\.json/);
});

test('Issue URL and source requests generate the reader, review page, and per-project network criterion', async () => {
  const brief='GitHub Issue URL에서 본문과 저장소 코드를 직접 가져오는 기능';
  const {adapterId, files, requirements, architecture}=await createDevelopmentScaffold({projectType:suggestProjectType(brief),brief});
  assert.equal(adapterId,'issue-agent');
  assert.ok(files['backend/github_source.py']);
  assert.ok(files['frontend/index.html']);
  assert.match(architecture.stack.frontend,/HTML/);
  assert.equal(requirements.find(row=>row.id==='github-issue-url')?.status,'INTEGRATION_REQUIRED');
  assert.ok(!requirements.some(row=>row.id==='issue-freeform'||row.id==='requested-scope'));
});

test('unknown project scopes start with a minimal server and require independent review', async () => {
  for (const [projectType, expected] of [['agent','python-agent'], ['fullstack','python-web']]) {
    const {files, adapterId, requirements} = await createDevelopmentScaffold({projectType, brief:'이벤트 일정을 집계해줘'});
    assert.equal(adapterId, expected);
    assert.ok(files['backend/server.py']);
    assert.equal(files['backend/agent.py'],undefined);
    assert.equal(files['backend/parse.py'],undefined);
    assert.equal(requirements.find(r => r.id === 'requested-scope').status,'MANUAL_VERIFICATION_REQUIRED');
  }
  const digest=await createDevelopmentScaffold({projectType:'agent',brief:'GitHub Issue 목록의 담당자별 통계를 집계해줘.'});
  assert.equal(digest.adapterId,'python-agent');
});
