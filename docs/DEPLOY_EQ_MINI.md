# eq-mini 배포 (Nakama 3.37.0 + Postgres 16)

Ubuntu 호스트 `younho9s-eq-mini`에서 rootless Podman으로 Nakama를 상시 실행하는 방법입니다.
설정 파일은 [`deploy/eq-mini/`](../deploy/eq-mini)에 있습니다. 비밀값(`.env`)은 저장소에 없습니다.

## 구성

```text
인터넷 ──HTTPS──▶ Cloudflare ◀──(나가는 연결)── cloudflared 컨테이너 ─┐
 nakama.younho9.dev         (콘솔은 Access 로그인 필수)               │ edge 네트워크
 nakama-console.younho9.dev                                          ▼
┌ eq-mini 호스트 ──────────────────────────────────────────────────────┐
│  systemd --user: plyhub-nakama.service (linger)                      │
│  ┌ Podman 컨테이너 ─────────────────────────────────────────────┐    │
│  │  nakama:3.37.0 ──(내부망 db)──▶ postgres:16.8-alpine         │    │
│  └──────┬─────────────────────────────────────┬─────────────────┘    │
│   ./modules (읽기 전용)                  볼륨 postgres_data            │
│   = infra/nakama 빌드 결과(index.js)         = DB 데이터               │
└──────────────────────────────────────────────────────────────────────┘
```

- Postgres는 호스트 포트를 열지 않습니다(내부 전용 네트워크).
- Nakama는 7350(API·WebSocket), 7351(콘솔)을 호스트 루프백에만 엽니다. gRPC(7349)는 열지 않습니다.
- 외부 공개는 `cloudflared`가 맡습니다. 호스트에서 밖으로 나가는 연결만 쓰므로 포트포워딩과 호스트 포트 개방이 필요 없습니다.

## 설치 (최초 1회)

```sh
# 1. 폴더 준비 후 deploy/eq-mini/ 의 파일을 ~/services/plyhub-nakama/ 로 복사
mkdir -p ~/services/plyhub-nakama/modules
# 2. 런타임 모듈 빌드 (개발 PC) 후 modules/ 로 복사
cd infra/nakama && npm ci && npm run build      # build/index.js 생성
scp build/index.js younho9s-eq-mini:~/services/plyhub-nakama/modules/index.js
# 3. 호스트에서 비밀값 생성 (무작위, chmod 600, 값은 출력되지 않음)
cd ~/services/plyhub-nakama && ./init-env.sh
#    TUNNEL_TOKEN은 자동 생성되지 않습니다. 아래 "외부 공개"에서 만든 토큰을 .env에 직접 추가하세요.
# 4. systemd 사용자 서비스 등록 + 재부팅 자동 기동
mkdir -p ~/.config/systemd/user
cp plyhub-nakama.service ~/.config/systemd/user/
loginctl enable-linger "$USER"
systemctl --user enable --now podman.socket plyhub-nakama.service
```

## 배포 (업데이트)

모듈이 바뀌면 `modules/index.js`를 교체하고 재시작합니다. 이미지 버전을 바꿀 때는 `compose.yml`을 수정한 뒤 같은 명령을 씁니다.

```sh
systemctl --user restart plyhub-nakama.service
```

시작 시 `migrate up`이 자동 실행됩니다(마이그레이션 18건 적용 확인). 리더보드는 이미 있으면 유지됩니다.

### Google 로그인 설정 반영

`compose.yml`은 `runtime.js_entrypoint: index.js`로 런타임을 로드하고, `runtime.env`에 `GOOGLE_CLIENT_ID`를 전달합니다. 기본값은 포털과 동일한 공개 OAuth Client ID입니다.

```text
200474234889-eek5rbnd598i736q6ep0oovesun4293s.apps.googleusercontent.com
```

다른 OAuth 클라이언트를 쓰는 경우에만 호스트의 기존 `.env`에 `GOOGLE_CLIENT_ID=...`를 설정하고 포털의 `NUXT_PUBLIC_GOOGLE_CLIENT_ID`도 같은 값으로 변경합니다. Google Client Secret은 필요하지 않습니다.

기존 서버에 적용할 때는 최신 `compose.yml`과 최신 `infra/nakama` 빌드 결과 `modules/index.js`를 함께 복사한 뒤 위 재시작 명령을 실행하세요. 기존 `.env`와 DB 볼륨은 유지합니다. GitHub 푸시나 Vercel 배포만으로 eq-mini의 파일이 갱신되지는 않습니다.

## 확인

```sh
curl -i http://127.0.0.1:7350/healthcheck          # 200
systemctl --user status plyhub-nakama.service
podman compose -f ~/services/plyhub-nakama/compose.yml ps
podman logs plyhub-nakama-nakama-1 2>&1 | grep "leaderboards ready"
```

외부에서는 `https://nakama.younho9.dev/healthcheck`가 200이면 됩니다.

## 운영

- **재시작**: `systemctl --user restart plyhub-nakama.service`
- **중지**: `systemctl --user stop plyhub-nakama.service`
- **백업** (`.env`는 별도로 안전하게 보관):

  ```sh
  cd ~/services/plyhub-nakama
  mkdir -p ~/backups
  podman compose exec -T postgres pg_dump -U nakama nakama | gzip > ~/backups/plyhub-nakama-$(date +%F-%H%M).sql.gz
  ```

- **콘솔 접속**: `https://nakama-console.younho9.dev`에서 Cloudflare Access 로그인(허용된 이메일로 One-time PIN) 후 Nakama 로그인. 계정은 `admin`, 비밀번호는 호스트 `.env`의 `NAKAMA_CONSOLE_PASSWORD`입니다.
- **콘솔 접속 (대체 경로, SSH 터널)**: 내 PC에서 `ssh -L 7351:127.0.0.1:7351 younho9s-eq-mini` 후 브라우저로 `http://localhost:7351`. Cloudflare가 멈춰도 쓸 수 있습니다.

## 외부 공개 (Cloudflare Tunnel + Access)

도메인은 Cloudflare에 있어야 합니다(`younho9.dev`). 토큰은 비밀이라 채팅·로그·저장소에 남기지 마세요.

1. **터널 생성**: Cloudflare Zero Trust > Networks > Tunnels > Create a tunnel(Cloudflared) > 이름 `plyhub-eq-mini`. 설치 화면의 Docker 명령에서 토큰만 복사해 호스트 `.env`에 `TUNNEL_TOKEN=...` 한 줄로 추가합니다(`chmod 600` 유지).
2. **공개 호스트명 2개** (서비스 주소는 compose 네트워크의 `nakama`):

   | 호스트명 | 서비스 |
   | --- | --- |
   | `nakama.younho9.dev` | `http://nakama:7350` |
   | `nakama-console.younho9.dev` | `http://nakama:7351` |

   프록시된 CNAME(DNS)이 자동으로 생깁니다.
3. **콘솔 보호 (Access)**: Zero Trust > Access > Applications > Self-hosted. 도메인 `nakama-console.younho9.dev`, 로그인 방법 One-time PIN만, 정책은 Allow + 허용할 이메일만 나열합니다. "모든 이메일"이나 도메인 전체 같은 넓은 규칙은 쓰지 않습니다. 팀원은 이메일을 정책에 추가하면 됩니다.
4. **cloudflared 실행**: `compose.yml`의 `cloudflared` 서비스가 `.env`의 `TUNNEL_TOKEN`을 읽습니다.

   ```sh
   cd ~/services/plyhub-nakama && podman compose up -d   # down -v 는 쓰지 마세요(DB 볼륨 삭제)
   ```

공개 주소: `https://nakama.younho9.dev` (포털의 `NUXT_PUBLIC_NAKAMA_URL`). 콘솔 `https://nakama-console.younho9.dev`는 Access 로그인 없이는 열리지 않습니다.

**비용 주의**: Zero Trust Free 플랜은 좌석 50명까지 무료입니다. 초과하면 종량제 요금이 생기므로 Access 정책에 넣는 이메일을 최소한으로 유지하세요.

## 알려진 주의점

- 공개 주소는 일반 공개 DNS(Cloudflare)라 Tailscale이 켜진 기기에서도 똑같이 열립니다.
- 리더보드는 **클라이언트 쓰기를 허용**해서 점수 위조가 가능합니다. 데모 수준 보안입니다.
- Nakama **서버 키는 브라우저에 공개되는 값**입니다(비밀이 아님). 그래도 저장소에는 넣지 말고 Vercel 환경변수로만 전달합니다.
- 서버 키·세션 키·DB 비밀번호는 `.env`에만 있고 `chmod 600`입니다. `.env`를 지우면 기존 세션이 무효가 됩니다.
- 비밀값이 `ps`에 보이지 않도록 컨테이너 안에서 설정 파일로 바꿔 넘깁니다(`compose.yml`의 entrypoint).
