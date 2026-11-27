# 나오너 유사 제품 조사

조사일 2026-11-20 · 사용 대상은 개인 제작자 한 명이다. 비교할 사용자 과업은 작은 요청을 웹이나 앱으로 구체화하고, 결정 과정을 볼 수 있으며, 자기 계정으로 출시하는 것이다.

## 조사 범위와 방법

AI 소프트웨어 회사, 자연어 앱 빌더, 화면 설계 도구, 모바일 출시 도구를 검색했다. 공식 제품 문서·변경 이력·제작자 저장소에서 이 과업의 한 단계 이상을 확인한 16개 제품 또는 프로젝트를 포함했다. 같은 제품의 옛 이름과 새 이름은 한 항목으로 집계했다. 공개 자료로 발견 가능한 제품군을 대상으로 한 조사이며, 비공개 제품과 지역별 신생 서비스를 포함한 시장 전체의 수량은 확인할 수 없다. 아래는 공개 기능의 비교다. 계정을 결제해 생성 품질, 속도, 보안 탐지율을 실측한 결과는 없다.

| 제품 | 공식 자료에서 확인한 흐름 | 우리 설계에 반영할 점 |
|---|---|---|
| Atoms · 구 MGX | 여러 역할이 조사, 요구 정의, 아키텍처, 구현을 분담한다. Team Mode와 여러 결과를 비교하는 Race Mode가 있다. [역할](https://atoms.dev/ai-agents) · [용어집](https://help.atoms.dev/en/articles/12129604-key-terms-glossary) | 직함을 나열하는 데 그치면 차별화가 어렵다. 담당자가 넘기는 결과물을 보여준다. |
| MetaGPT | 한 줄 요구에서 경쟁 분석, 사용자 스토리, API, 데이터 구조를 만든다. [공식 저장소](https://github.com/FoundationAgents/MetaGPT#software-company-as-multi-agent-system) | 다음 역할이 소비할 기획 산출물의 형식을 고정한다. |
| ChatDev | 가상 회사에서 시작해 시각 워크플로, 실행 로그, 중간 결과 확인과 사람의 피드백으로 확장했다. [공식 저장소](https://github.com/OpenBMB/ChatDev) | 완료 애니메이션 대신 실제 산출물과 실행 상태를 표시한다. |
| Lovable | Plan은 계획 승인, Goal은 자율 실행, 디자인 가이드는 시각 질문을 제공한다. 실제 브라우저 시험과 보안 스캔도 지원한다. [계획](https://docs.lovable.dev/features/plan-mode) · [Goal](https://docs.lovable.dev/features/goal-runs) · [디자인 질문](https://docs.lovable.dev/features/design-guidance) · [보안](https://docs.lovable.dev/features/security) | 두 모드에서 질문 수만 바꾸지 말고 결정의 주체·근거를 기록한다. |
| Replit Agent | 계획 승인을 지정하고 캔버스에서 디자인을 분기한다. 브라우저 시험을 재생할 수 있고 네이티브 앱 출시 흐름이 별도로 있다. [계획](https://docs.replit.com/features/agent/plan-mode) · [캔버스](https://docs.replit.com/design/canvas) · [시험](https://docs.replit.com/features/agent/app-testing) · [모바일](https://docs.replit.com/features/artifact-types/building-mobile-apps) | 자동 모드에서도 사용자가 실제 결과를 확인할 수 있어야 한다. |
| Bolt | Plan에서 Build로 전환한다. 팀 디자인 시스템 적용과 보안 감사, Expo를 이용한 모바일 제출 경로가 있다. [계획](https://support.bolt.new/prompting/plan-mode) · [디자인 시스템](https://support.bolt.new/design-system) · [보안](https://support.bolt.new/building/security) · [Expo](https://support.bolt.new/integrations/expo) | 초기에 목표 플랫폼을 결정하고 제출 계정과 자격증명은 마지막에 연결한다. |
| v0 | 디자인 직접 편집, 디자인 시스템, 코드 보안 검토, 브랜치 프리뷰와 운영 배포를 지원한다. ChatGPT 플랜 연결도 공개했다. [디자인](https://v0.app/docs/design-mode) · [DeepSec](https://v0.app/docs/security-check) · [배포](https://v0.app/docs/deployments) · [변경 이력](https://v0.app/changelog) | 구독 로그인 자체는 차별점이 아니다. 제작과 운영 배포의 권한을 명확하게 표시한다. |
| Firebase Studio | 아이디어로 앱 청사진을 만들고 검토 후 프로토타입을 생성한다. 코드 환경과 Firebase 게시로 연결한다. [공식 가이드](https://firebase.google.com/docs/studio/get-started-ai) | 기획 요약과 화면 흐름을 코드 생성 전에 확인시킨다. |
| Base44 | 앱 보안에서 로그인, 접근 역할, 데이터 권한, 보안 스캔을 각각 다루고 스토어 제출을 별도로 안내한다. [공식 보안 문서](https://docs.base44.com/Setting-up-your-app/Managing-security-settings) | 계정 인증 성공과 데이터 접근 권한을 별도 검사한다. |
| Bubble | AI 에이전트가 시각 편집기의 빌드 작업을 지원하고 앱 게시 절차를 별도로 제공한다. [에이전트](https://manual.bubble.io/help-guides/ai/bubble-ai-agent) · [게시](https://manual.bubble.io/help-guides/publishing-your-app) | 편집한 결과와 실제 게시 상태를 구분한다. |
| Rocket.new | 아이디어로 제작을 시작하고 모바일 빌드의 웹 미리보기를 공유할 수 있다. [아이디어 입력](https://docs.rocket.new/build/create/from-an-idea/) · [웹 미리보기](https://docs.rocket.new/build/launch-mobile/share-as-web-preview/) | 좁은 화면에서도 후보를 같은 데이터로 비교한다. |
| Rork | iPhone·Android·웹 선택, 시뮬레이터, 백엔드 구성과 출시를 별도 단계로 안내한다. [공식 문서](https://docs.rork.com/) | 브라우저 미리보기 이후의 서명·기기 테스트·심사를 따로 표시한다. |
| FlutterFlow | 디자인 시스템에 색·서체·컴포넌트를 설정하고, 각 스토어에서 설정·시험·심사·출시 상태를 독립 추적한다. [디자인 시스템](https://docs.flutterflow.io/concepts/design-system) · [출시 단계](https://docs.flutterflow.io/ffx/how-releasing-works) | 화면 검수에 디자인 토큰을 포함하고 앱 제출 패키지와 실제 승인을 구분한다. |
| Figma Make | 가이드라인으로 토큰·컴포넌트 규칙을 전달하며 실행 가능한 결과를 미리 본다. [가이드라인](https://help.figma.com/hc/en-us/articles/33665861260823-Add-guidelines-to-Figma-Make) · [미리보기](https://help.figma.com/hc/en-us/articles/31304548273047-Preview-a-functional-prototype-or-web-app) | 디자인 요구를 생성기에 전달하고 산출물에서 규칙을 다시 검사한다. |
| Google Stitch | 한 캔버스에서 여러 디자인 방향을 탐색하며 DESIGN.md로 지침을 주고받는다. [공식 소개](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/) | 같은 기능을 유지한 다섯 안의 레이아웃·밀도·색·서체를 비교한다. |
| Uizard Autodesigner | 프롬프트로 여러 화면을 생성하고 정밀 생성과 창의적 탐색을 선택할 수 있다. [공식 가이드](https://support.uizard.io/en/articles/7728147-guide-to-autodesigner) | 재제안할 때 기존 기획과 선택 기록을 보존한다. |

## 이 비교로 정한 제품의 우선순위

1. **한 요청, 두 의사결정 방식.** 질문 모드는 사용자가 와이어프레임과 시안을 승인한다. 자동 모드는 같은 결과물을 만들고 선택 이유를 작업 기록에 남긴다.
2. **비교 단위를 고정한다.** 같은 사용자와 핵심 과업으로 디자인 다섯 안을 비교한다. 다른 다섯 안을 요청해도 와이어프레임과 요구 정의를 다시 입력하지 않는다.
3. **검수의 증거를 남긴다.** 소스 검사, 직접 사용 시험, 외부 문서 조사, 계정 소유자만 할 수 있는 작업을 구별한다. 출처를 확보하지 못한 검색과 실패한 시험은 보완 상태로 표시한다.
4. **계정 소유권을 유지한다.** 스튜디오 운영 배포, 생성한 프로젝트 배포, 앱스토어 제출을 각각 추적한다. 로그인 비밀번호나 스토어 서명 키를 기획 질문에 수집하지 않는다.

이 네 항목의 조합이 개인 제작자에게 가치가 있다는 것은 검증할 제품 가설이다. 첫 사용 시험에서는 같은 요청을 두 모드로 수행해 승인 누락, 첫 실행 성공 여부, 후보 간 배치 차이, 중단 후 복구, 제출 준비 상태의 오해를 관찰한다.

## 와이어프레임에서 앱을 써 보는 방법

Figma와 Penpot은 화면 안의 버튼이나 목록 항목을 목적지 화면에 연결한다. Penpot은 화면을 순서대로 넘기는 탐색도 함께 제공한다. [Figma의 프로토타입 연결](https://help.figma.com/hc/en-us/articles/360040315773-Connect-your-prototype) · [Penpot의 프로토타입 연결](https://help.penpot.app/user-guide/prototyping-testing/prototyping/) · [Penpot의 미리보기](https://help.penpot.app/user-guide/prototyping-testing/testing-view-mode/)

나오너에서는 **사용 흐름**으로 동선 전체를 읽고, **화면별 보기**에서는 그 동선을 직접 따라간다. 동네책방에서 초록문서점을 누르면 그 서점의 신간이 열리고, 책 옆의 **책장에 담기**를 누르면 다음 화면에 방금 고른 책 제목이 나온다. 새 프로젝트에서는 기획 단계에서 각 동작에 사용할 항목·버튼·입력란을 정한다. [동네책방에서 눌러 보기](https://me-owner.vercel.app/samples/design-methods/wireframe.html)
