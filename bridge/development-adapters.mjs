import { readFile } from 'node:fs/promises';
import '../dist/project-types.js';
import templatePaths from './templates/development/manifest.json' with {type:'json'};

export const suggestProjectType = brief => globalThis.OfficeProjectTypes.suggest(brief);
const templates = new URL('./templates/development/', import.meta.url);
const pending = 'IMPLEMENTED_UNVERIFIED';
const manual = 'MANUAL_VERIFICATION_REQUIRED';
const integration = 'INTEGRATION_REQUIRED';

const criteria = {
  'pdf-upload': ['PDF 업로드와 쪽별 텍스트 추출', 'PDF 두 쪽을 보내면 쪽수 2를 반환한다. PDF 형식이 아닌 파일은 거절한다.', ['backend/parse.py', 'backend/service.py'], ['POST /api/documents'], ['documents', 'chunks']],
  'pdf-citation': ['질문에 맞는 구절과 근거 페이지', '둘째 쪽에만 있는 임의의 문구를 질문하면 문구와 2쪽을 반환한다.', ['backend/service.py', 'frontend/app.js'], ['POST /api/questions'], ['chunks']],
  'pdf-missing': ['문서에 근거가 없는 질문', '무관한 질문을 보내면 found=false와 빈 출처 목록을 반환한다.', ['backend/service.py'], ['POST /api/questions'], ['chunks']],
  'pdf-access': ['문서별 열람 권한', '토큰이 없거나 다른 문서의 토큰을 쓰면 질문을 거절한다.', ['backend/service.py'], ['POST /api/questions'], ['documents']],
  'issue-input': ['Issue와 소스 파일 탐색', '서로 다른 파일 두 개를 보내면 해당 문구가 있는 파일을 찾아낸다.', ['backend/agent.py'], ['POST /api/analyze'], ['Issue', 'Snapshot']],
  'issue-patch': ['파일 단위 수정안', '지정한 파일의 고유 문구만 바꾸고 unified diff를 반환한다.', ['backend/agent.py'], ['POST /api/analyze'], ['Proposal']],
  'issue-regression': ['수정 전후 테스트', '별도 컨테이너에서 같은 기대값을 시험해 원본의 실패와 수정본의 통과를 확인한다.', ['backend/cli.py', 'examples/issue.json'], [], ['Proposal']],
  'issue-readonly': ['원본 보존과 수정 제안 재현', '동일한 입력으로 다시 요청하면 원본과 같은 패치를 받고 범위 밖의 경로는 거절된다.', ['backend/agent.py'], ['POST /api/analyze'], ['Snapshot']],
  health: ['서버 기동', '서버를 시작한 뒤 GET /health가 {ok:true}를 반환한다.', ['backend/server.py'], ['GET /health'], []]
};
const profiles = {
  'pdf-rag': {
    name: 'PDF 질의응답', ids: ['pdf-upload', 'pdf-citation', 'pdf-missing', 'pdf-access'],
    api: ['GET / — 업로드·질문 폼', 'POST /api/documents — application/pdf → documentId, accessToken, pages',
      'POST /api/questions — JSON {documentId, question, allowModel?}, Authorization: Bearer … → found, answer, citations[{page,text}]. 모델 호출은 X-Model-Token도 필요하다.'],
    models: ['documents(id PRIMARY KEY, owner SHA-256, expires INTEGER)', 'chunks(doc, page INTEGER, body TEXT); INDEX document_chunks(doc)'],
    flow: ['브라우저 → PDF 바이트 → 제한 시간 안에 별도 파서 실행 → 쪽별 구절 → SQLite',
      '문서 토큰 → 검색어 비교 → 발췌문과 쪽수. allowModel을 켠 API 요청은 해당 구절과 질문으로 모델 답변을 요청한다.'],
    limits: ['암호 PDF와 스캔 이미지의 OCR은 지원하지 않는다.', '로컬 검색은 단어 겹침과 근거 구절 발췌를 사용한다. 동의어 검색과 답변의 의미 검증은 별도 시험이 필요하다.',
      '원본 바이트는 보관하지 않는다. 추출한 텍스트는 로컬 DB에 평문으로 저장하며 만료된 문서는 다음 요청에서 제거한다.'],
    auth: '문서마다 임의의 토큰을 발급하고 DB에 토큰의 SHA-256을 저장한다. 계정 기능은 포함하지 않는다.',
    env: ['BIND_HOST', 'PORT', 'DATA_DIR', 'ENABLE_MODEL', 'MODEL_ACCESS_TOKEN', 'OPENAI_API_KEY', 'OPENAI_MODEL']
  },
  'issue-agent': {
    name: 'GitHub Issue 분석 Agent', ids: ['issue-input', 'issue-patch', 'issue-regression', 'issue-readonly'],
    api: ['GET / — GitHub Issue 불러오기와 수정안 검토', 'POST /api/github-issue — JSON {issueUrl, paths?} → issue, files, source.commit. 비공개 저장소에는 X-GitHub-Token을 보낸다.',
      'POST /api/analyze — JSON {issue:{title,body}, files:{path:content}, allowModel?, model?} → requirement, mode, path, before, after, patch, testStatus, remoteWrites. 모델을 쓸 때 X-OpenAI-Key에 본인의 키를 보낸다.',
      'MCP stdio — initialize → notifications/initialized → tools/list → tools/call(analyze_issue)',
      'MCP 클라이언트 — python -m backend.mcp_client examples/issue.json', 'CLI — python -m backend.cli examples/issue.json --test'],
    models: ['Issue(title, body)', 'Snapshot(files: path → text, source: repository, branch, commit, paths)', 'Proposal(path, before, after, patch, testStatus)'],
    flow: ['GitHub Issue URL → 제목·본문과 기본 브랜치의 커밋 확인 → 관련 파일 선택 → 코드 미리보기',
      '검토한 Issue와 코드 → 로컬 문구 교체 또는 사용자 키로 OpenAI 호출 → 파일 하나의 수정안과 unified diff',
      'CLI의 --test → 원본과 수정본을 개별 Docker 컨테이너에서 시험 → 종료 코드와 로그'],
    limits: ['GitHub.com에서 기본 브랜치의 한 커밋을 읽는다. 관련 파일은 최대 8개까지 불러오며 경로를 직접 지정할 수 있다.',
      '로컬 규칙은 본문에 명시한 고유 문구 한 건을 교체한다. 자유 형식 요청에는 본인 계정의 OpenAI API 키와 모델 ID를 사용한다.',
      'CLI의 --test는 tests/에 있는 Python unittest를 실행한다. HTTP와 MCP는 수정안만 반환한다.'],
    auth: '공개 이슈는 로그인 없이 읽는다. 비공개 저장소에는 Issues와 Contents 읽기 권한이 필요하다. 웹 입력 키는 해당 요청에서만 쓴다.',
    env: ['BIND_HOST', 'PORT', 'GITHUB_TOKEN', 'OPENAI_API_KEY', 'OPENAI_MODEL']
  }
};
const basic = type => ({
  name: type === 'agent' ? 'Python Agent 프로젝트' : 'Python 웹 프로젝트',
  ids: ['health'], api: [], models: [], flow: ['HTTP 요청 → 로컬 Python 서버 → JSON 응답'],
  limits: ['기본 산출물에는 서버 기동 경로만 있다. 원문에서 요청한 기능은 구현과 인수 검사가 필요하다.'],
  auth: '루프백에서만 실행한다. 계정과 인가 정책은 미정이다.', env: ['BIND_HOST', 'PORT']
});

function wantsIssueSource(text) {
  return /url|링크|주소/i.test(text) && /코드|소스|파일|저장소|\b(?:code|sources?|files?|repository|repo)\b/i.test(text) &&
    /가져|불러|읽|탐색|조회|fetch|import|read|load|retrieve/i.test(text);
}
function selectAdapter(type, brief) {
  if (type === 'fullstack' && /\bpdf\b/i.test(brief) && /rag|질의|질문|근거|답변|question|answer|citation|retriev/i.test(brief)) return 'pdf-rag';
  if (type === 'agent' && /github|깃허브/i.test(brief) && /issue|이슈/i.test(brief) &&
      (/수정|패치|변경안|고쳐|수리|patch|repair|\bfix(?:es|ing)?\b/i.test(brief) || wantsIssueSource(brief))) return 'issue-agent';
  return type === 'agent' ? 'python-agent' : 'python-web';
}

// Copy only reviewed sources. Local parser caches, operator .env files and a
// document database from a manual template run never belong in a new project.
async function loadTemplate(id) {
  const entries = await Promise.all(templatePaths[id].map(async path =>
    [path, await readFile(new URL(id + '/' + path, templates), 'utf8')]));
  return Object.fromEntries(entries);
}

const normalized = text => text.toLowerCase().replace(/[\s\p{P}]+/gu, '');
const words = text => new Set(text.toLowerCase().split(/\s+/).filter(Boolean));
const sharedWords = words(`
  i me my user users can lets let that which where to the a an and with in on then for of from is
  build create make please application app web website local show shows display displays result results
  나 내 사용자가 사용자 이용자 웹 웹앱 웹앱을 앱 애플리케이션 어플리케이션 프로그램 로컬
  만들 만들어 만들어줘 만들어주세요 만들어주는 만들어주고 제작해줘 제작해주세요 구축해줘
  줘 주세요 싶어 싶어요 뒤 후 다음 때 및 보고 보여줘 보여주세요 보여주는 보여주고
  표시 표시하는 표시해줘 표시하고 표시해주세요 확인 확인하는 확인하고 있는 기능 제공하는
`);
const capabilityWords = {
  'pdf-rag': words(`
    pdf pdfs upload uploads uploading uploaded document documents file files text content contents
    ask asks answer answers answering question questions about return returns give gives see
    cited cite cites citing citation citations source sources references reference page pages number numbers
    relevant passage passages find finds reads read analyze analyzes search searches qa rag
    문서 파일 텍스트 내용 구절 본문 근거 출처 페이지 쪽 쪽수 페이지번호 번호 원문 검색 발췌
    올려 올리고 올리면 올린 올릴 올리는 업로드 업로드하고 업로드하면 업로드한 업로드하는
    읽고 읽어 읽어서 읽으면 분석 분석하고 분석해 분석해서 질문 질의 답 답변 응답 질의응답
    물어보고 물어보면 물으면 답하고 답하는 답하며 답해주는 답해 답변하고 답변하는 답변하며 답변해주는
    찾아 찾고 찾아서 찾아주는 알려줘 알려주는 함께 해당 나온 있는 적힌
  `),
  'issue-agent': words(`
    github issue issues repository repo local sample example source code files file related relevant search
    url link fetch import load read retrieve body title url에서 링크 주소 본문 제목 직접 가져오는 가져와 가져와줘 불러오는 불러와 읽는 읽어
    searches find finds inspect analyze analyses analyzes review then generate generates propose proposes
    patch patches diff change changes edit edits fix fixes test tests testing run runs both before after
    agent ai literal text explicit explicitly replacement replace specified in-memory snapshot
    깃허브 이슈 저장소 리포지토리 레포지토리 예제 예시 샘플 소스 코드 파일 스냅샷 관련 해당
    분석 분석하고 분석해서 분석해 분석한 탐색 탐색하고 탐색한 찾아 찾은 찾고 검색 검색하고
    수정안 변경안 수정 패치 차이 생성 생성하고 생성한 생성해주는 제안 제안하고 제안한
    적용 적용한 적용해 적용하고 원본 수정본 전 후 비교 검사 검증 실행 시험 테스트
    실행하고 실행하는 시험하는 검증하는 테스트하고 테스트하는 테스트해줘 테스트한다
    에이전트 명시한 지정한 명시적으로 문구 문자열 치환 교체 치환하고 교체하고 교체하는
  `)
};
const particle = /(?:에서는|에서|에는|에게|으로|은|는|이|가|의|을|를|에|와|과|로)$/u;
const latinParticle = /(?<=[a-z])(?:에서는|에서|에는|에게|으로|은|는|이|가|의|을|를|에|와|과|로)(?=[\s,.!?]|$)/gu;
function coversRequest(id, brief) {
  if (!capabilityWords[id]) return false;
  const text=brief.normalize('NFKC').toLowerCase().replace(latinParticle,'');
  // Limits, negation and new operations must get their own planning and tests.
  // Accept only known capability words and harmless inflections. Stripping
  // arbitrary unknown words would falsely approve cases like shared access.
  const tokens=text.match(/[\p{L}\p{N}]+/gu) || [];
  const supported=token=>sharedWords.has(token)||capabilityWords[id].has(token);
  if(!tokens.length || tokens.some(token=>!supported(token) && !supported(token.replace(particle,''))))return false;
  if(id==='pdf-rag'){
    // A PDF is input to retrieval. "Turn uploaded questions into a PDF"
    // uses familiar words, but has an entirely different output contract.
    const input=/pdf(?:\s*(?:문서|파일))?(?:를|을)?\s*(?:업로드|올리|올린|올려)|(?:업로드한|올린)\s*pdf|\bupload(?:ed|s|ing)?\s+(?:(?:an?|my|the)\s+)?pdfs?\b|\bpdf(?:\s+(?:file|document))?\s+upload\b/.test(text);
    const documentOutput=/(?:pdf|문서|파일)(?:\s*내용)?(?:를|을|로|으로)?\s*(?:만들|생성|보여|표시)|\b(?:show|display|give|return|create|make)\s+(?:(?:an?|my|the)\s+)?(?:uploaded\s+)?(?:pdf|document|file)s?\b(?!\s+(?:app|page|citation|reference))/.test(text);
    return input && !documentOutput && /질문|질의|물어|question/.test(text) && /답|물어|ask|answer/.test(text);
  }
  return /github|깃허브/.test(text) && /issue|이슈/.test(text) && /코드|파일|소스|저장소|code|file|source|repo|snapshot/.test(text) &&
    (wantsIssueSource(text) || /수정|패치|변경안|patch|edit|fix/.test(text) && /테스트|시험|검증|test/.test(text));
}
function requirements(adapterId, profile, brief, spec) {
  const rows = profile.ids.map(id => {
    const [name, acceptance, files, apis, models] = criteria[id];
    return {id, name, required: true, status: pending, evidenceIds: [id], acceptance: [acceptance], files, apis, models};
  });
  const add = (id, name, status, acceptance) => rows.push({id, name, status, required: true, evidenceIds: [], files: [], apis: [], models: [], acceptance: [acceptance]});
  if (!coversRequest(adapterId,brief)) add('requested-scope', '사용자 원문의 전체 기능', manual, '기본 검사에 포함되지 않은 원문 조건을 검토하고 별도의 인수 검사로 확인한다.');
  const extraTerms = [
    ['accounts', /oauth|회원|로그인|가입|결제|payment|login|sign.?in|sign.?up|인증 서버/i, '계정·인증 또는 결제 연동'],
    ['external-source', /원격|외부\s*api|github\s*api|크롤|배포해|push|pull request|클라우드/i, '외부 서비스와 계정 권한'],
    ['live-model', /openai|gpt|llm|생성형|\brag\b|언어\s*모델/i, '실제 모델 응답']
  ];
  if (adapterId === 'issue-agent' && wantsIssueSource(brief)) {
    add('github-issue-url', 'GitHub Issue URL에서 본문과 코드 읽기', integration,
      '실제 Issue URL을 열어 제목·본문과 선택한 파일을 GitHub의 같은 커밋과 대조한다.');
  }
  if (adapterId === 'issue-agent' && (!wantsIssueSource(brief) || /수정|패치|변경안|patch|edit|fix/i.test(brief)) &&
      !(/literal|명시한|지정한|명시적으로/i.test(brief) && /교체|치환|replace/i.test(brief))) {
    const usesModel=/\bai\b|모델|자유\s*형식|openai/i.test(brief);
    add('issue-freeform', '자유 형식 Issue의 수정안', usesModel ? integration : manual,
      '공개 예제 외의 자유 형식 Issue와 코드에서 수정안을 생성하고 그 수정본을 시험한다.');
  }
  const names = Array.isArray(spec?.features) ? spec.features.filter(x => typeof x === 'string' && x.trim()).slice(0, 24) : [];
  const text = [brief, ...names].join('\n');
  for (const [id, regex, name] of extraTerms) if (regex.test(text)) add(id, name, integration, '소유자가 승인한 테스트 계정에서 실제 호출과 결과를 대조한다.');
  for (const [i, name] of names.entries()) {
    if (rows.some(row => normalized(row.name) === normalized(name))) continue;
    const detail = spec.featureDetails?.find?.(item => item?.name === name);
    const row = {id:'spec-feature-' + (i + 1), name:name.slice(0,180), required:true,
      status:detail?.integration==='external' ? integration : manual, evidenceIds:[],
      acceptance:detail?.acceptance?.length ? detail.acceptance : ['확정한 기능과 연결된 독립 인수 검사를 실행한다.'],
      files:detail?.files || [], apis:detail?.apis || [], models:detail?.models || []};
    if(detail?.tests) row.proposedTests=detail.tests;
    if(detail?.sourceQuote) row.sourceQuote=detail.sourceQuote;
    rows.push(row);
  }
  return rows;
}

const roles = {
  planner: {input: 'brief, spec.featureDetails', output: 'requirements, assumptions', tools: ['read-spec'], finish: '원문과 필수 조건을 보존한다.'},
  architect: {input: 'requirements, adapter', output: 'architecture, tasks', tools: ['read-template'], finish: '파일·API·데이터·검사를 연결한다.'},
  developer: {input: 'tasks, versioned source, failure log', output: 'file edits, diff', tools: ['read-source', 'propose-edit'], finish: '수정할 파일과 이유를 제출한다.'},
  reviewer: {input: 'ZIP, acceptance criteria', output: 'exit codes, independent results', tools: ['isolated-run'], finish: '고정된 기대값을 실행 결과와 대조한다.'},
  supervisor: {input: 'requirements, evidence, source version', output: 'release decision', tools: ['evaluate-evidence'], finish: '해당 버전의 필수 기능에 근거가 있는지 판정한다.'}
};
function readme(profile, adapterId) {
  const guide = adapterId === 'pdf-rag' ? [
    '브라우저에서 http://127.0.0.1:8000 을 열어 PDF를 올린 뒤 질문을 입력하세요. 결과의 쪽수는 원본 PDF의 첫 쪽을 1로 셉니다.',
    '기본 모드는 로컬 발췌 검색입니다. 모델 답변을 쓰려면 서버 환경변수 ENABLE_MODEL=1, OPENAI_API_KEY, OPENAI_MODEL을 설정하고 MODEL_ACCESS_TOKEN에 32자 이상의 임의 토큰을 넣으세요. 질문 API에 allowModel=true와 X-Model-Token 헤더를 보내면 질문과 찾은 구절을 본인의 OpenAI API 계정으로 보냅니다. 사용료가 발생할 수 있습니다.',
    '문서는 2 MiB·100쪽, 추출한 글은 16만 자까지 받습니다. 문서 열람 토큰은 응답을 받은 브라우저 메모리에만 두며 새로고침하면 다시 업로드해야 합니다.'
  ] : adapterId === 'issue-agent' ? [
    '브라우저에서 http://127.0.0.1:8000 을 열어 GitHub Issue URL을 넣으세요. 제목과 본문, 기본 브랜치의 커밋, 코드가 표시됩니다. 파일 경로를 지정하면 원하는 파일을 고를 수 있습니다. 공개 저장소는 로그인 없이 읽습니다. 비공개 저장소라면 해당 저장소의 Issues와 Contents 읽기 권한이 있는 GitHub 토큰을 입력하세요.',
    '자유 형식 이슈의 수정안을 받으려면 가져온 내용을 확인한 뒤 본인의 OpenAI API 키와 모델 ID를 입력하고 분석을 요청하세요. 이슈와 선택한 파일 내용이 본인의 OpenAI 계정으로 전송되며 사용료가 발생할 수 있습니다. 키는 개인 PC에서 이번 요청에만 씁니다.',
    'CLI에서는 `python -m backend.cli https://github.com/OWNER/REPO/issues/123`으로 내용을 먼저 볼 수 있습니다. 파일은 `--file src/example.py`로 지정하세요. 비공개 저장소는 셸에 GITHUB_TOKEN을 설정합니다.',
    '예제 Issue의 수정안을 보려면 `python -m backend.cli examples/issue.json`을 실행하세요. 로컬 규칙은 본문의 Replace `원문` with `수정문` 지시를 찾습니다.',
    'Docker에 python:3.12-slim-bookworm 이미지가 있을 때 `python -m backend.cli examples/issue.json --test`를 실행하면 원본과 수정본의 종료 코드와 로그를 각각 출력합니다. 예제의 기대값은 원본에서 실패하고 수정본에서 통과합니다. 파일을 원격 저장소에 보내는 명령은 없습니다.',
    'CLI에서 자유 형식 이슈를 분석할 때는 --allow-model과 --model 모델ID를 추가하세요. 터미널에서 키를 입력하거나 OPENAI_API_KEY를 설정할 수 있습니다. 모델 ID는 OPENAI_MODEL로도 지정할 수 있습니다.',
    '포함된 MCP 클라이언트를 시험하려면 `python -m backend.mcp_client examples/issue.json`을 실행하세요. 클라이언트가 같은 폴더에 있는 Issue 서버를 시작해 stdio로 연결하고 analyze_issue의 수정안을 출력합니다. 입력과 응답은 각각 2 MiB, 통신 시간은 10초까지입니다.',
    '다른 MCP 클라이언트에서 연결하려면 프로젝트 디렉터리를 cwd로 지정하고 python -m backend.mcp를 stdio 서버로 실행하세요. analyze_issue에 HTTP와 같은 JSON 입력을 전달합니다.'
  ] : ['GET /health로 기본 서버를 확인하세요. 기능 구현과 검수 범위는 docs/architecture.json에 있습니다.'];
  return ['# ' + profile.name, '## 설치와 실행', 'Python 3.12에서 압축을 풀고 프로젝트 최상위 폴더에서 실행하세요.',
    '```sh\npython -m backend.install\npython -m compileall -q backend\npython -m unittest discover -s tests\npython -m backend.server\n```',
    '환경변수를 바꿀 때는 .env.example을 참고해 셸에서 설정하세요. 기본 주소는 http://127.0.0.1:8000 입니다. Dockerfile로 컨테이너를 만들 때는 호스트 포트를 127.0.0.1에만 게시하세요.',
    ...guide, '## API와 데이터', ['GET /health', ...profile.api].map(s => '- ' + s).join('\n'),
    '## 실행 범위', profile.limits.map(s => '- ' + s).join('\n'),
    '파일 구조, 의존성, 작업 목록과 인수 기준은 docs/architecture.json에 있습니다. 검수 결과는 해당 소스 버전의 실행 기록에서 확인하세요.', ''].join('\n\n');
}

export async function createDevelopmentScaffold({projectType, brief, spec = {}, technical = null}) {
  if (!['fullstack', 'agent'].includes(projectType)) throw new Error('프로젝트 소스 생성 유형을 확인하세요.');
  if (typeof brief !== 'string' || !brief.trim() || brief.length > 16000) throw new Error('프로젝트 요구사항을 1~16,000자로 입력하세요.');
  const adapterId = selectAdapter(projectType, brief);
  const profile = profiles[adapterId] || basic(projectType);
  const files = await loadTemplate('common');
  if (profiles[adapterId]) Object.assign(files, await loadTemplate(adapterId));
  else delete files['backend/model.py'];
  const requirementsList = requirements(adapterId, profile, brief.trim(), spec);
  files['.env.example'] = profile.env.map(name => name + '=' + ({BIND_HOST: '127.0.0.1', PORT: '8000', DATA_DIR: '.data', ENABLE_MODEL: '0'}[name] ?? '')).join('\n') + '\n';
  files['.gitignore'] = '.env\n.env.*\n!.env.example\n.data/\n__pycache__/\n*.pyc\nvendor/site/\n';
  files['.dockerignore'] = '.git\n.env\n.env.*\n.data/\n**/__pycache__\nvendor/site/\n';
  if (!files['requirements.lock']) files['requirements.lock'] = '# Python 3.12 standard library only. No external packages.\n';
  files['Dockerfile'] = 'FROM python:3.12-slim-bookworm\nWORKDIR /app\nCOPY . .\nRUN python -m backend.install && mkdir -p /app/.data && chown 65534:65534 /app/.data\nUSER 65534:65534\nENV BIND_HOST=0.0.0.0\nEXPOSE 8000\nCMD ["python", "-m", "backend.server"]\n';
  files['README.md'] = readme(profile, adapterId);
  const architecture = {
    version: 1, projectType, adapterId, name: profile.name, language: 'Python 3.12',
    stack: {frontend: files['frontend/index.html'] ? 'HTML, CSS, JavaScript' : null, backend: 'Python http.server', database: adapterId === 'pdf-rag' ? 'SQLite' : null},
    functionalRequirements: requirementsList, nonFunctionalRequirements: ['네트워크를 끈 검증 컨테이너에서 실행', '프로젝트 전용 환경변수 사용', '소스 버전별 실행 근거 보존'],
    api: ['GET /health → {ok:true}', ...profile.api], models: profile.models,
    authorization: profile.auth, dataFlow: profile.flow,
    files: [...Object.keys(files), 'docs/architecture.json'].sort(), dependencies: adapterId === 'pdf-rag' ? ['pypdf==7.2.0 (vendored wheel, requirements.lock)'] : [],
    environment: profile.env, deployment: 'Python 3.12 단일 프로세스 또는 Dockerfile. 운영 배포 전 별도 TLS·접근 정책·저장소 검증이 필요하다.',
    acceptanceCriteria: requirementsList.map(({id, acceptance, evidenceIds}) => ({id, acceptance, evidenceIds})),
    implementationTasks: requirementsList.map(({id, name, files: paths}) => ({requirementId: id, name, files: paths})),
    assumptions: profile.limits, openQuestions: requirementsList.filter(item => item.status !== pending).map(item => item.name),
    roles
  };
  if(technical) architecture.proposedArchitecture=technical;
  files['docs/architecture.json'] = JSON.stringify(architecture, null, 2) + '\n';
  return {projectType, adapterId, architecture, files, requirements: requirementsList};
}
