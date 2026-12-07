// 대기실(로비). 서버(연호님 로비 SDK)가 사람·팀·준비·방장·시작을 관리한다.
// 게임은 SDK의 Lobby를 그대로 쓰고, 여기에는 화면에서 쓰는 작은 도우미만 둔다.
import type { Lobby, LobbyPlayer, LobbyState, Player, StartInfo } from '@playhub/game-sdk';

export type { Lobby, LobbyPlayer, LobbyState, StartInfo };
export type Sender = Player;

/** 서버와 같은 시작 조건 (버튼을 미리 끄고 이유를 보여 주는 용도. 서버가 다시 확인한다) */
export function startProblem(s: LobbyState): string | null {
  if (s.players.length < 2) return '친구가 1명 이상 들어와야 시작할 수 있어요.';
  if (s.players.some((p) => !p.ready)) return '모두 준비해야 시작할 수 있어요.';
  if (s.teamsMustBeFilled) for (let t = 0; t < s.teams; t++) if (!s.players.some((p) => p.team === t)) return '팀마다 1명 이상 있어야 해요.';
  return null;
}

/** 보여 줄 이름: 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 줄인다 (포털 채팅과 같은 규칙) */
export function niceName(name: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(name.trim())?.[1];
  return guest ? `게스트 ${guest.toLowerCase()}` : name.trim() || '친구';
}

/** 방 이름: 적은 이름(앞뒤 공백·줄바꿈 정리, 20자까지). 비우면 "내 이름의 방" */
export function roomTitle(typed: string, myName: string): string {
  const t = typed.replace(/\s+/g, ' ').trim().slice(0, 20);
  return t || `${niceName(myName)}의 방`.slice(0, 40);
}

/** 게임 타입: 정원 4 → "2:2", 6 → "3:3" */
export function roomType(max: number): string {
  const side = Math.floor(max / 2);
  return `${side}:${side}`;
}

const ERRORS: Record<string, string> = {
  NO_ROOM: '그 코드의 방을 찾지 못했어요.',
  ROOM_FULL: '방이 꽉 찼어요.',
  ROOM_STARTED: '이미 시작한 방이에요.',
  NOT_HOST: '방장만 할 수 있어요.',
  NOT_READY: '아직 시작할 수 없어요.',
  RATE_LIMITED: '조금 뒤에 다시 해 주세요.',
  BUSY: '이미 다른 방에 들어가 있어요.',
  TIMEOUT: '응답이 늦어요. 연결을 확인해 주세요.',
};
/** SDK 오류(code)를 화면 문구로 */
export function lobbyErrorText(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  return (code && ERRORS[code]) || '연결을 확인해 주세요.';
}
