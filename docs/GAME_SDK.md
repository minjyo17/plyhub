# 독립 게임 SDK 연동

## 실행

Node 22.22.3과 Docker Desktop을 사용합니다. 이미 실행 중이면 서버를 중복 실행할 필요가 없습니다.

터미널 1, 저장소 루트:

```sh
npm ci
npm run backend:up
npm run dev -- --host 127.0.0.1 --port 3317
```

터미널 2, 저장소 루트에서 시작:

```sh
cd examples/games/sdk-demo
npm ci
npm run dev
```

http://127.0.0.1:3317/ 에서 게임 카드를 선택하고 상세 화면의 플레이하기를 누릅니다. 비로그인 상태라면 게스트 로그인 창을 거쳐 게임이 열립니다. 직진하면 첫 먹이를 먹은 뒤 벽에 닿아 10점으로 종료됩니다. 게임 패널과 포털 랭킹의 저장 결과를 확인합니다. Nakama 콘솔의 Leaderboards → `playhub-snake`에서도 확인할 수 있습니다.

http://127.0.0.1:3318 을 직접 열면 연습 모드입니다. 게임 자체는 백엔드 없이 동작하지만 서버 저장은 하지 않습니다.

## API와 패키지

`packages/game-sdk`는 Nakama·Nuxt에 의존하지 않는 ESM 패키지이며 TypeScript 선언을 포함합니다. npm 레지스트리에는 게시하지 않았습니다.

**SDK 코드는 포털에서 받아 씁니다.** 포털이 같은 파일을 `/sdk/v1/index.js`로 내려주고(CORS 허용, 캐시 1분), 게임은 실행할 때 이 주소를 `import()`합니다. 그래서 포털만 배포하면 모든 게임이 다시 배포하지 않아도 최신 SDK를 씁니다. 기존 게임을 깨는 변경은 `/sdk/v2/`처럼 새 주소로 냅니다. 패키지(`npm install /절대/경로/playhub/packages/game-sdk`)는 **타입 정보용**으로만 설치합니다.

```ts
import type { PlayHub } from '@playhub/game-sdk'
type PlayHubSdk = typeof import('@playhub/game-sdk')
// 허용 목록에 있는 포털 주소에서만 받는다. 쿼리로 온 아무 주소나 import하지 않는다.
if (!ALLOWED_PLATFORMS.has(platformOrigin)) throw new Error('Unregistered platform origin')
const { connectPlayHub }: PlayHubSdk = await import(/* @vite-ignore */ `${platformOrigin}/sdk/v1/index.js`)
const playhub: PlayHub = await connectPlayHub({ platformOrigin })
// playhub.user: { userId, displayName }; playhub.gameId: 'snake'
await playhub.submitScore(10)
const { records, myRecord } = await playhub.getTop(10)
// 사용을 마쳤을 때
playhub.dispose()
```

`platformOrigin`으로 받은 주소의 코드를 실행하므로 **허용 목록 확인이 반드시 먼저**여야 합니다. Vite 등 번들러는 `/* @vite-ignore */`로 이 import를 건너뛰게 합니다. 예시는 `examples/games/*/src/platform.ts`, 번들러 없는 예시는 스네이크 샘플의 `src/platform.js`입니다.

- submitScore: 정수 0~1,000,000,000, BEST 규칙으로 최고 기록 유지
- getTop: limit 1~100, 기본 10. records와 myRecord를 반환
- 기본 요청 제한 15초, timeoutMs로 100~60000ms 설정 가능
- 오류 code: NOT_EMBEDDED, INVALID_ORIGIN, INVALID_ARGUMENT, TIMEOUT, DISCONNECTED, BUSY, BACKEND_UNAVAILABLE, INVALID_RESPONSE
- 점수 쓰기는 자동 재전송하지 않음. 실패 시 저장 여부가 불확실할 수 있으므로 최종 점수 보관 후 명시적 재시도
- dispose: 리스너 제거, 남은 요청 거부. 다시 연결하려면 connectPlayHub 재호출

## 실시간 방 (joinRoom)

친구와 1:1처럼 여러 명이 같은 판을 할 때 씁니다. 같은 게임에서 **같은 코드로 들어온 사람끼리 같은 방**이 됩니다. 서버 코드 없이 Nakama relay match를 쓰고, 소켓은 포털이 엽니다. 게임은 여전히 토큰을 모릅니다.

```js
const room = await playhub.joinRoom('K7Q2X9') // 영문 대문자·숫자 4~12자
room.others            // 나를 뺀 지금 방에 있는 사람 [{ userId, displayName }]
room.onPlayers(({ joined, left }) => {})
room.onMessage((data, from) => {})   // 상대가 보낸 JSON 객체
room.onClose(() => {})               // 연결 끊김 또는 leave()
await room.send({ t: 'throw', angle: 45 }) // 나를 뺀 모두에게. 4,096자 이하 JSON 객체
await room.leave()
```

- 방 이름은 포털이 `<gameId>:<code>`로 만들어서 다른 게임과 섞이지 않습니다.
- 아무도 없는 코드로 들어가도 빈 방이 새로 생깁니다. "방이 있는지"는 `others`가 비었는지로 게임이 판단합니다.
- 인원 제한이 없습니다. 정원(예: 2명)은 게임이 `others`와 `onPlayers`로 직접 지킵니다.
- 서버가 판정하지 않습니다. 받은 데이터는 상대 게임이 보낸 값이라 검사해서 쓰고, 승패는 한쪽(보통 방장)이 정해 알려 줍니다.
- 초대 링크: 포털 주소 `/play/:gameId?room=코드`로 열면 포털이 게임 주소에 `room=코드`를 붙여 줍니다. 게임은 `new URLSearchParams(location.search).get('room')`을 읽어 바로 `joinRoom` 하면 됩니다. 링크는 `${platformOrigin}/play/${playhub.gameId}?room=코드`로 만듭니다.
- 방은 게임마다 하나입니다. 새로 joinRoom 하거나 게임이 다시 연결되면 이전 방에서 나갑니다.
- 추가 오류 code: NO_ROOM(방 없이 send), UNSUPPORTED(방을 지원하지 않는 플랫폼)

## 로비 (listRooms / createRoom / joinByCode)

방 목록·정원·방장·준비·팀·시작을 **서버(Nakama authoritative match)가 관리**하는 방입니다. 서버 코드는 `infra/nakama/src/lobby.ts`, 포털 쪽은 `app/lib/lobby.ts`입니다. 소켓과 토큰은 포털이 쥐고, 게임은 공개 사용자 정보(userId, displayName)만 받습니다.

```js
const rooms = await playhub.listRooms()
// [{ id, code, title, host(방장 이름), players, max, teams, open }]  시작 전이고 자리가 남은 방만
const lobby = await playhub.createRoom({ title: '3:3 목욕', max: 6, teams: 2, teamsMustBeFilled: false })
const lobby = await playhub.joinLobby(rooms[0].id)   // 목록에서 고른 방
const lobby = await playhub.joinByCode('AX487B')     // 초대 링크(?room=코드). 없으면 NO_ROOM
lobby.me      // 내 userId
lobby.state   // { id, code, title, host(userId), max, teams, teamsMustBeFilled, started, players: [{ userId, displayName, team, ready }] }
lobby.onLobby(state => {})            // 사람·팀·준비·방장·시작 여부가 바뀔 때마다
await lobby.setReady(true)            // 시작 전에만
await lobby.setTeam(1)                // 시작 전에만. 0부터. 바꾸면 준비가 풀린다
await lobby.start()                   // 방장만
lobby.onStart(({ seed, order }) => {}) // 서버가 정해 모두(나 포함)에게 한 번
await lobby.send({ t: 'move', x, y }) // 시작 후에만. 나를 뺀 모두에게
lobby.onMessage((data, from) => {})   // from = { userId, displayName }. 서버가 채운다
await lobby.reopen()                  // 방장만. 판이 끝난 뒤 같은 방을 대기실로
lobby.onClose(() => {})
await lobby.leave()
```

### 규칙

- **방 만들기**: title 공백을 뺀 1~40자(욕설은 포털이 가림), max 2~8, teams 0(팀 없음) 또는 2~4(정원보다 많을 수 없음). 만든 사람이 방장으로 바로 들어갑니다. 한 계정은 3초에 한 번 만들 수 있습니다(RATE_LIMITED).
- **방 코드**: 영문 대문자·숫자 6자리. 헷갈리는 0·O·1·I는 쓰지 않습니다. 살아 있는 로비(시작한 방 포함)끼리는 겹치지 않게 서버가 다시 뽑습니다.
- **목록**: 같은 게임의 시작 전 + 자리 남은 방만 보입니다. Nakama가 label 색인을 약 1초마다 갱신하므로 **방 만들기·입장·시작 직후 목록과 joinByCode에는 최대 1초 늦게 반영**됩니다. 꽉 찬 방이 잠깐 보일 수 있지만 들어가면 ROOM_FULL로 거절됩니다.
- **입장**: 정원이 찼으면 ROOM_FULL, 이미 시작했으면 ROOM_STARTED. 같은 계정이 다른 탭에서 다시 들어오면 새 탭이 이전 탭을 대신합니다(이전 탭은 onClose).
- **방장**: 처음 들어온 사람. 방장이 나가면 남은 사람 중 가장 먼저 들어온 사람이 이어받습니다. 아무도 없으면 방 목록과 친구 초대에서 바로 빠지고, 30초 뒤 방이 사라집니다(그 사이에는 초대코드로 다시 들어갈 수 있습니다).
- **팀**: 팀 번호는 0부터(목욕 싫어 멍!: 0 빨강, 1 파랑). 들어오면 사람이 적은 팀에 들어갑니다. 한 팀 정원은 `ceil(max / teams)`이고, 꽉 찬 팀으로 바꾸는 요청은 서버가 무시합니다. teams=0이면 team은 null.
- **시작 조건**(방장만): 2명 이상 + 전원 준비 + (teams>0이고 `teamsMustBeFilled`면) 팀마다 1명 이상. `teamsMustBeFilled`는 기본 true이고, false면 한 팀에만 사람이 있어도 시작합니다(빈자리는 게임이 컴퓨터로 채움). 안 되면 NOT_HOST / NOT_READY.
- **시작**: 서버가 seed(32비트 정수)와 order(시작할 때 players 순서의 userId)를 정해 모두에게 보내고 방을 닫습니다(목록에서 빠지고 새로 못 들어옴).
- **reopen**(방장만): started=false, 모두 준비 해제, 자리가 남으면 다시 목록에 보입니다. 같은 방·같은 코드·같은 사람으로 다음 판을 준비합니다.
- **게임 메시지**: 서버는 판정하지 않고, 보낸 사람을 뺀 방 전원에게 그대로 전달합니다. `from`은 서버가 소켓에서 정하므로 위조할 수 없습니다. 4,096자 이하 JSON 객체(joinRoom과 같음). 시작 전 send는 NOT_READY.

### tick rate와 메시지 양

- **tick rate 20** (50ms마다 처리). 받은 게임 메시지는 그 tick에서 바로 전달하므로 서버에서 최대 50ms 더 늦습니다.
- **한 사람당 초당 30개까지** 보낼 수 있습니다(위치 15번/초의 2배 여유). 넘는 것은 그 1초 동안 서버가 버립니다.
- 목욕 싫어 멍! 기준(6명, 한 사람 15개/초, 300자): 방 전체로 초당 90개가 들어오고 각자 75개를 받습니다. tick당 약 4~5개라 Nakama 기본 입력 큐(128)에 여유가 큽니다. 로컬 Nakama에서 6명 × 15개/초 × 5초를 보냈을 때 각자 375개를 모두 받았고 지연은 p50 29ms, p95 51ms였습니다.
- 4,096자 메시지(한글이면 약 16KB로 전송)를 받으려면 Nakama `socket.max_message_size_bytes`가 32768이어야 합니다(기본 4096이면 약 2,900바이트가 넘는 메시지에서 소켓이 끊김). `infra/nakama/local.yml`과 `deploy/eq-mini/compose.yml`에 넣어 두었습니다.

### opcode (포털 ↔ 서버, 게임은 몰라도 됨)

| op | 이름 | 방향 | 내용 |
|---|---|---|---|
| 1 | STATE | 서버 → 모두 | `lobby.state`와 같은 모양 |
| 2 | READY | 포털 → 서버 | `{ ready }` |
| 3 | TEAM | 포털 → 서버 | `{ team }` |
| 4 | START | 포털 → 서버 `{}` / 서버 → 모두 `{ seed, order }` | |
| 5 | REOPEN | 포털 → 서버 | `{}` |
| 6 | GAME | 포털 → 서버 → 보낸 사람 뺀 모두 | 게임이 보낸 JSON 그대로 |
| 7 | REPLACED | 서버 → 이전 탭 하나 | `{}` 같은 계정의 새 탭이 자리를 이어받음. 포털이 이 로비를 닫는다 |

서버가 거절한 요청(방장 아님, 조건 미달 등)은 상태가 바뀌지 않는 것으로 끝납니다. 포털이 같은 조건을 먼저 확인해 NOT_HOST / NOT_READY / ROOM_STARTED로 바로 알려 줍니다.

### 초대·친구·채팅

- 초대 링크: `/play/:gameId?room=코드`. 게임은 `room` 쿼리를 읽어 `joinByCode`하면 됩니다. 포털의 "초대 링크 복사"·"친구 초대"·친구 "같이하기"도 이 코드로 들어옵니다.
- 로비 방은 포털 친구 초대 방으로 자동 등록됩니다. 서버(`invites.ts`)가 match label의 방장(hostId)·자리·시작 여부를 보고 초대 가능 여부를 정하고, 포털 초대 버튼은 로비의 max로 판단합니다. 게임마다 따로 고칠 것이 없습니다.
- 로비 채팅: `playhub.joinChat(lobby.code)` → 채널 이름 `<gameId>:<코드>`. 방 ID는 채팅 키(40자)보다 길어서 코드를 씁니다. 코드는 방이 살아 있는 동안(reopen 포함) 바뀌지 않습니다. 방이 끝난 뒤 같은 코드가 새 방에 다시 나오면 예전 채팅 기록이 보일 수 있습니다.
- 로비와 joinRoom은 같이 열 수 없습니다. 하나를 열면 다른 하나는 닫힙니다(포털의 "참여 중인 방"이 하나라서).
- 추가 오류 code: NO_ROOM, ROOM_FULL, ROOM_STARTED, NOT_HOST, NOT_READY, RATE_LIMITED, UNSUPPORTED

## 채팅 (joinChat)

같은 게임에서 **같은 키로 들어온 사람끼리 같은 채팅**이 됩니다. 키는 보통 방 코드를 씁니다(로비도 `lobby.code`). Nakama 채팅 채널을 쓰고 소켓은 포털이 엽니다. 게임은 토큰을 모릅니다. 채팅 화면은 게임마다 자기 스타일로 그립니다.

```js
const chat = await playhub.joinChat('K7Q2X9') // 영문·숫자·._- 1~40자
chat.history                // 들어올 때 받은 최근 메시지, 오래된 것부터 최대 30개
chat.onMessage(m => {})     // m = { id, text, from: { userId, displayName }, at(ms) }
chat.onClose(() => {})      // 연결 끊김 또는 leave()
await chat.send('ㅋㅋ 빗나감')  // 공백을 뺀 1~200자
await chat.leave()
```

- 채널 이름은 포털이 `<gameId>:<key>`로 만들어서 다른 게임과 섞이지 않습니다. 게임이 아무 채널에나 들어갈 수 없습니다.
- **내가 보낸 메시지도 onMessage로 돌아옵니다.** 보낼 때 화면에 미리 넣지 말고 onMessage에서 그리세요. 내 것인지는 `m.from.userId === playhub.user.userId`로 구분합니다.
- 받은 text는 다른 사람이 쓴 글입니다. 화면에 넣을 때 반드시 `textContent`를 쓰고 `innerHTML`은 쓰지 마세요.
- 줄바꿈·제어문자는 공백으로 바뀌고 앞뒤 공백은 지워집니다. 200자가 넘거나 비어 있으면 INVALID_ARGUMENT.
- 도배 방지로 5초에 5개까지 보낼 수 있습니다. 넘으면 RATE_LIMITED. 잠시 뒤 다시 보내면 됩니다.
- 채팅은 게임마다 하나입니다. 새로 joinChat 하거나 게임이 다시 연결되면 이전 채팅에서 나갑니다. 방(joinRoom)과는 따로라서 방 없이 채팅만 열 수도 있습니다.
- 기록은 서버에 남습니다(Nakama 채널 persistence). 같은 키로 다시 들어오면 최근 기록을 다시 받습니다.
- 추가 오류 code: NO_CHAT(채팅 없이 send), RATE_LIMITED

## 파일과 책임

| 위치 | 역할 |
|---|---|
| examples/games/sdk-demo/src/main.js | 실제 게임 종료 때 recordFinalScore 호출 |
| examples/games/sdk-demo/src/platform.js | 공개 SDK 호출, 미저장 최고 점수 보관, 재시도, 랭킹 UI |
| packages/game-sdk/index.js | postMessage 연결·요청 ID·시간 초과·응답 검증 |
| app/lib/game-bridge.ts | 등록 출처와 iframe 확인, 게임 ID 고정, 요청 중복 처리 |
| app/pages/play/snake.vue | 게스트 인증, iframe 실행, 브리지 수명 관리, 포털 랭킹 |
| app/lib/games.ts, nuxt.config.ts | 등록 게임 정보와 실행 URL |
| app/lib/playhub.ts | 실제 Nakama 호출, 토큰 보관·갱신, snake → playhub-snake 매핑 |
| infra/nakama/src/main.ts | 최고 기록을 유지하는 playhub-snake 리더보드 생성, 로비 RPC·match 등록 |
| infra/nakama/src/lobby.ts | 로비 match handler(`playhub_lobby`)와 방 만들기·목록·찾기 RPC(`playhub_lobby`) |
| app/lib/lobby.ts | 포털의 로비 소켓, 서버 opcode, 시작 조건 사전 확인 |

## 주소 변경

포털 실행 시 `NUXT_PUBLIC_SNAKE_GAME_URL=http://127.0.0.1:3319`처럼 지정하면 다른 게임 서버 주소를 등록할 수 있습니다. 게임 서버는 `PORT=3319 npm run dev`로 실행합니다. 포털과 게임은 서로 다른 origin이어야 합니다.

게임 측 `src/platform.js`의 allowedPlatforms에는 127.0.0.1/localhost의 3317·3000 포트만 등록되어 있습니다. 실제 배포 도메인으로 변경할 때 이 목록과 직접 실행 모드의 포털 링크도 맞춥니다. 포털이 넘기는 platformOrigin 쿼리도 이 목록을 통과해야 합니다. HTTPS 환경에서는 게임과 백엔드도 HTTPS로 제공합니다. 게임 호스팅의 frame-ancestors/X-Frame-Options 설정이 포털 임베딩을 허용해야 합니다.

## 메시지 경계

채널은 playhub.sdk.v1. method는 connect, submitScore, getTop, joinRoom, roomSend, leaveRoom, roomSetJoinable, roomGetInviteLink, chatJoin, chatSend, chatLeave, lobbyList, lobbyCreate, lobbyJoin, lobbyReady, lobbyTeam, lobbyStart, lobbyReopen, lobbySend, lobbyLeave만 허용합니다. 방·채팅·로비 소식은 포털이 type event(roomData, roomPresence, roomClosed, chatMessage, chatClosed, lobbyState, lobbyStart, lobbyData, lobbyClosed)로 현재 연결 ID에만 보냅니다. 양쪽에서 event.origin과 event.source를 확인하고 targetOrigin을 명시합니다. 포털은 등록된 gameId만 사용하며 게임이 다른 게임 ID를 보낼 수 없습니다. 공개 사용자 정보만 응답하고 JWT·refresh token·서버 설정은 게임에 전달하지 않습니다.

연결 ID로 재진입 이전 응답을 무시합니다. 최근 요청 ID를 메모리 캐시에서 중복 처리하고 동시 처리 요청은 16개로 제한합니다. 이는 영구적인 exactly-once 보장이 아닙니다. 서버의 BEST 규칙으로 재제출해도 최고 기록이 낮아지지 않습니다. 점수 진위 검증이나 공개 서비스 수준의 서버 권위 판정은 아직 구현하지 않았습니다.

샘플은 저장 중 새 판을 시작해도 미저장 최고 점수를 유지합니다. 이 보관함은 메모리이므로 새로고침·페이지 닫기 전에 재시도해야 합니다. 랭킹 실패와 저장 실패는 따로 표시합니다.

## 검증 명령

루트: `npm test`, `npm run typecheck`, `npm run build`.
게임 디렉터리: `npm test`, `npm run build`.
브라우저 확인: 연결 → 한 판 종료 → 양쪽 랭킹 → 새로고침 후 같은 기록 → 저장 실패·재시도 → 직접 접속 연습 모드.
