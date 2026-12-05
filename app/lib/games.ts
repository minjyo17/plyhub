// Platform-owned registry. Only playable, registered games appear in the catalogue.
// urlKey: nuxt.config.ts runtimeConfig.public에서 게임 실행 주소를 읽는 키
// frameHeight: 게임이 높이를 알려주기 전까지 쓰는 iframe 기본 높이(px)
export const games = [{
  id: 'snake', multiplayer: false, maxPlayers: 1, title: 'Snake Garden', subtitle: '한 입 더. 조금 더 길게.',
  description: '먹이를 모으고, 벽을 피하고, 최고 기록에 도전하세요.',
  genre: '아케이드', tags: ['아케이드', '싱글 플레이'],
  controls: '방향키 · WASD · 화면 방향 버튼',
  controlsNote: 'Space로 일시정지 · 탭을 벗어나면 자동 정지',
  aboutTitle: '작은 정원에서, 더 큰 기록으로.',
  about: '작은 정원에서 시작하는 스네이크 게임입니다. 먹이를 먹을수록 몸이 길어지고 움직임이 빨라집니다. 벽과 내 몸을 피하며 정원을 자유롭게 누벼보세요.',
  rules: ['먹이를 먹을 때마다 10점을 얻어요.', '벽이나 내 몸에 닿으면 한 판이 끝나요.', '가장 높은 점수가 랭킹에 남아요.'],
  urlKey: 'snakeGameUrl', frameHeight: 870,
}, {
  id: 'cosmic-merge', multiplayer: false, maxPlayers: 1, title: '코스믹 머지', subtitle: '별가루에서 블랙홀까지.',
  description: '같은 천체 두 개를 밀어 붙이면 한 단계 큰 천체가 돼요.',
  genre: '퍼즐', tags: ['퍼즐', '싱글 플레이'],
  controls: '방향키 · WASD · 스와이프',
  controlsNote: '한 번 밀면 모든 천체가 같은 방향으로 움직여요',
  aboutTitle: '작은 별가루가 은하가 될 때까지.',
  about: '4×4 우주에서 같은 천체를 합쳐 더 큰 천체로 키우는 퍼즐입니다. 별가루가 운석이 되고, 행성과 항성을 지나 블랙홀까지 진화합니다. 칸이 가득 차서 더 움직일 수 없으면 한 판이 끝나요.',
  rules: ['같은 천체 두 개가 부딪히면 한 단계 큰 천체가 돼요.', '큰 천체를 만들수록 점수를 많이 얻어요.', '더 이상 움직일 수 없으면 끝. 최고 점수가 랭킹에 남아요.'],
  urlKey: 'cosmicMergeGameUrl', frameHeight: 820,
}, {
  id: 'mungtari', multiplayer: true, maxPlayers: 2, title: '멍타리 대전', subtitle: '울타리 너머, 뼈다귀 한 방.',
  description: '바람을 읽고 힘을 조절해서 옆집 강아지 보리를 먼저 쓰러뜨리세요.',
  genre: '턴제 대전', tags: ['턴제', '대전', '봇 대전'],
  controls: '마우스 조준 · 꾹 눌러 힘 모으기 · 떼면 발사',
  controlsNote: '게이지를 끝까지 채우면 맵 밖으로 날아가요',
  aboutTitle: '바람은 매 턴 바뀌어요.',
  about: '이웃집 강아지 콩이와 보리가 울타리를 사이에 두고 뼈다귀를 던집니다. 매 턴 바뀌는 바람을 계산해 각도와 힘을 정하고, 더블 뼈다귀·왕뼈다귀 같은 아이템으로 승부를 뒤집어 보세요.',
  rules: ['직격 25, 머리 명중 35, 근처에 떨어지면 10 데미지.', '보리의 HP를 먼저 0으로 만들면 승리해요.', '이기면 남은 HP·빨리 이긴 정도·난이도로 점수가 매겨져요.'],
  urlKey: 'mungtariGameUrl', frameHeight: 760,
}, {
  id: 'yacht', multiplayer: true, maxPlayers: 4, title: '행운의 주사위', subtitle: '조금의 운, 그리고 당신의 선택.',
  description: '다섯 개의 주사위로 친구들과 운과 전략을 겨뤄보세요.',
  genre: '주사위 전략', tags: ['2~4인 대전', '턴제', '혼자 연습'],
  controls: '주사위 클릭으로 보관 · 점수표 선택 후 기록',
  controlsNote: '턴당 최대 3회 굴리기 · 제한 시간 90초',
  aboutTitle: '좋은 눈은 남기고, 나머지는 행운에.',
  about: '최대 네 명이 번갈아 주사위를 굴리는 개인전입니다. 주사위를 보관하고 다시 굴리며 13개 항목을 채우세요. 주사위와 점수는 서버가 관리하고, 완주한 기록은 랭킹에 남습니다.',
  rules: ['턴마다 주사위를 최대 세 번 굴리고, 빈 점수 항목 하나에 기록해요.', '상단 점수 63점 이상이면 보너스 35점. 가장 높은 총점이 승리해요.', '완주한 대전 기록만 랭킹에 저장돼요. 기권·미완주·혼자 연습은 제외돼요.'],
  urlKey: 'yachtGameUrl', frameHeight: 1800,
}, {
  // 지금은 나 + 컴퓨터 강아지들. 온라인 팀 대전이 붙으면 multiplayer: true로 바꾼다.
  id: 'bath-dodge', multiplayer: false, maxPlayers: 1, title: '목욕 싫어 멍!', subtitle: '물줄기 피해서, 친구 구하기.',
  description: '빨강 팀과 파랑 팀 강아지들이 목욕 도구 보스의 공격을 피해 끝까지 버텨요.',
  genre: '팀 피하기', tags: ['피하기', '팀전', '봇 대전'],
  controls: '방향키 · WASD 이동 · Space 대시 · 화면 끌기',
  controlsNote: '쓰러진 팀원 옆에 잠깐 서 있으면 다시 살아나요',
  aboutTitle: '목욕은 싫어, 친구는 좋아.',
  about: '호스, 비누, 샤워기, 드라이기가 차례로 강아지들을 씻기러 옵니다. 경고 표시를 보고 물줄기와 물방울을 피하고, 붙잡힌 팀원은 옆에 서서 구해 주세요. 4라운드 동안 더 많이 살아남은 팀이 이겨요.',
  rules: ['한 번 맞으면 목욕 당해서 쓰러져요.', '쓰러진 팀원 옆에 1.3초 서 있으면 살아나요.', '버틴 시간, 살려 준 횟수, 팀 승리로 점수가 매겨져요.'],
  urlKey: 'bathDodgeGameUrl', frameHeight: 820,
}, {
  // 혼자(랭킹) 또는 온라인 대전 2~4명 (로비 SDK). 대전 점수는 랭킹에 안 올린다.
  id: 'block-drop', multiplayer: true, maxPlayers: 4, title: '블록 드롭', subtitle: '꽉 찬 줄은 사라져요.',
  description: '떨어지는 블록을 돌리고 맞춰서 가로줄을 꽉 채워 지우세요. 친구와 방해줄 대전도 할 수 있어요.',
  genre: '블록 퍼즐', tags: ['퍼즐', '싱글 플레이', '친구 대전'],
  controls: '←→ 이동 · ↑/X 회전 · ↓ 내리기 · Space 바로 내리기 · 화면 버튼',
  controlsNote: 'P로 일시정지 · 탭을 벗어나면 자동 정지',
  aboutTitle: '한 줄 한 줄, 빈틈없이.',
  about: '일곱 가지 모양의 블록이 위에서 떨어집니다. 돌리고 옮겨서 가로줄을 빈틈없이 채우면 그 줄이 사라져요. 열 줄을 지울 때마다 레벨이 오르고 블록이 더 빨리 떨어집니다.',
  rules: ['한 번에 1·2·3·4줄을 지우면 100·300·500·800점에 레벨을 곱해요.', '직접 내린 칸만큼 보너스 점수를 받아요. 바로 내리기는 칸당 2점.', '블록이 꼭대기까지 쌓이면 끝. 최고 점수가 랭킹에 남아요.', '온라인 대전: 2줄 이상 지우면 상대에게 방해줄을 보내요. 끝까지 남는 사람이 이겨요.'],
  urlKey: 'blockDropGameUrl', frameHeight: 980,
}] as const
export type Game = (typeof games)[number]
export function findGame(id: unknown): Game | undefined {
  return games.find(game => game.id === id)
}
export function gameUrl(value: string, portalOrigin: string) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.origin === portalOrigin) throw new Error('게임은 포털과 다른 HTTP(S) 출처에서 실행해야 합니다.')
  return url
}
