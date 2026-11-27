# S2 · 1단계: Google 인증 설정 및 검증

대상 저장소: PlayHub. 이메일/비밀번호 가입 대신 Google Identity Services(GIS)를 사용한다.
이 문서는 1단계 설정과 독립적인 로컬 검증을 다룬다. 이어지는 포털 로그인·게스트 연결은 [2단계 문서](GOOGLE_LOGIN.md)를 참고한다. 새로고침 복원·프로필 UI는 후속 단계다.

## 현재 진행 상태

- [x] 설치된 Nakama 3.37.0 / nakama-js 2.8 계열의 Google API 확인
- [x] GIS 팝업 → Google ID token → Nakama authenticateGoogle 흐름 선정
- [x] Nuxt public.googleClientId 및 .env.example 추가
- [x] Docker → Nakama runtime GOOGLE_CLIENT_ID 전달
- [x] Google 로그인/연결 양쪽 서버 훅에 audience 및 authorized party 제한 추가
- [x] 개발 모드 전용 /dev/google 검증 화면 추가
- [x] 자동 테스트 24개, Nuxt 타입 검사, 프로덕션 빌드 통과 (2026-11-27)
- [x] Nakama 이미지 빌드 및 healthy 확인, 미설정 Google 인증 거부/API 확인
- [x] 브라우저 미설정 화면 확인, 프로덕션 /dev/google 404 확인
- [x] Google Cloud OAuth 클라이언트 생성 — 사용자에게 Client ID 전달받음 (2026-11-27)
- [x] 실제 Client ID를 로컬 .env에 입력, Nuxt 자동 재시작·Nakama 재시작 및 설정 반영 확인
- [x] 실제 Client ID로 Google 공식 로그인 버튼 렌더링 확인
- [x] 실제 Google 계정으로 세션 발급·계정 조회·세션 종료 확인 — 사용자 제공 성공 화면으로 확인 (2026-11-27)

자동 테스트와 실제 Google 계정 검증은 별개다. Client ID와 실제 Google 승인이 없으면 마지막 항목을 완료 처리하지 않는다.

## 1. Google Cloud 설정

1. https://console.cloud.google.com/auth/overview 에서 PlayHub용 프로젝트 선택 또는 생성.
2. Google Auth Platform의 Branding에 앱 이름 PlayHub, 지원 이메일, 개발자 연락처 입력.
3. Audience는 External. Testing 상태에서 테스트 사용자 설정을 요구하면 본인/팀 테스트 계정 등록.
4. Clients → Create client → Web application. 이름 예: PlayHub Web.
5. Authorized JavaScript origins에 다음을 각각 등록:
   - http://localhost
   - http://localhost:3317
   - https://plyhub.vercel.app
6. GIS JavaScript callback + popup 방식이므로 Authorized redirect URIs는 비워둔다.
7. 생성된 `숫자-문자열.apps.googleusercontent.com` Client ID 복사.

Client ID는 공개 식별자다. Client Secret, 서비스 계정 키, Google API 액세스 토큰은 이 방식에 필요 없다.
처음에는 실제 고정 배포 도메인만 등록한다. 임의 Vercel Preview 주소는 자동 허용되지 않는다.
Google Cloud의 UI 명칭은 바뀔 수 있으므로 아래 공식 설정 문서를 함께 참고한다.

## 2. 로컬 설정

프로젝트 루트에서 `.env.example`을 `.env`로 복사한다. 기존 `.env`가 있으면 덮어쓰지 말고 키를 추가한다.

```dotenv
NUXT_PUBLIC_GOOGLE_CLIENT_ID=실제_Client_ID.apps.googleusercontent.com
```

Nuxt는 이 값을 `runtimeConfig.public.googleClientId`로 읽는다.
Docker Compose는 동일한 값을 컨테이너 환경변수 `GOOGLE_CLIENT_ID`에 전달하고,
Nakama 시작 시 `--runtime.env "GOOGLE_CLIENT_ID=..."`로 런타임 훅에 제공한다.

```sh
npm run backend:up
# 실행 중인 dev:all 터미널은 Ctrl+C 후 다시 시작
npm run dev:all
```

http://localhost:3317/dev/google 을 연다. Google 테스트는 localhost를 사용한다.
기존 http://127.0.0.1:3317 과는 브라우저 저장소가 다르므로 기존 게스트 기록이 자동으로 공유되지 않는다.
이 단계의 테스트는 포털 게스트 세션을 교체하거나 연결하지 않는다.

## 3. 실제 검증

1. Client ID가 표시되고 Nakama 주소가 로컬 주소인지 확인.
2. `Google 로그인 버튼 준비`를 누르면 Google 공식 GIS 버튼이 표시된다.
3. 기본값은 `create=false`: 기존 Google 연결 계정만 로그인한다.
4. 연결된 계정이 없으면 `별도 Google 테스트 계정 생성`에 명시적으로 체크하고 다시 인증할 수 있다.
   **다음 단계에서 기존 게스트에 연결할 Google 계정과 다른 테스트 계정을 사용하는 것이 좋다.**
   이 체크로 만들어진 계정은 DB에 남으며 게스트 기록이 병합되지 않는다.
5. 성공 화면은 Nakama 세션 발급 → getAccount에서 Google 연결 확인 → 해당 테스트 세션 종료가 모두 성공한 경우만 표시.
6. 다시 로그인하면 같은 사용자 ID가 나오는지 확인.

실패나 타임아웃을 자동으로 재시도하지 않는다. 세션 종료가 네트워크 문제로 실패했다면 완료로 표시하지 않으며,
발급된 테스트 세션은 서버의 만료 정책을 따른다. 토큰·이메일·Google 실명은 이 화면의 로그/저장소/결과에 기록하지 않는다.
브라우저 개발자 도구의 네트워크에는 정상적인 인증 요청/응답이 나타나므로 캡처를 공유하지 않는다.

검증 화면은 개발 모드에서만 열리며 프로덕션에서는 404다. 로컬 Nakama 주소만 허용한다.
Google 버튼 클릭 및 계정 선택/동의는 사용자가 직접 수행한다.

## 4. Nakama 3.37 버전 차이

최신 문서에는 `google_auth.client_ids`가 있지만 현재 고정된 3.37.0에는 이 설정이 없다.
3.37 Google 검증 소스는 서명·발급자·만료를 검사하지만 PlayHub OAuth Client ID에 대한 audience 제한이 없다.

`infra/nakama/src/google-auth.ts`는 BeforeAuthenticateGoogle과 BeforeLinkGoogle 훅에서
`aud`가 설정한 Client ID와 일치하고 `azp`가 존재하면 같은 값인지 확인한다.
Client ID가 없거나 형식이 잘못되면 Google 인증/연결만 거부하며 게스트 인증은 유지한다.

**이 훅은 JWT 서명 검증을 대체하지 않는다.** 훅을 통과한 원본 요청은 Nakama의 기본 검증으로 이어진다.
다른 런타임 코드에서 `nk.authenticateGoogle`/`nk.linkGoogle`을 직접 호출한다면 이 API before-hook 경로와 다르므로 같은 제한을 적용해야 한다.
Nakama 업그레이드 후 네이티브 audience 제한을 적용할 때 두 경로 모두 다시 검증한다.
현재 설정은 GIS 웹 ID token만 지원하며 Google Play Games 인증코드 흐름은 대상이 아니다.
로그 레벨 DEBUG는 인증 토큰을 노출할 수 있으므로 Google 검증 시 INFO를 유지한다.

## 5. 백엔드/배포 담당자 전달

- Vercel: `NUXT_PUBLIC_GOOGLE_CLIENT_ID`에 같은 웹 Client ID 입력 후 재배포.
- Nakama 3.37: 이 런타임 훅 배포 + `runtime.env`의 `GOOGLE_CLIENT_ID` 설정.
- 브라우저 Google 토큰 검증용이므로 `google_auth.credentials_json`/Client Secret은 사용하지 않음.
- Nakama에서 Google 공개 인증서 엔드포인트로 나가는 HTTPS 통신 필요.
- 실제 운영 Nakama HTTPS 주소·클라이언트 서버키·CORS 설정은 백엔드 담당 범위.
- 개발 검증 페이지는 운영에서 열리지 않는다. 포털 Google 로그인과 탭 세션 복원은 구현되어 있으며 운영 환경에서 별도 검증한다.

## 참고

- Google GIS 설정: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
- Google GIS 버튼: https://developers.google.com/identity/gsi/web/guides/display-button
- Nakama 인증: https://heroiclabs.com/docs/nakama/concepts/authentication/
- 현재 버전 구현: https://github.com/heroiclabs/nakama/blob/v3.37.0/social/social.go
- 현재 버전 설정: https://github.com/heroiclabs/nakama/blob/v3.37.0/server/config.go
