# @playhub/game-sdk

독립 웹 게임용 ESM SDK v0.1.0. 로컬 패키지이며 아직 npm에 게시하지 않았습니다.

```js
import { connectPlayHub } from '@playhub/game-sdk'
const playhub = await connectPlayHub({ platformOrigin: 'http://127.0.0.1:3317' })
await playhub.submitScore(10)
const ranking = await playhub.getTop(10)
// 실시간 방: 같은 코드로 들어온 사람끼리 메시지를 주고받는다
const room = await playhub.joinRoom('K7Q2X9')
room.onMessage((data, from) => console.log(from.displayName, data))
await room.send({ hello: true })
// 채팅: 같은 키(보통 방 코드)로 들어온 사람끼리. 내가 보낸 것도 onMessage로 돌아온다
const chat = await playhub.joinChat('K7Q2X9')
chat.onMessage(m => { line.textContent = `${m.from.displayName}: ${m.text}` })
await chat.send('ㅋㅋ 빗나감')
playhub.dispose()
```

PlayHub가 등록한 iframe에서만 연결됩니다. 게임은 사용자 로그인이나 Nakama 토큰을 다루지 않습니다. 설치·오류·주소 설정은 저장소의 docs/GAME_SDK.md와 /guide를 참고하세요.


### 친구 초대와 대기실 공개

방장은 실제 대기실이 준비되면 `await room.setJoinable(true)`, 게임 시작 시에는 `await room.setJoinable(false)`를 호출합니다. 포털은 친구 초대/같이 하기와 실제 참여자 닉네임을 표시합니다. 나갈 때는 `room.leave()`를 호출합니다. 현재 서버 등록 게임은 멍타리(2명)이며 신규 게임은 서버 등록도 필요합니다. 게임은 Google 인증이나 Nakama 토큰을 직접 처리하지 않습니다.


대기방의 방장은 `await room.getInviteLink()`로 PlayHub 숏링크를 발급할 수 있습니다. 포털이 현재 방을 검증하고 자기 도메인의 `/i/<token>`을 반환합니다. 게임에서 방 코드 URL을 직접 조합하지 마세요. 링크는 30분간 유효하며 방이 종료되거나 시작/만석 상태면 입장할 수 없습니다. 링크를 받은 사람은 포털 로그인 후 자동으로 해당 방에 참여합니다.


### 행운의 주사위의 서버 권위 방

`gameId: 'yacht'` 호스트에서는 `await playhub.joinRoom(code, {create:true})`로 새 방을 만들고 `await playhub.joinRoom(code)`로 이미 있는 방에 입장한다. 옵션을 생략하는 기존 게임의 동작은 유지된다. 게임은 `room.send()`로 행동을 전달하고 `room.onMessage()`로 서버 상태를 받는다.
행운의 주사위의 `roomData` 발신자는 포털이 확인한 `userId: 'server'`다. 멍타리의 peer 메시지와 별도의 게임 프로토콜이며 [규격](../../docs/YACHT_MULTIPLAYER.md)을 따른다. 행운의 주사위는 포털 친구 초대·숏링크·서버 랭킹과 연결된다. `setJoinable`과 클라이언트 점수 제출은 사용하지 않으며 입장 가능 상태와 결과 저장은 서버가 결정한다.


### UI SDK: 방 채팅 칸 (`/sdk/v1/ui.js`)

포털이 `/sdk/v1/ui.js`로 내려줍니다. SDK처럼 실행할 때 받아 씁니다. 두 층으로 되어 있습니다.

**완성품 `mountChat`: 기본은 이것을 씁니다.** PlayHub 디자인(포털 1:1 채팅과 같은 모양)으로 그립니다. Shadow DOM 안에 그려서 게임 CSS가 섞이지 않으므로, 어느 게임에서나 같은 모양입니다.

```html
<section id="chat"></section>
```

```ts
import type { ChatView } from '@playhub/game-sdk/ui' // 타입만
const ui: typeof import('@playhub/game-sdk/ui') = await import(`${platformOrigin}/sdk/v1/ui.js`)
const chat: ChatView = ui.mountChat(document.getElementById('chat')!, playhub, { theme: 'dark' })
await chat.open(room.code) // 방에 들어가면 (같은 코드면 아무것도 안 함)
chat.close()               // 방을 나가면
```

- 옵션
  - `theme`: 게임 배경에 맞춘 밝기. `'light'`(기본) 또는 `'dark'`입니다. 색은 PlayHub 디자인으로 고정입니다.
  - `height`: 메시지 목록 높이입니다. 게임 CSS에서 `--ph-chat-height`로 정해도 됩니다.
  - `onEscape`: 입력칸에서 Esc를 누르면 불립니다.
- 게임이 정하는 것은 **자리(바깥 여백·폭·높이)뿐**입니다.
- 지난 대화, 내 말 오른쪽 정렬, 보낸 시각, 연결 상태, "너무 빨리 보내고 있어요" 안내를 부품이 처리합니다. 입력칸의 키는 게임 조작으로 넘어가지 않습니다.

**골조 `createChat`: 화면을 직접 그려야 할 때만 씁니다.** 상태와 동작만 줍니다.

```ts
const chat = ui.createChat(playhub)
chat.subscribe(state => { /* state.status, state.messages[{ text, mine, from.name, at }], state.notice */ })
await chat.open(code); const result = await chat.send(text) // 'sent' | 'rate_limited' | …
```

### UI SDK: 방 목록·방 만들기 칸 (`mountRooms`)

같은 `/sdk/v1/ui.js`에 있습니다. 방 이름 입력, 게임 타입 고르기, 방 만들기, 초대코드로 들어가기, 열린 방 목록(3초마다 새로고침)을 PlayHub 디자인으로 그립니다.
방을 **실제로 만들고 들어가는 일은 게임이** `onCreate`·`onJoin`에서 합니다(로비 방인지, 야추처럼 서버 진행 방인지 게임마다 다르기 때문).

```ts
const rooms = ui.mountRooms(document.getElementById('rooms')!, playhub, {
  theme: 'light',
  choices: [{ label: '2 : 2', value: 2 }, { label: '3 : 3', value: 3 }], // 2개 이상일 때만 버튼으로 보임
  hint: '빈자리는 컴퓨터가 채워요',
  onCreate: async ({ title, choice }) => enterLobby(await playhub.createRoom({ title, max: choice * 2, teams: 2 })),
  onJoin: async ({ id, code }) => enterLobby(await (id ? playhub.joinLobby(id) : playhub.joinByCode(code))),
})
rooms.show() // 메뉴에 있을 때: 보이고 목록을 새로 받기 시작
rooms.hide() // 방에 들어가면: 숨기고 새로고침 멈춤
```

- `title`은 비워 두면 "내 이름의 방"으로 채워서 넘어옵니다. 초대코드는 대문자·숫자 6자리로 정리해서 넘어옵니다.
- `onCreate`·`onJoin`이 실패(throw)하면 SDK 오류 코드를 문구로 바꿔 칸 안에 보여 줍니다. 그동안 버튼은 잠깁니다.
- 옵션: `theme`, `title`(칸 제목, 빈 문자열이면 숨김), `hint`, `choices`/`choice`, `roomType`(목록의 게임 타입 글자), `height`(목록 높이, `--ph-rooms-height`), `onEscape`.
- 화면을 직접 그리려면 골조 `createRooms(playhub, { onCreate, onJoin })`를 씁니다. `subscribe`로 `{ status, rooms, busy, error }`를 받습니다.

### UI SDK: 대기실 칸 (`mountWaitingRoom`)

같은 `/sdk/v1/ui.js`에 있습니다. 방 이름, 초대코드(링크·코드 복사), 사람 목록(팀별·빈자리·방장·준비 상태), 안내 문구, 준비·시작·팀 바꾸기·나가기를 PlayHub 디자인으로 그립니다.
시작할 수 있는지는 서버와 같은 조건으로 미리 계산해 버튼을 끄고 이유를 보여 줍니다(서버가 다시 확인합니다).

```html
<section id="waiting">
  <!-- 게임만의 고르기(예: 강아지 고르기)는 여기 자식으로 넣으면 칸 가운데에 보입니다 -->
</section>
```

```ts
const waiting = ui.mountWaitingRoom(document.getElementById('waiting')!, {
  teams: [{ name: '빨강 팀', color: '#e46a5a' }, { name: '파랑 팀', color: '#4f8fe0' }],
  emptySlot: (team, i) => '컴퓨터',           // 빈자리 글자 (기본 "빈자리")
  inviteLink: code => `${platformOrigin}/play/${playhub.gameId}?room=${code}`,
  onLeave: () => leaveRoom(),                  // 방을 나가는 정리는 게임이 한다
})
waiting.attach(lobby) // 로비 SDK의 Lobby: 준비·시작·팀 바꾸기를 SDK로 바로 부른다
waiting.show()
```

- 로비 SDK가 아닌 방(야추처럼 서버가 진행하는 방)은 `update(lobbyModel(상태, 내 userId))`로 그리고 `onReady`·`onStart`·`onTeam`을 넘깁니다.
- 옵션: `theme`, `teams`, `emptySlot`, `teamSwitch`(게임이 직접 팀을 고르게 하면 `false`), `inviteLink`, `note`(안내 문구 바꾸기), `onLeave`.
- 게임이 알릴 문구는 `setNote(text, error)`로 칸 안에 보여 줍니다.

## UI SDK: 랭킹 칸 (`mountLeaderboard`)

점수 저장(`submitScore`)은 게임이 하고, TOP N 목록은 UI SDK가 PlayHub 모양으로 그립니다. 1~3등은 금·은·동 배지, 내 줄은 강조되고, 내가 TOP N 밖이면 목록 아래에 내 순위가 한 줄 더 붙습니다. 게스트 이름은 `niceName` 규칙으로 정리합니다.

```ts
const ui = await import(`${platformOrigin}/sdk/v1/ui.js`)
const board = ui.mountLeaderboard(document.getElementById('ranking')!, sdk, { theme: 'dark', limit: 5 })

// 게임이 끝나면
await sdk.submitScore(score)
board.show()
await board.load() // sdk.getTop(5)로 받아 그린다. 실패하면 칸 안에 "다시" 버튼
```

| 옵션 | 기본 | 설명 |
| --- | --- | --- |
| `theme` | `'light'` | 어두운 게임 화면이면 `'dark'` |
| `limit` | `5` | 몇 등까지 (1~50) |
| `title` | `랭킹 TOP {limit}` | 칸 제목 |
| `unit` | `'점'` | 점수 뒤 단위. 빈 문자열이면 없음 |
| `format` | `1,234` 모양 | 점수 글자를 바꾸고 싶을 때 (예: 시간 기록) |
| `emptyText` | 기본 안내 | 기록이 하나도 없을 때 문구 |

돌려받는 값: `load()`, `set(ranking)`(이미 받은 `getTop` 결과 그리기), `show()`, `hide()`, `state`, `destroy()`.
직접 그리고 싶으면 `rankingModel(ranking, myUserId, limit)`으로 화면용 모델만 받아 쓸 수 있습니다.

## UI SDK: 색 맞추기 (`setStyle`)

색 두 개만 넘기면 칸 4개(채팅·방 목록·대기실·랭킹)가 모두 그 색이 됩니다. 버튼 위 글자, 내 줄 바탕, 바탕에 맞는 글자·테두리 색은 SDK가 계산합니다.

```ts
const ui = await import(`${platformOrigin}/sdk/v1/ui.js`)

// 게임 시작할 때 한 번. 이미 붙은 칸도 바로 바뀝니다.
ui.setStyle({ accent: '#2a9d8f', background: '#1d2540' })

// 칸 하나만 다르게: mount 옵션이 setStyle보다 우선
ui.mountLeaderboard(el, playhub, { accent: '#f07a2a' })

ui.setStyle() // PlayHub 기본으로 되돌리기
```

| 값 | 설명 |
| --- | --- |
| `theme` | `'light'`(기본) 또는 `'dark'`. `background`를 주면 바탕 밝기로 자동 결정 |
| `accent` | 강조색: 버튼, 내 말풍선, 내 줄, 연결 점. `'#2a9d8f'`·`'#abc'` 모양 |
| `background` | 칸 바탕. 글자·테두리·옅은 바탕은 이 밝기에 맞춰 계산 |

- 잘못된 색 코드면 `TypeError`로 바로 알려 줍니다.
- 더 세밀하게(예: 1~3등 배지 색) 바꾸려면 게임 CSS에서 칸 요소에 CSS 변수(`--gold` 등)를 직접 넣습니다. 같은 변수를 옵션으로도 정했다면 옵션이 이깁니다.
- 직접 그리는 게임이 같은 색을 쓰고 싶으면 `styleVars({ accent, background })`로 계산된 변수 값만 받을 수 있습니다.
