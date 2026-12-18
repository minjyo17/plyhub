// 대기실(로비). 서버(연호님 로비 SDK)가 사람·팀·준비·방장·시작을 관리한다.
// 게임은 SDK의 Lobby를 그대로 쓰고, 여기에는 화면에서 쓰는 작은 도우미만 둔다.
import type { Lobby, LobbyPlayer, LobbyState, Player, StartInfo } from '@playhub/game-sdk';

export type { Lobby, LobbyPlayer, LobbyState, StartInfo };
export type Sender = Player;

/** 보여 줄 이름: 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 줄인다 (포털 채팅과 같은 규칙) */
export function niceName(name: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(name.trim())?.[1];
  return guest ? `게스트 ${guest.toLowerCase()}` : name.trim() || '친구';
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
