# 개발 엔진 구현 감사

2026-12-01 변경 전 두 저장소의 로컬 체크아웃을 조사했다. Git 원격 주소를 확인하고 아래 커밋의 코드와 테스트를 대조했다. 이 문서의 상태 표는 변경 전 기준이다. 새 엔진의 실행 결과는 [검증 기록](./validation-report.md)에서 확인할 수 있다.

| 기준 | 조사한 버전 |
| --- | --- |
| 초기 app-automation-gpt | [1989cd2](https://github.com/hyunaeee/app-automation-gpt/tree/1989cd278c963574f3eb9e8715a03e5828b5d6fa) |
| 현재 app-gen-auto-openai-based | [f6f9d82](https://github.com/hyunaeee/app-gen-auto-openai-based/tree/f6f9d829214ad6d428124ea4c3c91d9cab5506fc) |

## 8단계 실행기와 5단계 스튜디오

초기 저장소에서 `POST /api/projects`는 프로젝트를 생성하고 `server/app.mjs`의 `execute`가 단계를 진행한다. 현재 스튜디오에서는 브라우저의 `dist/studio.js`가 기획·와이어프레임·기능과 보안 검수·디자인·출시 준비를 진행한다. 역할별 모델 작업은 개인 실행기로 보내고 HTML 검사는 브라우저에서 수행한다. 두 제품의 실제 차이는 단계 개수보다 검수 대상에 있다.

| 초기 단계 | 초기 코드가 한 일 | 현재 코드가 하는 일 |
| --- | --- | --- |
| Requirements | `execute`가 모델 또는 로컬 템플릿의 기획 결과를 저장한다. 질문 모드는 검토 후 재개한다. | 기획에서 요청·질문·답변·자동 결정을 저장한다. `bridge/jobs.mjs`가 역할별 입력과 반환 형식을 확인한다. |
| Features | 기획의 기능 목록을 기록하고 검토를 받는다. | `bridge/feature-spec.mjs`가 기능별 대상·행동·전후 상태·인수 기준·데이터 출처를 검사한다. 사용자 동선과 와이어프레임에 연결한다. |
| Architecture | 등록된 템플릿의 파일 트리를 확정한다. Node 서버와 모델이 바꿀 수 있는 브라우저 자산의 경계가 정해져 있다. | 화면, 데이터 출처와 흐름을 설계한다. 변경 전 명세에서 생성 앱의 DB 스키마·서버 API·의존성 잠금 파일까지 설계하는 경로는 찾지 못했다. |
| Scaffolding | `server/templates.mjs`가 파일 목록을 반환하면 `writeFiles`가 프로젝트 디렉터리에 기록한다. 웹·HTTP API·MCP 유형에 따라 파일이 다르다. | 생성기 결과는 `html`이다. 브라우저의 `packageFiles`가 인계할 때 웹 호스팅 설정 또는 모바일 래퍼 파일을 추가한다. |
| Coding | 서버는 신뢰한 템플릿에서 가져온다. 모델 응답은 검증한 브라우저 파일에 반영한다. | Codex는 초안과 최종 HTML을 반환한다. 디자인 시안, 팔레트·글꼴·이미지 선택을 최종 앱에 반영한다. |
| Validation | `server/processes.mjs`가 문법을 검사하고 서버를 띄워 로그인, 계정 간 격리와 CRUD를 실제 HTTP 요청으로 시험한다. API 토큰 해지와 MCP 도구 호출 시험도 있다. | `OfficeEngine.verifyArtifact`가 격리한 브라우저 화면에서 대표 과업을 실행한다. 소스 검사·화면 캡처·독립 검수·공식 문서 조사 결과를 함께 저장한다. |
| Debugging | 실패한 검사와 현재 파일을 모델에 보내 허용한 파일을 교체하거나 템플릿을 복원한다. 같은 실행 검사를 제한 횟수만큼 재시도한다. | `verifyAndRepair`가 실패한 검사를 전달해 HTML을 고치고 재검사한다. 디자인 수정에도 검수 경로가 있다. 서버 파일별 수정 이력과 서버 회귀 결과는 다루지 않았다. |
| Delivery | 검증한 생성 서버를 기동해 미리보기를 열고 소스 ZIP을 내려받게 한다. | `OfficeEngine.exportProject`가 기획·검수 기록·라이선스와 앱 소스를 ZIP에 담는다. 웹은 `public/index.html`, 모바일은 `www/index.html`과 Capacitor 설정을 받는다. |

초기 생성기의 백엔드도 범위가 정해져 있었다. 예를 들어 인증·CRUD 시험의 저장소는 파일이며 MCP 도구 목록은 템플릿이 정한다. 임의의 언어·DB·모델을 생성하거나 설치·시험한 근거로 사용할 수 없다. 기획 결과를 파일 목록에 연결하고, 신뢰한 검수기가 직접 HTTP·stdio 출력을 대조하는 방법은 새 엔진에서도 쓸 수 있다. [초기 실행기](https://github.com/hyunaeee/app-automation-gpt/blob/1989cd278c963574f3eb9e8715a03e5828b5d6fa/server/app.mjs) · [초기 런타임 검수](https://github.com/hyunaeee/app-automation-gpt/blob/1989cd278c963574f3eb9e8715a03e5828b5d6fa/server/processes.mjs)

## 변경 전 기능별 상태

| 상태 | 기능과 판정 근거 |
| --- | --- |
| 실제 구현 및 검증 완료 | 동네책방의 서점 선택·서로 다른 책 담기·책장 복구·이미지 표시·오프라인 HTML 다운로드는 로컬 Edge에서 시험했다. 설치 키·출처·만료 시각 검증, 암호문 버전 충돌, 프로젝트 파일 복원은 임시 계정·저장소로 확인했다. |
| 구현되어 있으나 실환경 검증 필요 | 개인 Codex 구독의 실제 기획·생성, 이미지 제공자 연결, Vercel 계정 배포 및 Play 제출 경로가 있다. 여기서 실행한 자동 검사에는 대역 모델·서비스·서명 예제가 쓰였다. 실제 결제·업로드·심사는 시험하지 않았다. |
| 부분 구현 | 기존 명세는 기능·화면·인수 기준을 연결한다. 기능별 서버 파일과 테스트 결과의 연결은 빠져 있다. 브라우저는 완료한 단계와 수정 내역을 복구하지만 실행기 메모리의 진행 중 요청은 프로세스 재시작 후 다시 확인해야 한다. |
| 예시 또는 프로토타입 | 로컬 템플릿과 공개 동네책방은 직접 조작할 수 있다. 가상의 신간 목록을 쓰는 예제이며 서점의 실시간 재고 정보를 증명하지 않는다. |
| 연동 대기 | 생성 앱에 요청한 외부 데이터, 서버 인증, 결제 등은 실제 연결을 확인할 때까지 대기 대상으로 기록한다. 기존 HTML용 Supervisor는 이 상태를 표시한 프로토타입 인계를 허용한다. 나오너 자체의 로그인·회원 권한과 생성 앱의 인증은 별도다. |
| 미구현 | 변경 전 나오너의 모델 생성 경로에는 사용자 프로젝트별 백엔드 소스 트리, 설치·빌드·기동·DB 시험 경로, 깨끗한 환경에서의 서버 ZIP 재검증, RAG·Issue Agent 산출물 생성이 없었다. 초기 저장소의 기능은 현재 서비스에서 호출되지 않는다. |

## 재사용할 경계

- **개인 실행기와 로그인.** `bridge/run.mjs`가 허용 출처·루프백·설치 자격·소유자 계정을 확인한다. `bridge/codex.mjs`는 임시 디렉터리에서 read-only, 네트워크 차단, 승인 불가 정책으로 모델 턴을 연다. 서버를 띄워야 하는 새 유형에는 이 권한을 넓히지 않고 별도 실행 경계를 둔다.
- **역할과 검수.** `bridge/jobs.mjs`, `bridge/stage-skills.mjs`는 같은 런타임에 서로 다른 입력·스키마·스킬을 전달한다. `bridge/supervisor.mjs`는 현재 소스, 차단 검사, 출시 근거를 대조한다. `dist/work-supervisor.js`는 인계 기록을 표시한다. 제작팀 역할과 5단계 화면을 재사용하되 서버 기능의 완료에는 해당 버전의 실행 증거가 필요하다. [제작팀](./team.md)
- **저장과 복구.** `dist/workflow-history.js`는 진행 중 작업 ID와 단계 산출물을 보관한다. `dist/project-files.js`는 허용 필드만 암호화해 내보낸다. `bridge/vault.mjs`, `server/workspaces.js`, `api/site.js`는 설치 키, 계정별 데이터와 서버 세션 경계를 담당한다. 신규 필드는 백업·복원 양쪽에 포함하고 옛 파일도 읽어야 한다.
- **패키징과 실행기 배포.** 브라우저 ZIP 작성기는 UTF-8 파일명과 CRC를 이미 지원한다. 공개 Windows·macOS 실행기는 `launcher/build.py`의 파일 목록으로 별도 제작한다. 소스 체크아웃에서만 동작하는 기능은 다운로드한 실행기에서 다시 확인해야 한다.

## 기준선 실행 기록

Windows, Node.js 24.18.0, npm 11.16.0에서 실행했다.

| 저장소와 명령 | 관찰한 결과 |
| --- | --- |
| 초기 · `node --test --test-name-pattern="web-app idea produces validated\|generated app authenticates users" tests/workflow.test.mjs` | 선택한 두 건 통과. API 키 없는 로컬 모드에서 8단계·서버 기동·ZIP 응답·가입·사용자별 데이터 격리를 확인했다. |
| 초기 · `node --test tests/agent-delivery-runtime.test.mjs tests/agent-delivery-validation.test.mjs` | 9건 통과. 생성한 서버에 HTTP 요청을 보냈고 공식 SDK 클라이언트로 stdio MCP 초기화와 도구 호출을 확인했다. OpenAI 응답 검사는 대역을 사용했다. |
| 현재 · `npm test` | 제한된 실행에서는 142건 중 139건 통과, Edge 캡처 1건 실패, Python이 필요한 Play 템플릿 검사 2건 생략. Edge와 Python을 쓸 수 있는 환경에서 다시 실행해 142건 전부 통과했다. |
| 현재 · `npm run test:browser -- bookshop` | 공개 샘플 회귀 1건 통과. 내려받은 HTML을 로컬에서 다시 열어 책장 저장과 복구를 확인했다. |
| 현재 · `npm run test:browser` | 28개 시나리오 중 27개 통과. `process-replay.cjs`가 동네책방 3단계의 책 제목을 기다리다가 시간 초과했다. 같은 파일을 단독 실행한 결과 390px·1280px에서 5단계, 기능 재검수, 최종 파일 다운로드 검사가 모두 통과했다. 첫 실행의 실패 원인은 확인하지 못했다. |

위 실행은 서비스 계정에 로그인해 새 모델 산출물을 만드는 절차와 구별한다. `bridge/live.test.mjs`는 실제 구독을 쓰는 선택 시험으로 이 감사에서 실행하지 않았다. 결과 ZIP을 배포하거나 외부 계정을 변경한 작업도 없다.
