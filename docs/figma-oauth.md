# Figma 계정 연결 설정

**화면 보드 → Figma → Figma 시안 만들기**는 개인 실행기의 공식 Codex와 그 ChatGPT 계정에 연결된 Figma 앱을 사용한다. 저장할 팀을 고르면 작업실 기획을 바탕으로 파일을 만들고 주소를 프로젝트에 저장한다. 같은 계정·팀·프로젝트에서는 이미 만든 파일을 이어 쓴다. 화면 기획이 달라지면 새 화면을 추가한다. 연결이 필요하면 ChatGPT의 **설정 → 앱 → Figma**에서 Figma 계정을 연결한다. [Figma 공식 도구](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)

아래 OAuth 설정은 **이미 있는 Figma 파일 연결 → 제작에 사용**으로 외부 프레임의 디자인 정보를 읽을 때 사용한다.

나오너에 로그인한 사용자가 자기 Figma 계정으로 프레임을 가져오려면 운영자가 Figma OAuth 앱을 한 번 등록해야 합니다. 이미 나오너 작업실에 연결한 사용자는 다음 로그인 때도 같은 설치 키로 자신의 Figma 연결을 사용할 수 있습니다.

## 운영자 등록

1. Figma의 **My apps → Create a new app**에서 나오너를 등록하고 소속 팀을 선택합니다. 발급된 Client ID와 한 번만 표시되는 Client Secret을 보관합니다. [Figma 개발자 앱 관리](https://www.figma.com/developers/apps)
2. **OAuth credentials → Redirect URLs**에 운영 주소 `https://me-owner.vercel.app/api/figma/callback`을 등록합니다. 개인 도메인을 쓰는 설치는 해당 도메인의 같은 경로를 등록합니다.
3. **OAuth scopes**에서 `current_user:read`와 `file_content:read`를 선택합니다. 나오너는 전자로 연결한 계정의 표시명을 확인하고 후자로 사용자가 지정한 프레임을 읽습니다. [계정 API](https://developers.figma.com/docs/rest-api/users-endpoints/) · [프레임 API](https://developers.figma.com/docs/rest-api/file-endpoints/)
4. 운영자와 플랜 관리자는 Draft에서 시험할 수 있습니다. 같은 Figma 팀 또는 조직의 사용자에게 제공하려면 Private으로 게시합니다. 외부 팀 사용자까지 허용하려면 Public으로 제출해 Figma의 승인을 받습니다. [Figma OAuth 앱 등록 및 게시](https://developers.figma.com/docs/rest-api/oauth-apps/)
5. 개인 Vercel 프로젝트의 **Settings → Environment Variables**에서 아래 값을 Production에 저장하고 다시 배포합니다. 로컬에서 시험할 때는 로컬용 환경에 별도로 설정하고 해당 Redirect URL도 Figma에 등록합니다. 미리보기 도메인과 운영 도메인은 각각 자기 도메인용 설정과 저장소를 사용합니다.

| 서버 환경변수 | 값 |
| --- | --- |
| `FIGMA_CLIENT_ID` | 등록한 OAuth 앱의 Client ID |
| `FIGMA_CLIENT_SECRET` | 같은 앱의 Client Secret |
| `FIGMA_REDIRECT_URI` | Figma에 등록한 정확한 HTTPS 콜백 주소. 로컬 실행기는 `http://127.0.0.1:4318/api/figma/callback` |
| `FIGMA_TOKEN_ENCRYPTION_KEY` | 암호학적 난수 32바이트를 Base64로 인코딩한 서버 전용 키. 비밀 관리 도구로 생성·백업하고 재배포 시 동일한 값을 사용 |
| `BLOB_READ_WRITE_TOKEN` | 해당 Vercel 프로젝트에 연결된 **Private** Blob 저장소의 토큰 |

암호화 키가 바뀌면 기존 연결의 토큰을 읽을 수 없습니다. 키를 복구하거나 각 사용자가 계정을 다시 연결해야 합니다. 개인 액세스 토큰이나 사용자의 Figma 비밀번호를 수집할 필요는 없습니다.

## 연결과 확인

나오너에서 Figma 연결을 누르면 Figma의 동의 화면이 브라우저에서 열립니다. 사용할 계정을 확인하고 허용하면 나오너에 Figma 표시명이 나타납니다. Figma Design에서 프레임을 선택해 **선택 항목 링크 복사**로 가져온 주소에는 `node-id`가 포함됩니다. 해당 프레임을 읽을 때 Figma의 파일 보기 권한과 API 사용 한도가 적용됩니다. 프레임의 크기, 단색 채우기, 글꼴, 간격, 레이아웃 그리드, 컴포넌트 이름을 읽어 프로젝트에 적용할 수 있습니다.

서버는 액세스 토큰과 갱신 토큰을 개인 Blob에 암호화해 나오너 설치 키별로 저장합니다. 같은 계정의 설치 키를 복구한 환경에서도 기존 연결을 이어갈 수 있습니다. 새로 발급한 다른 설치 키는 별도로 연결합니다. 연결 해제는 나오너 서버에 보관한 인증 정보와 진행 중인 연결 요청을 지웁니다. 이미 프로젝트에 적용한 디자인 참고 정보는 해당 프로젝트에 남습니다. Figma에 부여한 접근 권한 자체도 철회하려면 Figma의 **Settings → Security → Connected apps**에서 나오너의 **Revoke access**를 선택합니다. [Figma 연결 앱 관리](https://help.figma.com/hc/en-us/articles/15021280611607-How-do-I-keep-my-account-secure)
