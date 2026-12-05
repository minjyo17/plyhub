// 온라인 대전에서 주고받는 메시지와 승패 판정. 화면 없이 scripts/check-game.ts로 검증한다.
// 서버(로비)는 판정하지 않고 메시지를 그대로 전달하므로, 각자 같은 규칙으로 계산한다.
import { H, W, type Game } from './game.ts';

/** 내 판 미니 보기를 보내는 최소 간격(ms). 초당 10회 이하. */
export const BOARD_SEND_MS = 100;

export type NetMsg =
  | { t: 'b'; b: string; s: number; d: boolean } // 내 판(보드+떨어지는 블록, 칸마다 0~8), 점수, 끝났는지
  | { t: 'atk'; to: string; n: number }; // to에게 방해줄 n개

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const BOARD_RE = new RegExp(`^[0-8]{${W * H}}$`);

/** 받은 값은 다른 화면이 보낸 것이라 모양을 검사한다. */
export function parseNet(v: unknown): NetMsg | null {
  if (!isObj(v)) return null;
  if (v.t === 'b' && typeof v.b === 'string' && BOARD_RE.test(v.b) && Number.isInteger(v.s) && (v.s as number) >= 0 && typeof v.d === 'boolean')
    return { t: 'b', b: v.b, s: v.s as number, d: v.d };
  if (v.t === 'atk' && typeof v.to === 'string' && v.to.length <= 64 && Number.isInteger(v.n) && (v.n as number) >= 1 && (v.n as number) <= 4)
    return { t: 'atk', to: v.to, n: v.n as number };
  return null;
}

/** 떨어지는 블록까지 그린 판을 200자 문자열로. */
export function encodeBoard(g: Game): string {
  const cells = g.board.map((row) => [...row]);
  const p = g.piece;
  if (!g.over) p.m.forEach((line, i) => line.forEach((v, j) => {
    if (v && p.r + i >= 0 && p.r + i < H) cells[p.r + i][p.c + j] = p.kind;
  }));
  return cells.flat().join('');
}

/** 아직 살아 있는 사람 (시작 순서대로). 방에 없거나 끝난 사람은 뺀다. */
export const aliveOf = (order: string[], present: Set<string>, dead: Set<string>) =>
  order.filter((id) => present.has(id) && !dead.has(id));

/** 판이 끝났나: 1명 이하만 남으면 끝. 남은 사람이 승자(모두 동시에 끝나면 없음). */
export function outcome(alive: string[]): { done: boolean; winner: string | null } {
  return { done: alive.length <= 1, winner: alive.length === 1 ? alive[0] : null };
}

/** 방해줄 받을 사람: 나를 뺀 살아 있는 사람 중 아무나. */
export function pickTarget(alive: string[], me: string, rand = Math.random): string | null {
  const others = alive.filter((id) => id !== me);
  return others.length ? others[Math.floor(rand() * others.length)] : null;
}
