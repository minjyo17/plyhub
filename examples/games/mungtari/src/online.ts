// 친구 대전(로비 SDK 1:1)에서 주고받는 메시지. 화면 코드 없이 규칙만 둔다.
// 강아지는 대기실 팀으로 정한다 (팀 0 콩이, 팀 1 보리). 이름은 각자 정해서 시작할 때 보낸다.
// 판정은 시작할 때 방장이었던 쪽만 한다: 방장이 applyAction으로 계산한 결과(result)를 보내면 게스트는 그대로 따른다.
import { ITEM_IDS, RULES, type Action, type ItemId, type MatchState, type Side } from './sim.ts';

export type Names = Record<Side, string>;
export type Msg =
  | { t: 'name'; name: string } // 서로: 판이 시작되면 내가 정한 강아지 이름
  | { t: 'aim'; angle: number; power: number; item: ItemId | null } // 조준 중계 (보여주기용)
  | { t: 'throw'; turn: number; action: Action } // 게스트 → 방장: 내 수
  | { t: 'result'; turn: number; action: Action; state: MatchState } // 방장 → 게스트: 판정 결과
  | { t: 'emote'; e: Emote }; // 서로: 이모트 (보여주기만, 판정과 무관)

// 친구 대전 이모트. 정해진 목록만 주고받는다.
export const EMOTES = ['👍', '👎', '😂', '😜', '🤪', '😡', '😭', '🔥'] as const;
export type Emote = (typeof EMOTES)[number];

// 방 코드는 서버(로비 SDK)가 만든다: 영문 대문자·숫자 6자리
export const CODE_LENGTH = 6;

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

// 강아지 이름: 앞뒤 공백·제어문자를 빼고 최대 NAME_MAX글자. 비우면 기본 이름(콩이·보리)을 쓴다.
export const NAME_MAX = 6;
export function cleanName(raw: string): string {
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, NAME_MAX).join('');
}

// 화면에 쓸 강아지 이름: 욕설은 음식 이름으로 바꾸고 다시 NAME_MAX글자로 자른다.
// 받은 메시지 검사(isName)는 cleanName만 본다. 상대가 예전 버전이어도 메시지를 버리지 않게.
export function safeName(raw: string): string {
  return cleanName(profanityFilter(cleanName(raw)));
}

// 욕설 필터는 포털이 내려주는 SDK(filterProfanity)를 쓴다. 받기 전(연습 모드)에는 그대로 둔다.
let profanityFilter: (text: string) => string = (text) => text;
export function useProfanityFilter(filter: (text: string) => string) {
  profanityFilter = filter;
}

// ── 받은 메시지 검사. 상대 게임이 보낸 값이라 모양을 확인하고 쓴다 ──
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && isNum(v, lo, hi);
const isSide = (v: unknown): v is Side => v === 'left' || v === 'right';
const isItem = (v: unknown): v is ItemId => ITEM_IDS.includes(v as ItemId);
const isName = (v: unknown): v is string => typeof v === 'string' && cleanName(v) === v;
const isItemOrNull = (v: unknown): v is ItemId | null => v === null || isItem(v);

function isAction(v: unknown): v is Action {
  if (!isObj(v)) return false;
  if (v.kind === 'skip') return true;
  return v.kind === 'throw' && isNum(v.angle, 0, 90) && isNum(v.power, 0, 1) && isItemOrNull(v.item);
}

function isState(v: unknown): v is MatchState {
  if (!isObj(v) || !isObj(v.hp) || !isObj(v.items)) return false;
  const items = v.items;
  return (
    isInt(v.seed, 0, 0xffffffff) &&
    isInt(v.turn, 0, RULES.MAX_TURNS) &&
    isSide(v.current) &&
    isNum(v.hp.left, 0, RULES.HP) &&
    isNum(v.hp.right, 0, RULES.HP) &&
    (['left', 'right'] as const).every((s) => Array.isArray(items[s]) && (items[s] as unknown[]).length <= RULES.START_ITEMS && (items[s] as unknown[]).every(isItem)) &&
    isInt(v.wind, -RULES.WIND_MAX, RULES.WIND_MAX) &&
    typeof v.over === 'boolean' &&
    (v.winner === null || v.winner === 'draw' || isSide(v.winner))
  );
}

export function parseMsg(data: unknown): Msg | null {
  if (!isObj(data)) return null;
  switch (data.t) {
    case 'name':
      return isName(data.name) ? (data as Msg) : null;
    case 'aim':
      return isNum(data.angle, 0, 90) && isNum(data.power, 0, 1) && isItemOrNull(data.item) ? (data as Msg) : null;
    case 'throw':
      return isInt(data.turn, 0, RULES.MAX_TURNS) && isAction(data.action) ? (data as Msg) : null;
    case 'result':
      return isInt(data.turn, 0, RULES.MAX_TURNS) && isAction(data.action) && isState(data.state) ? (data as Msg) : null;
    case 'emote':
      return EMOTES.includes(data.e as Emote) ? (data as Msg) : null;
    default:
      return null;
  }
}

/** 보여 줄 이름: 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 줄인다 (포털 채팅과 같은 규칙) */
/** 방 이름: 적은 이름(공백 정리, 20자까지). 비우면 "내 이름의 방" */
export function roomTitle(typed: string, myName: string): string {
  const t = Array.from(typed.replace(/\s+/g, ' ').trim()).slice(0, 20).join('');
  return t || Array.from(`${niceName(myName)}의 방`).slice(0, 40).join('');
}

export function niceName(name: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(name.trim())?.[1];
  return guest ? `게스트 ${guest.toLowerCase()}` : name.trim() || '친구';
}

const LOBBY_ERRORS: Record<string, string> = {
  NO_ROOM: '그 코드의 방을 찾지 못했어요.',
  ROOM_FULL: '방이 꽉 찼어요.',
  ROOM_STARTED: '이미 시작한 방이에요.',
  NOT_HOST: '방장만 할 수 있어요.',
  NOT_READY: '아직 시작할 수 없어요.',
  RATE_LIMITED: '조금 뒤에 다시 해 주세요.',
  BUSY: '이미 다른 방에 들어가 있어요.',
  TIMEOUT: '응답이 늦어요. 연결을 확인해 주세요.',
};
/** 로비 SDK 오류(code)를 화면 문구로 */
export function lobbyErrorText(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  return (code && LOBBY_ERRORS[code]) || '연결을 확인해 주세요.';
}
