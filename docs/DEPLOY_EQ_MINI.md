# eq-mini 배포 (Nakama 3.37.0 + Postgres 16)

Ubuntu 호스트 `younho9s-eq-mini`에서 rootless Podman으로 Nakama를 상시 실행하는 방법입니다.
설정 파일은 [`deploy/eq-mini/`](../deploy/eq-mini)에 있습니다. 비밀값(`.env`)은 저장소에 없습니다.

## 구성

```text
인터넷 ──443──▶ Tailscale Funnel ──▶ 127.0.0.1:7350 ─┐
                                      127.0.0.1:7351 ─┤ (콘솔, 외부 비공개)
┌ eq-mini 호스트 ─────────────────────────────────────┼───────────┐
│  systemd --user: plyhub-nakama.service (linger)     │           │
│  ┌ Podman 컨테이너 ─────────────────────────────────▼────────┐  │
│  │  nakama:3.37.0 ──(내부망 db)──▶ postgres:16.8-alpine      │  │
│  └──────┬─────────────────────────────────────┬──────────────┘  │
│   ./modules (읽기 전용)                  볼륨 postgres_data       │
│   = infra/nakama 빌드 결과(index.js)         = DB 데이터          │
└──────────────────────────────────────────────────────────────────┘
```

- Postgres는 호스트 포트를 열지 않습니다(내부 전용 네트워크).
- Nakama는 7350(API·WebSocket), 7351(콘솔)을 루프백에만 엽니다. gRPC(7349)는 열지 않습니다.

## 설치 (최초 1회)

```sh
# 1. 폴더 준비 후 deploy/eq-mini/ 의 파일을 ~/services/plyhub-nakama/ 로 복사
mkdir -p ~/services/plyhub-nakama/modules
# 2. 런타임 모듈 빌드 (개발 PC) 후 modules/ 로 복사
cd infra/nakama && npm ci && npm run build      # build/index.js 생성
scp build/index.js eq-mini:~/services/plyhub-nakama/modules/index.js
# 3. 호스트에서 비밀값 생성 (무작위, chmod 600, 값은 출력되지 않음)
cd ~/services/plyhub-nakama && ./init-env.sh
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

## 확인

```sh
curl -i http://127.0.0.1:7350/healthcheck          # 200
systemctl --user status plyhub-nakama.service
podman compose -f ~/services/plyhub-nakama/compose.yml ps
podman logs plyhub-nakama-nakama-1 2>&1 | grep "leaderboards ready"
```

외부에서는 `https://younho9s-eq-mini.tailff3d09.ts.net/healthcheck`가 200이면 됩니다.

## 운영

- **재시작**: `systemctl --user restart plyhub-nakama.service`
- **중지**: `systemctl --user stop plyhub-nakama.service`
- **백업** (`.env`는 별도로 안전하게 보관):

  ```sh
  cd ~/services/plyhub-nakama
  mkdir -p ~/backups
  podman compose exec -T postgres pg_dump -U nakama nakama | gzip > ~/backups/plyhub-nakama-$(date +%F-%H%M).sql.gz
  ```

- **콘솔 접속** (SSH 터널로만): 내 PC에서 `ssh -L 7351:127.0.0.1:7351 younho9s-eq-mini` 후 브라우저로 `http://localhost:7351`. 계정은 `admin`, 비밀번호는 호스트 `.env`의 `NAKAMA_CONSOLE_PASSWORD`입니다.

## 외부 공개 (Tailscale Funnel)

```sh
tailscale funnel --bg --https=443 http://127.0.0.1:7350
tailscale funnel status
```

443 → `127.0.0.1:7350`만 공개합니다. 7351 콘솔은 공개하지 않습니다.
공개 주소: `https://younho9s-eq-mini.tailff3d09.ts.net`

## 알려진 주의점

- **Tailscale이 켜진 기기**에서는 이 호스트명이 사설 주소(100.x)로 풀려 브라우저가 막을 수 있습니다. Funnel을 쓰는 일반 사용자는 영향이 없습니다.
- 리더보드는 **클라이언트 쓰기를 허용**해서 점수 위조가 가능합니다. 데모 수준 보안입니다.
- Nakama **서버 키는 브라우저에 공개되는 값**입니다(비밀이 아님). 그래도 저장소에는 넣지 말고 Vercel 환경변수로만 전달합니다.
- 서버 키·세션 키·DB 비밀번호는 `.env`에만 있고 `chmod 600`입니다. `.env`를 지우면 기존 세션이 무효가 됩니다.
- 비밀값이 `ps`에 보이지 않도록 컨테이너 안에서 설정 파일로 바꿔 넘깁니다(`compose.yml`의 entrypoint).
