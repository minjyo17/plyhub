# 행운의 주사위 멀티플레이 v1

현재 로컬 개발 단계. 게임 코드는 `examples/games/yacht`, Nakama 런타임은 `infra/nakama/src/yacht.ts`, 포털 전송은 `app/lib/yacht-room.ts`, 개발 호스트는 `app/pages/dev/yacht.vue`에 있다.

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

서버 opcode 2: `{type:'state',state:{code,host,phase,revision,players,dice,held,rolls,turnUserId,deadline,serverTime,reason}}`. players에는 공개 ID/이름, 연결/준비/기권 상태, 개인 scores/total, 재접속 기한이 포함된다. opcode 3은 `{type:'error',message}`다.
포털은 정확한 match ID와 서버 발신 메시지만 SDK에 전달한다. 로그아웃·사용자 변경 시 연결을 닫고 이후 메시지는 무시한다. 게임은 서버 상태를 그리며 변경 요청에 점수나 주사위를 첨부할 필요가 없다.

## 정책 및 수명

13개 항목, 상단 63점 이상 +35, 최고 375점. 서버와 단독 게임 점수식을 7,776가지 주사위 조합으로 비교한다. 90초 초과 시 첫 빈 항목 0점, 연속 2회 초과 시 기권. 정상 점수 기록 시 연속 초과 횟수를 초기화한다. 연결 끊김 60초 후 기권. 같은 최고 점수는 공동 승리이며 기권자는 우승 대상에서 제외한다.

빈 방 90초 / 대기실 15분 / 종료 상태 10분 / 전체 최대 2시간. 서버 재시작 시 진행 상태 복구 없음. 코드 매핑은 존재 여부를 확인하므로 오래된 매핑으로 새 방에 잘못 참여하지 않는다. 지속 저장된 결과나 랭킹은 아직 없다.

## 다음 단계

1. 포털 게임 카탈로그·상세·플레이 페이지에 yacht 등록, 개발용 호스트의 SDK 연결을 정식 플레이 경로로 연결.
2. 기존 초대 RPC·게임 허용 목록에 4인 authoritative 방을 연결. 기존 멍타리용 relay 경로로 방을 만들면 안 된다.
3. 시작/만석/종료 시 초대 가능 상태를 서버에서 검증하고 숏링크·친구 초대로 입장.
4. 최종 결과의 서버 저장·중복 방지·랭킹 정책 결정 후 연결.
5. 서로 다른 브라우저 수동 대전 검증 후 포털·게임·Nakama 배포. 지금 운영 배포는 하지 않는다.
