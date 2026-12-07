// 블록 드롭 규칙. 화면·입력과 분리된 순수 로직이라 scripts/check-game.ts로 바로 검증한다.
export const W = 10;
export const H = 20;

/** 0은 빈칸, 1~7은 블록 종류(색), 8은 방해줄. */
export type Board = number[][];
export type Piece = { kind: number; m: number[][]; r: number; c: number };
export type Game = {
  board: Board;
  piece: Piece;
  next: number;
  bag: number[];
  rand: () => number;
  score: number;
  lines: number;
  over: boolean;
  /** 대전: 다음 블록이 붙을 때 올라올 방해줄. 줄마다 구멍 열. */
  pending: number[];
};
export const GARBAGE = 8;

// I O T S Z J L 순서. kind = 인덱스 + 1
const SHAPES = [
  [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  [[1, 1], [1, 1]],
  [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
];
/** 대전: 한 번에 지운 줄 수별로 상대에게 보내는 방해줄 수 (1줄은 0). */
export const ATTACK = [0, 0, 1, 2, 4];
/** 한 번에 지운 줄 수별 기본 점수. 레벨을 곱한다. */
export const LINE_SCORE = [0, 100, 300, 500, 800];

export const shapeOf = (kind: number) => SHAPES[kind - 1];
export const levelOf = (lines: number) => 1 + Math.floor(lines / 10);
/** 한 칸 떨어지는 간격(ms). 레벨이 오를수록 빨라진다. */
export const dropInterval = (level: number) => Math.max(80, 800 - (level - 1) * 70);

export function emptyBoard(): Board {
  return Array.from({ length: H }, () => Array(W).fill(0));
}

/** 테스트용 고정 난수. */
export function makeRng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 7개를 섞은 봉투에서 하나씩 꺼낸다. 같은 블록이 오래 안 나오는 일이 없다.
function draw(g: Pick<Game, 'bag' | 'rand'>): number {
  if (!g.bag.length) {
    g.bag = [1, 2, 3, 4, 5, 6, 7];
    for (let i = g.bag.length - 1; i > 0; i--) {
      const j = Math.floor(g.rand() * (i + 1));
      [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]];
    }
  }
  return g.bag.pop()!;
}

const rotateCW = (m: number[][]) => m[0].map((_, c) => m.map((row) => row[c]).reverse());
const rotateCCW = (m: number[][]) => m[0].map((_, c) => m.map((row) => row[row.length - 1 - c]));

export function collides(board: Board, m: number[][], r: number, c: number): boolean {
  for (let i = 0; i < m.length; i++) {
    for (let j = 0; j < m[i].length; j++) {
      if (!m[i][j]) continue;
      const rr = r + i, cc = c + j;
      if (cc < 0 || cc >= W || rr >= H) return true;
      if (rr >= 0 && board[rr][cc]) return true;
    }
  }
  return false;
}

function spawn(g: Game) {
  const kind = g.next;
  g.next = draw(g);
  const m = shapeOf(kind);
  g.piece = { kind, m, r: m[0].some(Boolean) ? 0 : -1, c: Math.floor((W - m[0].length) / 2) };
  if (collides(g.board, g.piece.m, g.piece.r, g.piece.c)) g.over = true;
}

export function newGame(rand: () => number = Math.random): Game {
  const g = { board: emptyBoard(), bag: [], rand, score: 0, lines: 0, over: false, pending: [] } as unknown as Game;
  g.next = draw(g);
  spawn(g);
  return g;
}

export function shift(g: Game, dc: number): boolean {
  const p = g.piece;
  if (g.over || collides(g.board, p.m, p.r, p.c + dc)) return false;
  p.c += dc;
  return true;
}

// ponytail: 벽 차기는 좌우 0, ±1, ±2칸만 본다. 정식 SRS 표가 필요하면 그때 바꾼다.
export function rotate(g: Game, dir: 1 | -1 = 1): boolean {
  const p = g.piece;
  if (g.over) return false;
  const m = dir === 1 ? rotateCW(p.m) : rotateCCW(p.m);
  for (const dc of [0, -1, 1, -2, 2]) {
    if (!collides(g.board, m, p.r, p.c + dc)) {
      p.m = m;
      p.c += dc;
      return true;
    }
  }
  return false;
}

/** 블록을 보드에 붙이고 꽉 찬 줄을 지운다. 지운 줄 수를 돌려준다. */
function lock(g: Game): number {
  const p = g.piece;
  p.m.forEach((row, i) => row.forEach((v, j) => {
    if (!v) return;
    if (p.r + i < 0) g.over = true;
    else g.board[p.r + i][p.c + j] = p.kind;
  }));
  if (g.over) return 0;
  const kept = g.board.filter((row) => row.some((v) => !v));
  const cleared = H - kept.length;
  g.board = [...Array.from({ length: cleared }, () => Array(W).fill(0)), ...kept];
  g.score += LINE_SCORE[cleared] * levelOf(g.lines);
  g.lines += cleared;
  if (g.pending.length) {
    addGarbage(g, g.pending);
    g.pending = [];
  }
  if (!g.over) spawn(g);
  return cleared;
}

/** 아래에서 방해줄을 밀어 올린다. 꼭대기 위로 밀려난 블록이 있으면 끝. */
export function addGarbage(g: Game, holes: number[]) {
  const n = Math.min(holes.length, H);
  if (g.board.slice(0, n).some((row) => row.some(Boolean))) g.over = true;
  const rows = holes.slice(0, n).map((hole) => Array.from({ length: W }, (_, c) => (c === hole ? 0 : GARBAGE)));
  g.board = [...g.board.slice(n), ...rows];
}

/** 한 칸 내린다. 못 내리면 붙인다. soft는 직접 내린 것이라 1점을 준다. */
export function step(g: Game, soft = false): { locked: boolean; cleared: number } {
  if (g.over) return { locked: false, cleared: 0 };
  const p = g.piece;
  if (!collides(g.board, p.m, p.r + 1, p.c)) {
    p.r++;
    if (soft) g.score += 1;
    return { locked: false, cleared: 0 };
  }
  return { locked: true, cleared: lock(g) };
}

/** 블록이 떨어질 줄(그림자 위치). */
export function ghostRow(g: Game): number {
  const p = g.piece;
  let r = p.r;
  while (!collides(g.board, p.m, r + 1, p.c)) r++;
  return r;
}

/** 바닥까지 한 번에 내린다. 내린 칸당 2점. */
export function hardDrop(g: Game): number {
  if (g.over) return 0;
  const r = ghostRow(g);
  g.score += (r - g.piece.r) * 2;
  g.piece.r = r;
  return lock(g);
}
