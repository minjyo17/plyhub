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
