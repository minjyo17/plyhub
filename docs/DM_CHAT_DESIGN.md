# 포털 채팅 목록 · 1:1 채팅 백엔드 설계 (스프린트 4 #7)

상태: **결정 완료, 구현 반영.** 프런트용 API 문서는 [DM_CHAT_FRONTEND.md](DM_CHAT_FRONTEND.md)에 있습니다.

1:1 채팅의 기본 구현은 지호님이 main에 먼저 넣었습니다(`66e42f5`, `infra/nakama/src/direct-chat.ts`, [SPRINT4_DIRECT_CHAT.md](SPRINT4_DIRECT_CHAT.md)). 이 문서는 그 구현을 기준으로, 석기님 요청서의 "정할 것"과 연호님 결정, 그리고 이번에 보강한 서버 규칙을 정리합니다.

근거로 삼은 것은 Nakama **v3.37.0** 서버 소스(`server/pipeline.go`, `pipeline_channel.go`, `core_channel.go`, `core_user.go`, `core_notification.go`, `runtime_javascript*.go`)와 로컬 Nakama 3.37에서 두 사용자로 확인한 결과입니다.

## 1. Nakama 3.37 실제 동작

| 질문 | 3.37 동작 | 근거 |
|---|---|---|
| direct 채널(type 2) join 때 상대가 온라인이어야 하나 | **아니다.** 상대 계정이 있고 상대가 나를 차단하지 않았으면 join된다 | `BuildChannelId` → `UserExistsAndDoesNotBlock(target, me)` |
| 자기 자신과 join | **막지 않는다.** `4.<me>.<me>.` 채널이 생긴다(로컬에서 재현) | `BuildChannelId`에 self 검사 없음 |
| 없는 사용자 / 나를 차단한 사람과 join | 둘 다 socket error `code 3`, `"User ID not found: Invalid channel target"`. 차단 사실을 숨긴다 | 같은 함수, 로컬 확인 |
| 내가 차단한 사람 | join과 전송을 **허용**한다. 차단 검사는 join 때 "상대가 나를 차단"만 하므로, 이미 채널에 있던 사람은 차단 뒤에도 보낼 수 있다 | `channelMessageSend`에 차단 검사 없음 |
| 기본 DM 알림 | code **`-1`**, persistent, `"<username> wants to chat"`. 메시지마다가 아니라 **join할 때**, 그리고 상대가 그 채널에 (보이는 상태로) 없을 때만 나간다. 끌 수 없다 | `pipeline_channel.go channelJoin` |
| 기록 읽기 | `listChannelMessages`는 join 없이 된다. DM은 두 참여자만 읽을 수 있다. TTL이 없어 영구 보관된다 | `ChannelMessagesList` |
| 기록 저장 여부 | 보낸 사람이 join할 때 준 `persistence` 값으로 정해진다 | `channelMessageSend` |
| RtBefore 훅 오류의 모양 | 세션은 유지되고, socket error의 **code는 항상 `7`**(RUNTIME_FUNCTION_EXCEPTION)이다. message에는 던진 오류의 message가 그대로 간다. 던진 code는 버려진다(로컬에서 확인) | `pipeline.go` |
| RtBefore에서 envelope 수정 | 가능하다. 수정한 envelope이 처리되고, RtAfter의 input도 수정본이다 | `pipeline.go` (`in = hookResult`) |
| DM 상대 userId 얻기 | 채널 ID가 `4.<작은 id>.<큰 id>.` 형식이라, 둘 중 내가 아닌 쪽이 상대다 | `StreamToChannelId` |
| 차단 관계 확인 | `friendsList(userId, limit, 3)`로 차단 목록(state 3)을 읽는다. 양방향이면 두 번 읽는다 | `user_edge.state = 3` |

## 2. 정할 것 1~5 결론

| # | 결론 | 이유 |
|---|---|---|
| 1 | 게스트를 포함해 누구나 1:1을 할 수 있다. 막는 것은 자기 자신과 양방향 차단뿐 | #8 ⋮ 메뉴가 게스트에게도 "채팅하기"를 보여 준다. 없는 사용자와 나를 차단한 사람은 Nakama가 막는다 |
| 2 | 게스트도 차단, 차단 해제, 차단 목록(state 3)을 쓸 수 있다. 친구 신청과 수락은 Google 전용으로 둔다 | 누구나 DM을 받을 수 있으면 누구나 막을 수도 있어야 한다. Nakama 차단을 쓰면 join 거절이 기본으로 따라온다. 게스트는 친구 관계(state 0~2)가 생길 수 없으니 영향은 차단에만 미친다 |
| 3 | 영구 보관, 처음 30개. DM join은 서버가 `persistence=true`로 강제한다 | Nakama 기본 동작이고, 정리 작업이 필요할 만큼 양이 많지 않다 |
| 4 | 게임 방 채팅은 목록에 넣지 않는다. 대신 서버 검사는 방 채팅에도 적용한다 | 방 채널은 방이 끝나면 의미가 없고, 사람이 많아 안 읽음이 맞지 않는다 |
| 5 | 기존 알림 code 130(수신함 새로고침 신호)을 쓴다 | 지호님 구현과 프런트가 이미 이 방식이다. `-1`은 join할 때만 나가서 메시지 알림으로 쓸 수 없다 |
| + | 욕설은 거절하지 않고 음식 이름으로 바꿔 저장한다 | 포털, SDK, 닉네임, 방 제목이 모두 "바꾸기" 규칙이다 |

## 3. 서버 구성

### 기존 (지호님 구현)
- RPC `playhub_direct_chats`
  - `list`: 내 수신함 인덱스를 읽고, 대화마다 Nakama 기록에서 마지막 메시지를 가져와 `unread`를 계산한다.
  - `read`: 내가 본 마지막 메시지 id가 실제 마지막 메시지일 때만 읽음으로 저장한다.
- RtBefore `ChannelJoin`: type 2면 `persistence=true`로 바꾼다.
- RtBefore `ChannelMessageSend`: DM에만 1~200자, 5초 5개, 양방향 차단 검사를 했다.
- RtAfter `ChannelMessageSend`: 두 사람의 수신함 인덱스에 쓰고, 두 사람에게 알림 130을 보낸다.
- storage(전부 서버 전용, 권한 0): `playhub_direct_chats`(key=상대, `{channel}`), `playhub_direct_reads`(key=상대, `{messageId}`), `playhub_direct_rate`(key=`send`, `{at, count}`).

### 이번 보강
| 항목 | 변경 | 파일 |
|---|---|---|
| (a) 욕설 | 방 채팅과 DM 모두 서버가 음식 이름으로 바꾸고 200자로 자른 뒤 content를 `{text}`로 다시 쓴다(다른 필드는 버림) | `profanity.ts`(game-sdk 필터의 ES5 복사본), `direct-chat.ts` |
| (b) 자기 자신 | DM join 대상이 나면 `CHAT_SELF`로 거절 | `direct-chat.ts` |
| (c) 게스트 차단 | `BlockFriends`와 `DeleteFriends` 훅을 없애 누구나 쓰게 하고, `ListFriends`는 state 3이면 Google을 요구하지 않음. 친구의 친구 목록은 Google 전용 | `friends.ts`, `main.ts` |
| (d) 수정·삭제 | `ChannelMessageUpdate`와 `ChannelMessageRemove`를 `CHAT_EDIT_UNSUPPORTED`로 거절. 수정으로 길이·욕설 검사를 피할 수 있었다 | `direct-chat.ts`, `main.ts` |
| (e) 오류 구분 | 서버 거절 message를 기계용 문자열(`CHAT_*`)로 바꾸고, 프런트 `directChatError()`가 message로 구분하게 했다. 전에는 code가 항상 7로 와서 도배·길이 오류도 "보낼 수 없어요"로 보였다. join 거절(code 3)도 "1~200자"로 보이던 문제를 같이 고쳤다 | `direct-chat.ts`, `app/lib/direct-chat.ts` |
| (f) 방 채팅 검사 | 1~200자, 도배 방지(DM과 합산 5초 5개), 욕설 치환을 방 채팅에도 적용 | `direct-chat.ts` |

서버 욕설 목록은 `packages/game-sdk/index.js`가 원본입니다. `tests/profanity.test.mjs`가 두 단어 목록과 결과가 같은지 확인하므로, 단어를 바꾸면 두 파일을 같이 고쳐야 합니다.

### 오류 message 목록
| 경로 | code | message |
|---|---|---|
| joinChat type 2 | 7 | `CHAT_SELF` |
| joinChat type 2 | 3 | `User ID not found: ...` (Nakama 기본, 없는 사용자 또는 상대가 나를 차단) |
| writeChatMessage | 7 | `CHAT_TEXT_INVALID`, `CHAT_RATE_LIMITED`, `CHAT_BLOCKED` |
| update/removeChatMessage | 7 | `CHAT_EDIT_UNSUPPORTED` |
| RPC | 16 / 3 | 기존 한국어 문장 그대로 |

## 4. 처음 설계안에서 바꾼 점

1단계 설계안은 지호님 구현이 main에 들어온 것을 모른 채 쓴 것이었습니다. 연호님과 상의해 기존 API를 유지하기로 했습니다.

| 처음 설계안 | 최종 | 이유 |
|---|---|---|
| 새 RPC `playhub_chats`(`op: list/read`) | 기존 `playhub_direct_chats`(`action: list/read`) | 프런트가 이미 이 API로 만들어져 있다 |
| 알림 code 102, 메시지 앞부분 포함 | 기존 130, 본문 없는 새로고침 신호 | 같은 이유. 본문을 알림에 싣지 않는 편이 노출도 적다 |
| unread 숫자 + 버전 조건 쓰기 | 기존 대화별 `unread` boolean (마지막 메시지 id와 읽음 id 비교) | 카운터가 없어 경쟁 상태가 생기지 않는다. 배지는 안 읽은 대화 수 |
| 도배 방지를 `nk.localcache`에 저장 | 기존 storage(`playhub_direct_rate`) 유지 | 이미 동작하고 있다. 메시지마다 DB 쓰기가 한 번 늘지만 지금 규모에서는 문제없다 |
| 목록 이름 `display_name` | `username` | display_name에는 Google 실명이 들어간다 |

## 5. 알려진 한계

- `list`는 대화마다 계정, 마지막 메시지, 읽음을 따로 조회한다(대화 N개면 3N번). `ponytail:` 대화가 수백 개로 늘면 인덱스 행에 마지막 메시지를 함께 저장하는 방식으로 바꾼다.
- 도배 방지 storage 쓰기는 버전 조건 쓰기라서, 같은 사용자가 두 탭에서 같은 순간에 보내면 한쪽이 Nakama 오류(code 7, `CHAT_*`가 아닌 message)로 거절될 수 있다. 화면에는 "연결하지 못했어요"가 뜬다.
- 방 채팅과 DM이 도배 한도를 공유한다. 게임 브리지의 자체 한도(채팅마다 5초 5개)에 걸리지 않았는데 서버에서 거절되면 게임에는 `BACKEND_UNAVAILABLE`로 보인다.
- `-1` 알림은 persistent라 상대가 없을 때 DM을 열 때마다 상대 알림함에 쌓인다. 프런트는 새로고침 신호로만 쓴다.
- 게스트 차단 UI는 아직 없다(#8 담당). `app/lib/friends.ts`는 여전히 게스트를 막는다.

## 6. 검증

- 단위 테스트(`tests/direct-chat.test.mjs`, `friends.test.mjs`, `profanity.test.mjs`): self join 거절, persistence 강제, 수정 거절, 방 채팅과 DM 텍스트 검사, 욕설 치환과 200자 자르기, 서버와 SDK 필터 일치, 게스트 차단 목록 허용과 친구 목록 거절, 오류 message 매핑.
- 로컬 Nakama 3.37에서 두 게스트로 확인: 수신함, 알림 130 한 번, 읽음, 201자, 욕설 치환, 5초 6번째 거절, self join, 수정·삭제 거절, 방 채팅 검사, 게스트 차단·해제와 차단 중 양방향 거절, 컨테이너 재시작 뒤 목록과 기록 유지. 브라우저 두 개(127.0.0.1:3317 / localhost:3317)에서 전송, 배지, 읽음, 도배 오류 문구도 확인했다.

## 7. 배포

DB 마이그레이션은 없습니다. 서버를 먼저 배포하고 포털을 나중에 배포합니다.
1. `cd infra/nakama && npm ci && npm run build`
2. `scp build/index.js younho9s-eq-mini:~/services/plyhub-nakama/modules/index.js`
3. eq-mini에서 `systemctl --user restart plyhub-nakama.service`
4. 포털 배포(Vercel)
