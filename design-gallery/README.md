# 디자인 갤러리 가져오기

나오너는 [hyunaeee/design-gallery의 고정 커밋](https://github.com/hyunaeee/design-gallery/tree/3fa39be2d162be2b46b2d8b1e108f952f60991e2)에서 앱 12개와 웹 10개의 CSS 선언을 가져옵니다. 간격, 최대 너비, 그리드 열, 제목 자간, 카드 안쪽 여백을 원본 선택자와 연결합니다. 모바일 토큰 8세트에서는 색상과 수치 233개를 사용합니다. 통합 JSON과 각 세트 파일의 내용이 동일한지 가져올 때 검사합니다.

`catalog.mjs`에는 원본 데모, 선택자, 추출할 속성, 연결할 UI 역할과 검색 주제어가 있습니다. `sources.json`은 Git 객체에서 읽은 파일별 SHA-256을 기록합니다. `tokens.json`은 앱이 사용하는 디자인 값입니다. 원본 이미지, 음원과 글꼴은 링크된 데모에서 볼 수 있습니다.

로컬에 해당 커밋이 있는 원본 저장소를 준비하고 나오너 프로젝트의 `smallco` 디렉터리에서 다음 명령을 실행합니다.

```sh
node design-gallery/import.mjs /path/to/design-gallery
```

명령은 원본 체크아웃을 읽어 `dist/gallery-references.js`를 생성합니다. 배포된 런타임은 네트워크 연결 없이 브라우저와 제작 브리지에서 동작합니다. 소스 커밋을 바꿀 때는 루트 라이선스와 개별 파일의 고지를 확인하고 추출 범위를 검토합니다. 생성된 HTML에는 적용한 레퍼런스의 커밋 링크와 원본 고지 전문이 들어가고 프로젝트 ZIP에는 `licenses/design-gallery-LICENSE.txt`가 함께 들어갑니다.
