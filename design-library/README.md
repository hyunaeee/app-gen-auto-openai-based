# MO 앱 디자인 라이브러리

모바일 앱과 반응형 웹에서 재사용할 수 있도록 12개 공개 디자인 시스템의 공식 배포본에서 토큰, 컴포넌트 스타일, 라이선스를 보관했습니다. 등록된 버전의 원본 파일과 작게 추출한 토큰을 로컬에서 인터넷 연결 없이 읽을 수 있습니다.

| 디자인 시스템 | 준비된 원본 |
| --- | --- |
| [Material Design 3](https://material-web.dev/) | 채운 버튼, 입력 필드, 체크박스, 칩, 목록, 대화상자, 포커스 링, 서체·모션 토큰 |
| [Ionic](https://ionicframework.com/docs) | iOS·Material 버튼, 폼과 카드, 하단 탭, 툴바, 고대비 테마 |
| [Framework7](https://framework7.io/) | iOS·Material 화면의 탐색 바, 검색, 버튼, 목록, 시트 |
| [Fluent 2](https://fluent2.microsoft.design/) | Microsoft 버튼 상태와 크기, 라이트·다크 색, 타이포그래피, 테두리 |
| [Carbon](https://carbondesignsystem.com/) | IBM 업무용 버튼, 입력 폼, 탭, 모달, 상태·알림 색, 레이아웃 치수 |
| [Spectrum CSS](https://opensource.adobe.com/spectrum-css/) | Adobe 도구 UI의 중간·대형 밀도, 명암, 간격과 형태 |
| [Radix Themes & Colors](https://www.radix-ui.com/themes) | 색상 스케일, 크기, 모서리, 버튼, 카드, 대화상자, 탭 |
| [Open Props](https://open-props.style/) | 화면 크기·테두리·타이포그래피·비율·모션·그림자 |
| [Bootstrap](https://getbootstrap.com/) | 반응형 그리드, 탐색 바, 입력·선택·체크박스, 모달과 카드 |
| [Mantine](https://mantine.dev/) | 앱 셸, 버튼, 카드, 입력 폼, 탭, 모달, 알림 |
| [Ant Design Mobile](https://mobile.ant.design/) | 내비게이션·탭 바, 모바일 목록·폼, 액션 시트와 팝업 |
| [Primer Primitives](https://primer.style/) | GitHub의 터치 영역·조작 밀도·브레이크포인트·서체·모션 토큰 |

`manifest.json`의 `sources`에는 npm 배포 버전과 tarball 주소, 패키지 전체의 SRI와 SHA-256이 있습니다. `files`는 배포본에서 발췌한 파일의 원래 경로와 SHA-256을 기록합니다. Adobe는 배포본의 정확한 커밋에서 가져온 원본 LICENSE와 COPYRIGHT를 함께 보관했습니다.

각 `kits/<id>/runtime.css`는 MO가 해당 원본의 간격, 모서리, 조작 높이 값을 CSS 변수 세 개로 옮긴 어댑터입니다. `runtimeEvidence`에는 값의 원래 위치와 계산·선택 기준이 있습니다. 생성 앱이 `source/`의 개별 컴포넌트 원본까지 사용할 경우, 해당 시스템이 요구하는 Sass, Less, React 또는 Shadow DOM 환경을 적용해야 합니다.

실제 배포에 사용한 키트의 `licensePath`와 `noticePaths`를 소스·패키지에 포함합니다. 플랫폼 전용 폰트, 기업 로고, 상용 앱 스크린샷은 이 모음에 포함하지 않았습니다. 전체 파일의 로컬 검증은 프로젝트 디렉터리에서 `node design-library/verify.mjs`로 실행합니다.
