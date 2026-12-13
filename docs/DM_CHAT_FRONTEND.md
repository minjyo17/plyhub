# 1:1 채팅 서버 API (프런트용)

포털 오른쪽 패널 "채팅 목록"과 1:1 대화가 쓰는 Nakama 서버 API입니다. 지호님이 만든 구현(`infra/nakama/src/direct-chat.ts`, `app/lib/direct-chat.ts`)이 기준이고, 스프린트 4 #7에서 서버 검사를 보강했습니다. 설계 배경은 [DM_CHAT_DESIGN.md](DM_CHAT_DESIGN.md)에 있습니다.

> 운영 서버(eq-mini) 배포 전에는 로컬 서버(`npm run backend:up`)로 개발합니다.

## 한눈에 보기

| 항목 | 값 |
|---|---|
| 1:1 채널 | Nakama direct 채널, `socket.joinChat(상대userId, 2, true, true)` |
| 기록 | Nakama가 영구 보관. 처음 30개, 더 보기는 `listChannelMessages`의 cursor |
| 목록·읽음 RPC | `playhub_direct_chats` (`list`, `read`) |
| 알림 | code `130` = "수신함 새로고침" 신호(본문 없음). Nakama 기본 code `-1`도 같은 신호로 처리 |
| 안 읽음 | 대화마다 `unread: true/false`. 배지 숫자 = 안 읽은 **대화** 수 |
| 공개 이름 | 계정 `username`. 화면에는 `chatName()`으로 표시 |

## 정할 것 1~5 결론 (연호 결정)

1. **누가 누구에게**: 게스트를 포함해 누구나 1:1을 할 수 있습니다. 서버가 막는 것은 자기 자신과의 대화, 그리고 어느 한쪽이 차단한 경우입니다.
2. **게스트 차단**: 게스트도 차단, 차단 해제, 차단 목록 보기를 쓸 수 있습니다. 친구 신청과 수락은 지금처럼 Google 연결 계정만 됩니다.
3. **기록**: 영구 보관하고, 처음에는 최근 30개만 불러옵니다. 서버가 DM join을 항상 `persistence=true`로 바꾸므로 클라이언트가 false로 보내도 기록이 남습니다.
4. **게임 방 채팅**: 목록에 넣지 않습니다. 대신 200자 제한, 욕설 치환, 도배 방지는 방 채팅에도 같이 적용됩니다.
5. **알림**: 기존 code 130(새로고침 신호)을 그대로 씁니다. 메시지가 오가면 받는 사람과 보낸 사람의 다른 탭 모두 수신함을 다시 읽습니다.
- **욕설**: 거절하지 않고, 포털과 같은 규칙으로 서버가 음식 이름으로 바꿔 저장합니다. 바뀐 글이 DB와 상대 화면에 그대로 갑니다.

## RPC `playhub_direct_chats`

로그인이 필요합니다. 입력과 출력은 JSON입니다.

### `{ "action": "list" }`

```jsonc
{
  "conversations": [
    {
      "userId": "상대 uuid",
      "displayName": "웃는판다_490740",   // 응답 시점의 상대 username
      "last": { "id": "메시지 id", "text": "마지막 글", "senderId": "uuid", "at": 1765606740000 },
      "unread": true                      // 마지막 메시지가 상대가 보낸 것이고 아직 read 안 함
    }
  ]
}
```
- `last.at` 최신순입니다. 메시지가 하나도 없는 대화나 삭제된 계정은 빠집니다.

### `{ "action": "read", "peerId": "상대 uuid", "messageId": "내가 본 마지막 메시지 id" }`

- 결과: `{}`.
- `messageId`가 그 대화의 **실제 마지막 메시지**일 때만 읽음으로 저장합니다. 읽음 요청을 보내는 사이에 새 메시지가 오면 그 메시지는 안 읽음으로 남습니다.

## 알림

| code | 보내는 쪽 | 뜻 | 프런트 동작 |
|---|---|---|---|
| `130` | 서버 훅 (메시지 저장 후, 받는 사람과 보낸 사람 모두에게) | 수신함이 바뀜. content `{}` | `list`를 다시 호출 |
| `-1` | Nakama 기본 (상대가 DM 채널을 열었고 내가 그 채널에 없을 때) | 상대가 대화를 열었음 | 130과 같게 처리하거나 무시 |

- 130은 persistent가 아닙니다. 오프라인 사용자는 다음 접속 때 `list`의 `unread`로 확인합니다.
- `-1`은 Nakama가 persistent로 저장합니다. 알림함을 따로 보여 주는 화면이 생기면 `-1`은 걸러 주세요.

## 오류

**실시간 소켓 오류는 Nakama가 code를 항상 `7`로 바꿔서 보냅니다.** 그래서 구분은 `message`로 합니다.

| 호출 | code | message | 화면 문구 (`directChatError`) |
|---|---|---|---|
| `joinChat` type 2 | 7 | `CHAT_SELF` | 이 사용자에게 메시지를 보낼 수 없어요. |
| `joinChat` type 2 | 3 | `User ID not found: ...` (Nakama 기본) | 같음. 없는 사용자와 "상대가 나를 차단"을 구분하지 않습니다(차단 사실을 숨김) |
| `writeChatMessage` | 7 | `CHAT_TEXT_INVALID` | 메시지는 1~200자로 입력해 주세요. |
| `writeChatMessage` | 7 | `CHAT_RATE_LIMITED` | 메시지를 너무 빠르게 보냈어요. 잠시 후 다시 보내 주세요. |
| `writeChatMessage` (DM) | 7 | `CHAT_BLOCKED` | 이 사용자에게 메시지를 보낼 수 없어요. |
| `updateChatMessage` / `removeChatMessage` | 7 | `CHAT_EDIT_UNSUPPORTED` | (UI 없음) 수정·삭제는 지원하지 않습니다 |
| RPC | 16 | 로그인이 필요합니다. | 다시 로그인 |
| RPC | 3 | 잘못된 요청입니다. 등 | 요청 형식 오류 |

이 매핑은 `app/lib/direct-chat.ts`의 `directChatError()`에 이미 들어 있습니다.

### 서버 검사 규칙 (방 채팅 + DM 공통)
- content는 `{ "text": 문자열 }`이어야 합니다. 다른 필드는 서버가 버립니다.
- 제어문자는 공백으로 바꾸고 앞뒤 공백을 지운 뒤 1~200자(UTF-16 길이)여야 합니다. 포털 `cleanChatText`와 같은 규칙입니다.
- 한 사람이 5초에 5개까지 보낼 수 있습니다. **방 채팅과 DM을 합산합니다.**
- 욕설은 음식 이름으로 바꾸고, 바꾼 뒤 길이가 늘어나면 200자로 자릅니다. 포털 `safeChatText`와 같은 결과입니다.
- DM이면 양방향 차단을 메시지마다 검사합니다. Nakama 기본 동작은 join할 때 "상대가 나를 차단"만 봅니다.

## 호출 순서

포털에는 이미 `useDirectChats()` 컴포저블과 `app/plugins/direct-chats.client.ts`가 있습니다. 새 화면은 이 컴포저블을 쓰면 됩니다. 직접 부를 때의 순서는 아래와 같습니다.

1. 로그인 후 `sdk.listDirectChats()` (= RPC `list`)를 호출합니다. 목록을 그리고, `unread`가 true인 대화 수를 배지에 표시합니다.
2. `sdk.connectDirectChats({ onInbox, onClose })`로 DM 전용 소켓을 엽니다. 알림 130/-1이나 DM 메시지가 오면 `onInbox`가 불리니, 그때 `list`를 다시 호출합니다.
3. 대화를 열 때는 `connection.open(peer, onMessage)`을 씁니다. 내부에서 `joinChat(peerId, 2, true, true)`과 `listChannelMessages(30)`을 호출하고, 그 결과가 `history`(오래된 것부터)입니다.
4. 대화를 보고 있으면 `sdk.readDirectChat(peerId, 마지막메시지id)`를 호출하고, 이어서 `list`를 새로 받습니다.
5. 보낼 때는 `thread.send(text)`를 씁니다. 실패하면 `directChatError(error)` 문구를 보여 주고 입력은 그대로 둡니다.
6. 이전 메시지는 `thread.older()`로 받습니다(cursor). 닫을 때는 `thread.leave()`, 로그아웃하면 소켓이 함께 닫힙니다.

```ts
const sdk = useNuxtApp().$playhub.client()   // direct-chats.client.ts와 같은 방식
const conversations = await sdk.listDirectChats()
const badge = conversations.filter(c => c.unread).length

const connection = await sdk.connectDirectChats({
  onInbox: async () => { conversations.splice(0, Infinity, ...await sdk.listDirectChats()) },
  onClose: () => { /* 재연결 */ },
})
const thread = await connection.open({ userId: peer.userId, displayName: peer.displayName }, message => {
  messages.push(message)
  void sdk.readDirectChat(peer.userId, message.id)   // 창이 열려 있으면 바로 읽음
})
messages.push(...thread.history)
const last = thread.history.at(-1)
if (last) await sdk.readDirectChat(peer.userId, last.id)

try { await thread.send(text) }
catch (error) { showError(directChatError(error)) }
```

## 게스트 차단 UI를 만들 때

서버는 게스트의 차단 관련 호출을 허용합니다. 다만 `app/lib/friends.ts`는 아직 게스트에게 막혀 있으니, ⋮ 메뉴에 차단을 넣을 때 아래 Nakama 기본 API를 바로 쓰거나 friends.ts에 게스트 경로를 추가해야 합니다.

| 동작 | 호출 | 게스트 |
|---|---|---|
| 차단 | `client.blockFriends(session, [userId])` | 허용 |
| 차단 해제 | `client.deleteFriends(session, [userId])` | 허용 |
| 차단 목록 | `client.listFriends(session, 3, 100, cursor)` | 허용 (state 3만) |
| 친구 목록·신청 | `listFriends(state 0~2)`, `addFriends` | Google 연결 필요 (code 7) |

차단하면 상대의 새 DM join은 Nakama가 거절하고, 이미 열린 채널에서 보내는 메시지는 서버가 `CHAT_BLOCKED`로 거절합니다. 이전 기록과 목록 항목은 남습니다.

## 배포 상태

로컬 서버에서 검증을 마쳤고, PR 머지 후 연호님이 eq-mini에 배포합니다. 배포 시점은 PR에서 알립니다. 배포 순서는 서버 먼저, 포털 나중입니다.
