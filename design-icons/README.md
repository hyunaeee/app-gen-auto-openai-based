# 오프라인 모바일 아이콘

`archives/`에는 원본 파일과 라이선스를 함께 담았습니다. Lucide, Fluent, Ionicons, Bootstrap, Tabler, Phosphor, Heroicons의 정식 npm 배포판에서 아이콘별 SVG 전체를 보관했습니다. 중복된 빌드 디렉터리와 한 파일로 합친 스프라이트는 제외했습니다. Fluent의 크기·스타일·언어 변형처럼 각각 배포되는 파일은 개별 항목입니다.

Google Material Symbols에는 Outlined, Rounded, Sharp 가변 WOFF2 원본과 각 문자표 전체, 그리고 기본 동작 28개의 24px Outlined SVG가 있습니다. 경로와 해시는 `manifest.json`, 원본 버전과 아이콘별 매핑은 `sources.json`에서 확인할 수 있습니다.

앱 생성기는 `runtime.json`에서 한 가족의 아이콘을 골라 사용합니다. 예를 들어 `families.ionicons.icons.search`는 외부 파일에 의존하지 않는 SVG입니다. 기본 SVG는 선과 채우기를 `currentColor`로 변환하고 고정된 도형·수치 속성만 보존했습니다. 사용한 가족의 `notice` 전체를 출력물에 동봉하세요. Google 원본을 수정해 사용할 때에는 수정 사실도 함께 남기세요. 브랜드 상표 사용은 해당 브랜드의 정책을 따릅니다.

**재현**

    python design-icons/build_catalog.py --cache <다운로드-캐시-폴더>

Python 표준 라이브러리를 사용합니다. npm 파일은 배포 당시의 SHA-512로 검증하고, npm 파일에 빠진 Microsoft 라이선스는 고정한 원본 커밋과 SHA-256으로 검증합니다. 앱 실행과 생성은 원본 서버에 접속하지 않습니다.
