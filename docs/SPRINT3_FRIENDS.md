# 스프린트 3 — 친구 기능과 팀 연동

## 확정 정책

- 친구 기능은 Google 연결 계정 전용이다. 게스트가 Google을 연결하면 같은 userId와 기록으로 사용할 수 있다.
- 신청하는 사람과 받는 사람 모두 Google 연결 계정이어야 한다.
- 공개 닉네임으로 표시하고, 요청에는 변경되지 않는 userId를 사용한다. Google 이름·이메일은 공유하지 않는다.
- 친구 신청·수락은 Nakama addFriends, 거절·취소는 deleteFriends, 목록은 listFriends를 사용한다.
- 상태는 0 친구, 1 보낸 신청, 2 받은 신청, 3 차단이다. 받은 신청에 addFriends를 호출하면 수락된다.

## 이번 구현

- [x] 공통 헤더의 친구 창, Google 연결 안내
- [x] 친구 목록 / 받은 신청 / 보낸 신청, 커서 기반 더 보기
- [x] 랭킹의 닉네임 클릭 → 사용자 확인 → 친구 신청
- [x] 받은 신청 수락·거절, 보낸 신청 취소
- [x] 본인·이미 친구·신청 중·차단 상태 구분
- [x] 로그아웃 또는 사용자 변경 시 화면 초기화, 늦은 응답 무시
- [x] Nakama before hook에서 Google 연결 여부와 신청 대상 검사
- [x] 친구 온라인 상태·플레이 중인 게임 구독
- [ ] 로비 참여자 클릭 연결, 친구 같이하기
- [x] 전체 채널 접속자 수 (userId 중복 제거)
- [ ] 운영 서버 모듈 배포 후 실제 Google 계정 두 개로 확인

목록은 창을 열 때, 분류를 바꿀 때, 동작 후, 새로고침 버튼으로 조회한다. 2단계에서 관계 알림 및 15초 간격 확인을 추가했다. 친구 창이 열려 있으면 관계 변경 시 다시 조회한다. 로그인 저장 방식은 기존 탭 단위 sessionStorage를 유지한다.

## Derek에게 공유할 연결 지점

포털 Vue 컴포넌트에서는 다음 공통 동작을 사용한다.

```ts
const { openFriends } = useFriends()
openFriends({ userId: participant.userId, displayName: participant.displayName })
```

친구 창은 포털이 한 번만 렌더링한다. 게임 iframe에서는 이 composable을 직접 사용할 수 없다. 게임 안 참여자 클릭이 필요한 경우 별도 브리지 이벤트를 합의해 연결한다. 게임에 Nakama 세션을 전달하지 않는다.

2단계 접속자 기능은 playhub 채널에 visible presence로 참여한다. 로비 채널은 room:방ID를 제안한다. 현재 채팅 구현은 게임별 키를 사용하므로 공통 채널 전환은 Derek과 별도로 통합한다. 채널 접속자 수는 userId로 중복 제거하며, 친구 상태만 셀 경우 '온라인 친구 수'로 표기한다.

## 연호님에게 공유할 서버 변경

infra/nakama/src/friends.ts와 main.ts의 친구 before hook 등록을 함께 배포해야 한다. tsconfig.json에 새 파일을 추가했다. 프런트엔드 배포만으로 API 제한이 적용되지 않는다.

- listFriends / listFriendsOfFriends / addFriends / deleteFriends / blockFriends는 Google 연결 계정만 허용.
- addFriends는 IDs·usernames 모두 대상의 Google 연결 여부와 본인 여부를 검사.
- provider 친구 가져오기(Facebook/Steam)는 이 제품에서 지원하지 않도록 차단.
- 로컬: npm run backend:up으로 Nakama 이미지를 다시 빌드·실행. 기존 DB 볼륨은 유지.
- 운영: 기존 eq-mini 배포 절차대로 모듈을 빌드·교체하고 Nakama 재시작. 비밀값이나 DB 초기화는 필요하지 않음.

## 다음 통합 규격 제안 (아직 구현 전)

- 상태: { game: string | null, room: string | null }. 포털은 둘 다 null, 혼자 게임은 room null.
- 같이하기: /play/게임ID?room=방ID. 서버가 시작 여부·정원을 검사하며 실패 시 안내.
- 요트 게임 ID yacht, 온라인 2~4인 개인전. 최소 인원과 전원 준비 충족 후 방장이 시작.
- 요트 전용 게임 로직은 지호가 작성하고 공통 로비 SDK와 연결. 서버가 주사위·차례·점수를 확정하는 방향.
- 새 게임 멀티 전에 혼자·봇 게임과 랭킹을 완성. 점수 규칙은 구현 시작 때 별도 고정.

## 확인 순서

1. 게스트로 친구 창을 열면 Google 연결 안내가 나오는지 확인.
2. Google 계정 A로 랭킹의 B를 눌러 신청. 보낸 신청에 B가 표시되는지 확인.
3. B에서 받은 신청 새로고침 → 수락. 양쪽 친구 목록 새로고침 후 서로 표시되는지 확인.
4. 별도 계정으로 거절·취소, 본인 클릭 방지, 게스트 대상 신청 거절 확인.
5. 요청 중 로그아웃·창 닫기·다른 계정 로그인 시 이전 응답이 새 화면에 반영되지 않는지 확인.
6. 목록 오류와 재시도, 100건 이후 더 보기, 모바일 화면 확인.

서버에서 Google ID를 강제로 넣어 만든 테스트 계정은 실제 Google 인증 성공을 검증하지 않는다. 운영 인증의 최종 확인은 실제 Google 계정으로 수행한다.

## 접속자 기능과 채팅 통합 시 주의

- 포털은 app/plugins/presence.client.ts에서 인증 사용자당 탭별 소켓 하나를 관리한다. 상태 업데이트와 playhub 채널 참여는 이 소켓에서 담당한다.
- Derek의 채팅 구현이 같은 채널에 별도 소켓으로 참여해도 인원 수는 userId로 합쳐진다. 나중에 소켓을 공유할 경우 이벤트 핸들러를 덮어쓰지 않도록 통합해야 한다.
- usePresence()로 players, relationships, statuses, connected를 조회할 수 있다. 게임/로비 화면에서 별도 접속자 소켓을 만들 필요는 없다.
- 공개 계정 정보는 userId·공개 닉네임·Google 연결 여부만 화면 상태에 남긴다.
- 조회에 실패하면 친구가 아닌 것으로 간주하지 않고 신청 버튼을 제한한다.
- 2단계의 activity.room은 항상 null이다. URL 쿼리만 보고 실제 입장을 했다고 알리지 않는다. 3단계에서 로비 SDK의 확인된 입장·퇴장 이벤트로 연결한다.
