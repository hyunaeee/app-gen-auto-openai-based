# 나오너 앱을 Google Play에 연결하기

이 폴더는 앱 하나에 쓸 GitHub 저장소의 루트에 놓습니다. 숨김 폴더 `.github`까지 기본 브랜치에 커밋하고 GitHub Actions를 켜세요. 나오너가 기본 브랜치의 `.naoner/release.json`을 갱신하면 워크플로가 검수한 HTML을 Android 앱에 넣고 업로드 키로 AAB에 서명합니다.

1. Play Console에서 앱과 Play 앱 서명을 설정합니다. 기존 앱을 갱신할 때는 처음 등록한 패키지 이름과 업로드 키를 사용하세요. 새 앱은 업로드 키를 만들고 별도로 보관하세요. [Android 앱 서명](https://developer.android.com/studio/publish/app-signing)
2. 저장소의 **Settings → Secrets and variables → Actions**에 `ANDROID_KEYSTORE_BASE64`(키 저장소 파일의 Base64), `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`를 등록하세요. 서비스 계정에 Android Publisher API와 이 앱의 배포 권한을 부여하고 JSON 키를 `PLAY_SERVICE_ACCOUNT_JSON` 비밀값에 등록하세요. [Google Play API 시작 안내](https://developers.google.com/android-publisher/getting_started)
3. 이미 배포한 앱이라면 저장소 Actions **Variables**에 `PLAY_VERSION_BASE`를 기존 최대 versionCode로 설정하세요. 새 앱은 생략할 수 있습니다. 다음 버전 코드는 이 값에 워크플로 실행 번호의 100배와 재시도 횟수를 더한 값입니다. 워크플로 파일을 새로 만들거나 저장소를 옮기면 기존 최대값을 다시 지정하세요.
4. 나오너의 완성 앱에서 **Google Play**를 선택하고 저장소, 브랜치, 앱 패키지 이름, 배포 트랙을 지정합니다. 해당 저장소의 Contents 읽기·쓰기와 Actions 읽기 권한을 가진 fine-grained GitHub 토큰을 입력하세요. 내부 테스트 트랙은 등록한 테스터에게, 프로덕션 트랙은 Google Play 심사를 거쳐 일반 사용자에게 전달됩니다. [테스트와 출시 트랙](https://developers.google.com/android-publisher/tracks)
5. **첫 버전 배포**를 누르세요. 앱을 처음 등록할 때는 Play Console에서 첫 번들을 직접 업로드해야 합니다. Actions의 빌드가 성공하면 제출 단계가 실패해도 실행 기록 **Artifacts**에서 서명된 AAB를 받을 수 있습니다. 이 파일로 Play Console에서 첫 출시 설정을 마친 뒤 나오너에서 다시 배포하세요. 다음 검수본부터 같은 앱과 트랙으로 제출합니다. [Google Play Edits](https://developers.google.com/android-publisher/edits)

직접 시작한 단계적 출시나 초안이 있으면 해당 트랙에서 마친 뒤 재시도하세요. 실행기가 표시하는 제출 완료 시점과 Google Play의 검토·공개 시점은 다를 수 있습니다. 업로드 키나 서비스 계정 JSON을 저장소에 커밋하지 마세요.
