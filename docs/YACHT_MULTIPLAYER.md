# 행운의 주사위 멀티플레이 v1

포털 통합까지 로컬 구현 완료. 운영 배포 전 검증 단계. 게임 코드는 `examples/games/yacht`, Nakama 런타임은 `infra/nakama/src/yacht.ts`, 포털 전송은 `app/lib/yacht-room.ts`, 정식 플레이 호스트는 `app/pages/play/[id].vue`, 개발 전용 호스트는 `app/pages/dev/yacht.vue`에 있다.

## 연결

게임은 `@playhub/game-sdk`만 의존한다. 포털이 현재 인증 세션으로 `playhub_yacht_room` RPC에 `{code, create}`를 전달한다. 서버가 6자리 코드를 authoritative match ID로 해석하며 게임에는 세션 토큰이나 실제 match ID를 전달하지 않는다.

- `create: true`: 코드 예약(CAS) 후 `playhub_yacht` 생성. 계정당 생성 간격 10초.
- `create: false` 또는 생략: 존재하는 방 조회. 없는 방을 자동 생성하지 않는다.
- 서버 전용 Storage의 코드 매핑은 사용자 직접 읽기/쓰기를 허용하지 않는다. 종료된 코드 매핑은 다음 생성 시 덮어쓸 수 있으며 진행 상태 저장용이 아니다.
- 동일 계정의 동시 입장은 거절. 시작 후 기존 참가자만 60초 안에 재접속 가능.

## 메시지

클라이언트 opcode 1, UTF-8 JSON 최대 1KB. 한 사용자당 tick당 최대 8개. 모든 변경 명령에 마지막 서버 `revision`을 포함한다. 서버가 상태 변경 시 revision을 증가시킨다. 오래된 요청은 거절한다.

| action | 추가 필드 | 동작 |
|---|---|---|
| `sync` | 없음 (revision 불필요) | 현재 상태 요청 |
| `ready` | `ready: boolean` | 대기실 준비/취소 |
| `start` | 없음 | 방장이 2~4명 전원 준비·접속 확인 후 시작 |
| `roll` | 없음 | 내 차례의 미보관 주사위 생성, 최대 3회 |
| `hold` | `index: 0..4`, `held: boolean` | 굴린 후 보관/해제 |
| `score` | `category: string` | 서버가 현재 주사위로 빈 항목 점수 계산 |
| `abandon` | 없음 | 진행 중 기권 |

서버 opcode 2: `{type:'state',state:{code,host,phase,revision,players,dice,held,rolls,turnUserId,deadline,serverTime,reason,rankingStatus}}`. players에는 공개 ID/이름, 연결/준비/기권 상태, 개인 scores/total, 재접속 기한이 포함된다. opcode 3은 `{type:'error',message}`다.
포털은 정확한 match ID와 서버 발신 메시지만 SDK에 전달한다. 로그아웃·사용자 변경 시 연결을 닫고 이후 메시지는 무시한다. 게임은 서버 상태를 그리며 변경 요청에 점수나 주사위를 첨부할 필요가 없다.

## 정책 및 수명

13개 항목, 상단 63점 이상 +35, 최고 375점. 서버와 단독 게임 점수식을 7,776가지 주사위 조합으로 비교한다. 90초 초과 시 첫 빈 항목 0점, 연속 2회 초과 시 기권. 정상 점수 기록 시 연속 초과 횟수를 초기화한다. 연결 끊김 60초 후 기권. 같은 최고 점수는 공동 승리이며 기권자는 우승 대상에서 제외한다.

빈 방 90초 / 대기실 15분 / 종료 상태 10분 / 전체 최대 2시간. 서버 재시작 시 진행 상태 복구 없음. 코드 매핑은 존재 여부를 확인하므로 오래된 매핑으로 새 방에 잘못 참여하지 않는다. 완주 결과는 `playhub_yacht_results`에 사용자별·match ID별로 저장하고 `playhub-yacht` 랭킹에 반영한다.

## 포털·초대 연결

`games.ts`의 `yacht`는 멀티플레이 게임이다. 홈/상세/플레이에 공통 등록 정보를 사용한다. 게임 주소는 `NUXT_PUBLIC_YACHT_GAME_URL`, 로컬 기본값은 3321이다. 운영 기본값은 빈 문자열이며 미설정 시 상세 버튼은 배포 준비 중으로 표시한다. 아직 없는 운영 주소를 localhost로 대신하지 않는다.

- 상세의 친구 초대 → `?inviteFriends=1` → SDK가 방 생성 → 서버 상태를 받은 포털이 친구 목록 표시.
- `room`/`createRoom` 파라미터로 입장/생성한다. 외부 숏링크 `/i/<token>`도 동일한 경로를 사용한다.
- match가 방장과 현재 소켓 세션을 `playhub_friend_rooms`에 등록한다. 초대 RPC는 `matchSignal`로 실제 대기 상태·정원을 조회한다. 클라이언트가 `setJoinable`로 변경할 수 없다.
- 방장만 초대 가능하다. 3명이 있어도 네 번째 친구를 초대할 수 있고, 만석·시작·종료 시 새 참가자는 거절한다.
- 기존 참가자는 원래 초대 URL로 재접속할 수 있다. 새 참가자의 만료 링크는 거절한다. 입장 직전에 code → match ID가 원래 초대와 일치하는지 다시 확인하므로 재사용된 코드에 잘못 연결하지 않는다.
- 멍타리의 기존 relay 초대 흐름은 유지한다. Google 연결 친구끼리만 내부 초대·같이하기가 가능하고, 외부 공유 링크는 게스트도 사용한다.

## 기록 저장 정책

`playhub-yacht`는 authoritative=true, DESCENDING, BEST 리더보드다. 클라이언트 직접 쓰기와 공개 SDK의 `submitScore('yacht',...)`는 거절한다. 정상 완주(13개 항목·기권 아님)한 참가자만 저장한다. 중도 종료 승리라도 미완주면 저장하지 않는다. 혼자 연습의 기록은 브라우저에만 남는다.

서버가 먼저 사용자·match별 결과 영수증을 저장하고 랭킹에 반영한 뒤 `ranked:true`로 확인한다. 성공한 영수증은 재처리하지 않는다. 랭킹 쓰기 직후 프로세스가 중단되면 재시도 시 BEST 점수는 유지되지만 쓰기 횟수 메타데이터는 증가할 수 있다. 저장 실패는 10초마다 방이 살아 있는 동안 재시도한다. 서버 재시작/방 만료 후 미확인 영수증의 자동 복구 작업은 아직 없으므로 운영 중 pending이 남으면 서버 담당자가 확인해야 한다.

서버 스냅샷의 `rankingStatus`는 none/pending/saved/ineligible이다. 포털은 실제 서버 발신의 저장 확인만 받고 랭킹을 새로 불러온다. 서버 저장소의 결과와 초대 메타데이터는 클라이언트 직접 읽기·쓰기를 허용하지 않는다.

## 배포 및 최종 확인

1. 서버 담당자: 최신 `infra/nakama`를 빌드·재배포한다. `playhub_yacht_room` RPC, `playhub_yacht` 매치 핸들러, 수정된 `playhub_invites`, `playhub-yacht` 리더보드가 포함되어야 한다.
2. Vercel 게임 프로젝트: 이 저장소의 `examples/games/yacht`를 루트로, Vite / `npm run build` / `dist`로 설정한다. 루트 밖 `packages/game-sdk`를 포함하도록 설정한다. 실제 받은 게임 도메인을 포털 `NUXT_PUBLIC_YACHT_GAME_URL`에 넣는다.
3. 포털을 다시 배포한다. Nakama URL/key와 Google 설정은 기존 운영 값을 유지한다. 게임은 포털 SDK만 사용하므로 게임 프로젝트에 Nakama 키를 넣지 않는다.
4. 두 Google 계정으로 친구 초대·수락, 게스트 외부 링크, 4명 정원·시작 후 거절, 재접속·기권, 완주 후 상세/플레이 랭킹을 확인한다.

현재는 로컬 서버만 재빌드했다. 운영 서버·게임·포털 배포와 푸시는 실행하지 않았다.
