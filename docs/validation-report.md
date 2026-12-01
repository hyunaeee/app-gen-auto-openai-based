# 개발 엔진 검증 기록

2026-12-01에 Windows의 개인 실행기 코드, Microsoft Edge, 로컬 Docker의 Linux 컨테이너로 시험했다. 두 예제 ZIP에는 합성 입력만 사용했다. 기존 서비스와 초기 저장소의 비교, 변경 전 검사에서 한 차례 발생한 동네책방 시간 초과는 [구현 감사](implementation-audit.md)에 기록했다.

## 대표 프로젝트

| 사례 | 실제 입력과 관찰 결과 | 판정 |
| --- | --- | --- |
| A. 동네책방 | 기존 와이어프레임과 완성 앱에서 서점을 선택하고 책을 담았다. 새로고침한 책장, 디자인 후보, 사진·표지, 브라우저 검수와 내려받은 HTML의 오프라인 실행을 확인했다. | 기존 App Studio 회귀 통과. 공개 예제와 테스트용 제작 기록을 사용했다. |
| B. PDF 질의응답 | Edge에서 실제 두 쪽 PDF를 파일 입력에 넣어 올렸다. 둘째 쪽에만 넣은 문구를 질문하자 답에 그 문구와 2쪽이 표시됐다. 문서에 없는 질문은 근거가 없다고 답했다. HTTP 독립 검수기는 잘못된 파일, 토큰 누락과 다른 문서의 토큰도 시험했다. | 필수 기능 4개 검증. 최종 ZIP을 다시 설치해 같은 검사를 통과했다. |
| C. GitHub Issue 분석 Agent | 예제 Issue와 소스 스냅샷에서 대상 파일과 unified diff를 얻었다. CLI가 같은 단위 테스트를 별도 컨테이너에서 실행했다. 원본은 종료 코드 1, 수정본은 0이었다. stdio로 MCP 초기화·도구 조회·호출도 시험했다. | 로컬 기능 4개 검증. 자유 형식 Issue에 대한 실제 모델 응답은 `INTEGRATION_REQUIRED`로 남아 출시 완료를 차단했다. |

### B와 C의 소스와 검수 영수증

Issue Agent의 GitHub 읽기도 별도로 시험했다. 생성된 Agent가 토큰 없이 공개 이슈에서 제목과 본문을 읽고 기본 브랜치의 커밋 `621e4974ca25ce531773def586ba3ed8e736b3fc`에서 파일 두 개를 가져왔다. `tests/test_simple.py`와 `src/sample/simple.py` 모두 GitHub Contents API에서 같은 커밋으로 다시 받은 원본과 바이트 단위로 일치했다. 자동 선택에서도 이슈 본문에 언급된 테스트 파일이 첫 번째로 나왔다. [공개 이슈](https://github.com/pypa/sampleproject/issues/180) · [검사한 커밋](https://github.com/pypa/sampleproject/tree/621e4974ca25ce531773def586ba3ed8e736b3fc)

Edge에서는 생성된 로컬 서버에 접속해 Issue 가져오기, 파일 펼치기, 개인 키로 수정안 요청, diff 표시까지 확인했다. 이 시험은 GitHub와 OpenAI의 응답을 모의 데이터로 대체했다. 키는 각 서비스에 해당하는 요청의 헤더에만 있었고, 사용 직후 입력란과 새로고침 후의 브라우저 저장소에는 남지 않았다. [브라우저 시험 화면](images/issue-agent-github.png)

두 프로젝트 모두 기획·승인·파일 생성·소스 검수·인터페이스 확인·ZIP 검수를 같은 API로 진행했다. PDF ZIP에는 HTML·JavaScript·CSS, Python 백엔드, SQLite 처리 코드, 해시를 고정한 pypdf 배포본이 들어 있다. Agent ZIP에는 HTTP 서버, MCP stdio 서버와 클라이언트, CLI, 예제 Issue와 수정 전후를 비교할 테스트가 들어 있다. 네트워크를 끈 컨테이너에서 `python -m backend.mcp_client examples/issue.json`을 실행해 클라이언트가 로컬 서버의 도구를 호출하고 `greeting.py`의 실제 패치를 받는 것도 확인했다. 두 ZIP 모두 README, 잠금 파일, 환경변수 예제, Dockerfile, 기술 명세와 소스 검사 결과를 포함한다.

| 산출물 | 최종 ZIP SHA-256 | 단계별 기록 |
| --- | --- | --- |
| [PDF 질의응답 웹앱](examples/pdf-rag.zip) | `b358a0f544c38543f932ec396adac47b4507547ed71263cb3ea83a2485ced0d8` | [소스 검사·ZIP 재검사·필수 기능 판정](examples/pdf-rag-receipt.json) |
| [Issue Agent 작업 중인 소스](examples/issue-agent-draft.zip) | `88d5d7224736bccfae62f85a829c98c8e91d20eef1d16a714fe41f109eb960c2` | [통과한 검사와 남은 모델 연동](examples/issue-agent-receipt.json) |

검수에 사용한 Python 3.12 이미지 ID는 `sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64`다. 두 영수증에 소스 버전, 이미지 ID, 명령별 종료 코드·소요 시간·로그, 독립 인수 항목, 최종 ZIP의 해시를 남겼다. ZIP 내부에는 앞서 끝난 소스 검사를 담고 최종 ZIP 검사 영수증은 바깥에 둔다. 다시 생성하면 실행 시각과 소요 시간이 바뀌므로 위 해시는 이번에 첨부한 파일을 확인할 때 사용한다.

## 실행한 검사

| 명령 또는 절차 | 결과와 범위 |
| --- | --- |
| `npm test` | Node 테스트 **163/163 통과**, 생략 0건. Issue URL을 요청한 경우의 유형 선택, 인증된 실행기 경로, 복구·암호화·기존 프로젝트, 단계 전이, 다른 ZIP의 증거 거부, 디자인 변경 후 재검수를 포함한다. 기획·코딩 모델 호출은 대역을 썼다. |
| `node --test tests/development-issue-e2e.mjs` | Edge와 생성물의 HTTP 서버에서 개인 키 입력과 수정안 표시를 시험했다. `ISSUE_AGENT_LIVE_GITHUB=1`을 설정해 공개 이슈와 소스 두 개의 원본 대조도 실행했다. 두 검사 모두 통과했다. |
| `npm run test:browser` | Edge 브라우저 시나리오 **29/29 통과**. 기존 동네책방·후보 비교·이미지 표시·수정 요청·저장·다운로드와 새 스튜디오의 Docker 미연결 상태를 확인했다. |
| `node tests/development-studio.cjs --docker --capture` | 실제 Docker와 공개 예제로 유형 추천, 질문 모드에서 유형 변경, 소스 탐색, 새로고침 및 브라우저 ZIP 다운로드를 확인했다. 수신한 파일과 실행기의 SHA-256이 일치했다. 로그인은 임시 세션을 썼다. [실행 화면](images/development-studio.png) |
| `node --test tests/development-pdf-e2e.mjs` | **1/1 통과**. 생성 앱의 실제 프런트엔드와 격리한 백엔드를 연결해 문서 업로드 201, 근거가 있는 질문 200, 근거가 없는 질문 200을 확인했다. |
| `node --test tests/development-sandbox.integration.mjs` | **6/6 통과**. 두 유형의 ZIP을 린트·타입 검사·설치·빌드·단위 테스트 후 새 컨테이너에 다시 설치해 실제 서버와 독립 검수기를 실행했다. 자체 테스트만 통과한 불완전한 서버, 린트·타입 오류가 있는 파일은 검수에서 실패했다. 실행 중 취소한 컨테이너가 정리된 것도 확인했다. |
| `node --test tests/development-repair.integration.mjs` | **1/1 통과**. PDF 구절을 나눌 때 간격을 0으로 둔 소스에서 실제 단위 테스트가 실패했다. 테스트용 코딩 응답으로 `backend/service.py` 한 파일을 고친 뒤 같은 테스트와 독립 기능 검사가 통과했다. v1의 인계를 거절하고 깨끗한 환경에서 다시 검수한 v2를 인계했다. |
| `node scripts/verify-development-examples.mjs` | 공개 예제 두 건을 생성했다. 위에 링크한 ZIP 파일을 직접 해싱해 최종 Docker 검수의 해시와 대조했다. Agent는 고정 예제에 성공해도 모델 연동이 남아 작업 중인 소스로 다운로드된다. |
| Windows·macOS 실행기 압축 해제 | 두 ZIP의 CRC와 중복 경로를 검사했다. 각각 108개 파일을 별도 임시 폴더에 풀어 GitHub Issue URL을 읽는 프로젝트를 생성하고 프런트엔드와 Python 모듈을 확인했다. macOS 실기기의 부팅·로그인은 시험하지 않았다. |

## 변경한 파일과 재사용한 코드

| 영역 | 변경한 파일 | 재사용한 코드 |
| --- | --- | --- |
| 실행기와 감독 | `bridge/run.mjs`, `bridge/supervisor.mjs`, `bridge/development.mjs` | 개인 실행기의 소유자·출처 확인, 실행 슬롯과 작업 조회, 기존 App Studio 단계 담당자 |
| 기획과 구현 | `bridge/development-adapters.mjs`, `development-planner.mjs`, `development-coder.mjs`, `bridge/templates/development/` | `bridge/codex.mjs`의 read-only 모델 턴·모델 사용 기록, 기존 기능 명세의 기능별 인수 조건 형태 |
| 파일과 실행 | `bridge/development-workspace.mjs`, `development-runner.mjs`, `development-checks/`, `bridge/deploy-store.mjs`, `bridge/vault.mjs` | 설치별 암호화·파일 교체 및 동시 쓰기 직렬화, 프로젝트 금고의 삭제 기록 |
| 작업실·백업 | `dist/studio.js`, `project-types.js`, `development-studio.js`, `connection.js`, `project-files.js`, `artifact-security.js`, `views/studio.html` | 5단계 탐색, 제작팀 캐릭터, 워크플로 이력, 암호화 저장, 예전 App Studio의 생성·검수·다운로드 |
| 전달과 검증 | `launcher/build.py`, `dist/assets/naoner-*.zip`, `bridge/integration.test.mjs`, `tests/development-*`, `scripts/verify-development-examples.mjs` | 기존 실행기 포장 방식, Node 테스트와 Edge 시나리오 실행기 |

## 실환경 검증을 남긴 항목

개인 키로 유료 OpenAI 모델을 호출해 자유 형식 Issue의 수정안 품질을 확인하는 일과 실제 비공개 GitHub 저장소의 권한 시험은 남아 있다. 개인 ChatGPT 구독을 이용한 새 기획·파일 수정·이미지 생성과 생성물의 배포 계정 연결도 별도 시험 대상이다.

PDF 로컬 모드는 키워드와 겹치는 구절을 골라 쪽수와 함께 발췌한다. 스캔 PDF의 OCR, 의미 기반 검색, 모델 답변 품질, 다중 사용자 운영 환경은 검증 범위 밖이다. Issue의 로컬 분석은 특정 문구 교체를 지원한다. GitHub 연동은 읽기 전용이며 변경 제안은 사용자의 PC에서 확인한다.

일반 요청은 다른 스택을 자동 설치하지 않고 Python 어댑터에서 기획·수정한다. 기본 검사로 판단할 수 없는 요구는 별도 인수 검사를 추가해야 완료할 수 있다. mypy는 타입 정보가 없는 외부 패키지의 내부 타입까지 확인하지 않는다. 회귀 검사를 통과한 뒤에도 실제 외부 서비스와 운영 환경 검증이 필요한 항목은 프로젝트 기록에 남는다. [후속 개발 계획](development-roadmap.md)
