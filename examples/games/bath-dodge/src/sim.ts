// 게임 규칙과 공격 패턴. 화면(DOM)을 전혀 모른다 → 노드에서 테스트할 수 있고, 나중에 온라인에서도 그대로 쓴다.
// 공격은 "씨앗 숫자(seed)"만 같으면 누구 화면에서나 똑같은 시각·위치에 나온다.

// ── 조정 포인트: 판·화면 크기 ─────────────────────────────
export const W = 1600;
export const H = 900;
/** 강아지가 다닐 수 있는 마당 (배경 그림의 울타리 안쪽) */
export const ARENA = { x0: 110, y0: 290, x1: 1490, y1: 835 };
/** 보스가 서 있는 곳 (집 앞) */
export const BOSS = { x: 800, y: 170 };

// ── 조정 포인트: 강아지 ───────────────────────────────────
export const DOG_R = 24; // 맞는 범위 반지름
export const SPEED = 330; // 초당 이동 거리
export const DASH = { speed: 900, time: 0.17, cooldown: 1.5 };
export const FOAM_SLOW = 0.45; // 거품 위에서는 이만큼만 빨라진다
export const REVIVE = { range: 80, time: 1.3, safe: 1.6 }; // 살려 주는 거리·걸리는 시간·부활 직후 무적 시간

// ── 조정 포인트: 라운드 ───────────────────────────────────
export const ROUND_TIME = 22; // 한 라운드 길이(초)
export const BREAK_TIME = 3.5; // 라운드 사이 쉬는 시간(초)
export const ROUNDS = ['hose', 'soap', 'shower', 'dryer'] as const;
export type BossKind = (typeof ROUNDS)[number];
export const BOSS_NAME: Record<BossKind, string> = { hose: '호스', soap: '비누', shower: '샤워기', dryer: '드라이기' };

export type Team = 'red' | 'blue';
export type Breed = 'kong' | 'bori' | 'kkami';
export const BREEDS: Breed[] = ['kong', 'bori', 'kkami'];
export const BREED_NAME: Record<Breed, string> = { kong: '콩이', bori: '보리', kkami: '깜이' };

// ── 씨앗 숫자로 만드는 난수 (같은 seed → 같은 순서) ──────────
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 공격 종류 ─────────────────────────────────────────────
// t = 라운드 시작부터 잰 시각(초). warn 동안은 경고만 보이고 맞지 않는다.
export type Beam = { kind: 'beam'; t: number; warn: number; dur: number; axis: 'h' | 'v'; pos: number; half: number };
export type Drop = { kind: 'drop'; t: number; warn: number; x: number; y: number; r: number };
export type Bubble = { kind: 'bubble'; t: number; x: number; y: number; vx: number; vy: number; r: number; life: number };
export type Foam = { kind: 'foam'; t: number; x: number; y: number; rx: number; ry: number; life: number };
export type Wind = { kind: 'wind'; t: number; dur: number; dir: -1 | 1; power: number };
export type Attack = Beam | Drop | Bubble | Foam | Wind;

export const SPLASH_TIME = 0.22; // 물방울이 떨어진 뒤 맞는 시간

const ax = (r: () => number, pad = 60) => ARENA.x0 + pad + r() * (ARENA.x1 - ARENA.x0 - pad * 2);
const ay = (r: () => number, pad = 50) => ARENA.y0 + pad + r() * (ARENA.y1 - ARENA.y0 - pad * 2);

/** 라운드 하나의 공격 목록. 같은 seed·round면 항상 같은 목록. */
export function schedule(seed: number, round: number): Attack[] {
  const r = rng(seed * 31 + round * 977 + 7);
  const list: Attack[] = [];
  const kind = ROUNDS[round];
  const ramp = (t: number) => t / ROUND_TIME; // 0 → 1 로 점점 어려워진다

  const beam = (t: number, axis: 'h' | 'v', pos?: number, warn = 0.95 - ramp(t) * 0.25) =>
    list.push({ kind: 'beam', t, warn, dur: 1.0, axis, pos: pos ?? (axis === 'h' ? ay(r, 40) : ax(r, 40)), half: 34 });
  const drop = (t: number, x = ax(r, 30), y = ay(r, 20)) => list.push({ kind: 'drop', t, warn: 1.05 - ramp(t) * 0.25, x, y, r: 58 });
  const bubbles = (t: number, n: number, speed: number) => {
    const base = Math.PI / 2 + (r() - 0.5) * 1.6;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * (0.5 + r() * 0.25);
      const big = r() < 0.35;
      const v = speed * (0.85 + r() * 0.3);
      list.push({ kind: 'bubble', t, x: BOSS.x, y: ARENA.y0 + 10, vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v, r: big ? 40 : 26, life: 5 });
    }
  };

  if (kind === 'hose') {
    // 물줄기: 가로·세로로 길게 쏜다. 뒤로 갈수록 자주, 두 줄씩.
    for (let t = 1.5; t < ROUND_TIME - 1.5; ) {
      const p = ramp(t);
      const axis = r() < 0.55 ? 'h' : 'v';
      beam(t, axis);
      if (p > 0.35 && r() < 0.6) beam(t + 0.15, axis === 'h' ? 'v' : 'h');
      if (p > 0.7 && r() < 0.35) {
        // 평행 세 줄 (사이 틈으로 피하기)
        const span = axis === 'h' ? ARENA.y1 - ARENA.y0 : ARENA.x1 - ARENA.x0;
        const start = axis === 'h' ? ARENA.y0 : ARENA.x0;
        const gap = Math.floor(r() * 4);
        // 멀리 피해야 하니 경고를 길게 준다
        for (let k = 0; k < 4; k++) if (k !== gap) beam(t + 0.6, axis, start + (span * (k + 0.5)) / 4, 1.5);
      }
      t += 1.7 - p * 0.75;
    }
  } else if (kind === 'soap') {
    // 비누방울: 보스 입에서 부채꼴로 퍼지고 울타리에 튕긴다. 거품 웅덩이는 미끄러워 느려진다.
    for (let t = 1.2; t < ROUND_TIME - 2; ) {
      const p = ramp(t);
      bubbles(t, 2 + Math.floor(r() * 2 + p * 2), 170 + p * 90);
      t += 1.25 - p * 0.45;
    }
    for (let t = 2; t < ROUND_TIME - 2; t += 3.2) list.push({ kind: 'foam', t, x: ax(r, 120), y: ay(r, 70), rx: 120, ry: 62, life: 7 });
  } else if (kind === 'shower') {
    // 물방울: 그림자가 먼저 생기고 그 자리에 떨어진다. 가끔 한 줄로 쏟아진다.
    for (let t = 1.2; t < ROUND_TIME - 1.5; ) {
      const p = ramp(t);
      const n = 3 + Math.floor(r() * 2 + p * 4);
      for (let i = 0; i < n; i++) drop(t + i * 0.08);
      if (p > 0.4 && r() < 0.3) {
        const horizontal = r() < 0.5;
        const fixed = horizontal ? ay(r, 30) : ax(r, 30);
        const count = horizontal ? 11 : 7;
        for (let k = 0; k < count; k++) {
          const f = (k + 0.5) / count;
          if (horizontal) drop(t + 0.4 + k * 0.06, ARENA.x0 + f * (ARENA.x1 - ARENA.x0), fixed);
          else drop(t + 0.4 + k * 0.06, fixed, ARENA.y0 + f * (ARENA.y1 - ARENA.y0));
        }
      }
      t += 1.05 - p * 0.35;
    }
  } else {
    // 드라이기: 바람이 좌우로 밀어 대는 동안 앞 라운드 공격이 섞여서 나온다.
    let dir: -1 | 1 = r() < 0.5 ? -1 : 1;
    for (let t = 1; t < ROUND_TIME - 1; t += 3.6) {
      list.push({ kind: 'wind', t, dur: 3, dir, power: 200 + ramp(t) * 90 });
      dir = dir === 1 ? -1 : 1;
    }
    for (let t = 1.6; t < ROUND_TIME - 1.5; ) {
      const p = ramp(t);
      const pick = r();
      if (pick < 0.4) for (let i = 0; i < 3 + Math.floor(p * 3); i++) drop(t + i * 0.1);
      else if (pick < 0.7) beam(t, r() < 0.5 ? 'h' : 'v');
      else bubbles(t, 3, 200);
      t += 1.15 - p * 0.4;
    }
  }
  return list.sort((a, b) => a.t - b.t);
}

// ── 판 상태 ───────────────────────────────────────────────
export type Control = 'local' | 'bot' | 'remote';
export type Dog = {
  id: string;
  name: string;
  breed: Breed;
  team: Team;
  control: Control;
  x: number;
  y: number;
  face: 1 | -1;
  moving: boolean;
  out: boolean;
  outAt: number; // 탈락한 판 시각
  safeUntil: number; // 이 시각까지 무적 (부활·대시)
  dashUntil: number;
  dashReady: number; // 이 시각부터 대시 가능
  dashDir: { x: number; y: number };
  revive: number; // 0~1, 친구가 살려 주는 중
  happyUntil: number;
  survived: number; // 살아 있던 시간 합계 (점수)
  revives: number; // 내가 살려 준 횟수 (점수)
};

export type Phase = 'break' | 'round' | 'over';
export type Event =
  | { type: 'out'; dog: Dog }
  | { type: 'revive'; dog: Dog; by: Dog }
  | { type: 'splash'; x: number; y: number }
  | { type: 'pop'; x: number; y: number }
  | { type: 'beam' }
  | { type: 'roundStart'; round: number }
  | { type: 'over'; winner: Team | 'draw' };

/** 움직이고 있는 비누방울 (스케줄의 Bubble에서 태어난다) */
export type LiveBubble = { x: number; y: number; vx: number; vy: number; r: number; until: number; popped: boolean };

export type Game = {
  seed: number;
  dogs: Dog[];
  time: number; // 판 전체 시각
  round: number; // 0~3
  phase: Phase;
  phaseAt: number; // 지금 단계가 시작된 판 시각
  attacks: Attack[]; // 이번 라운드 공격
  next: number; // 아직 시작 안 한 첫 공격 번호
  bubbles: LiveBubble[];
  winner: Team | 'draw' | null;
  events: Event[];
  /** 승패를 이 화면에서 정하는가. 온라인에서 방장이 아니면 false: 방장이 알려 주는 결과를 기다린다. */
  referee: boolean;
};

export function createGame(seed: number, dogs: Omit<Dog, 'x' | 'y' | 'face' | 'moving' | 'out' | 'outAt' | 'safeUntil' | 'dashUntil' | 'dashReady' | 'dashDir' | 'revive' | 'happyUntil' | 'survived' | 'revives'>[]): Game {
  const red = dogs.filter((d) => d.team === 'red');
  const blue = dogs.filter((d) => d.team === 'blue');
  const place = (list: typeof dogs, side: 1 | -1) =>
    list.map((d, i) => ({
      ...d,
      x: 800 - side * 300,
      y: ARENA.y0 + ((i + 1) * (ARENA.y1 - ARENA.y0)) / (list.length + 1),
      face: side as 1 | -1,
      moving: false,
      out: false,
      outAt: 0,
      safeUntil: 0,
      dashUntil: 0,
      dashReady: 0,
      dashDir: { x: side, y: 0 },
      revive: 0,
      happyUntil: 0,
      survived: 0,
      revives: 0,
    }));
  return {
    seed,
    dogs: [...place(red, 1), ...place(blue, -1)],
    time: 0,
    round: 0,
    phase: 'break',
    phaseAt: 0,
    attacks: schedule(seed, 0),
    next: 0,
    bubbles: [],
    winner: null,
    events: [],
    referee: true,
  };
}

/** 지금 라운드 안에서의 시각 (쉬는 시간이면 음수) */
export const roundTime = (g: Game) => (g.phase === 'round' ? g.time - g.phaseAt : g.time - g.phaseAt - BREAK_TIME);

// ── 지금 이 자리가 위험한가 ────────────────────────────────
/** 공격 하나가 (x, y)에 있는 강아지를 rt 시각에 맞히는가 */
export function hits(a: Attack, x: number, y: number, rt: number, pad = 0): boolean {
  if (a.kind === 'beam') {
    if (rt < a.t + a.warn || rt > a.t + a.warn + a.dur) return false;
    return Math.abs((a.axis === 'h' ? y : x) - a.pos) < a.half + DOG_R * 0.6 + pad;
  }
  if (a.kind === 'drop') {
    const land = a.t + a.warn;
    if (rt < land || rt > land + SPLASH_TIME) return false;
    return Math.hypot(x - a.x, y - a.y) < a.r + pad;
  }
  return false;
}

export function inFoam(g: Game, x: number, y: number, rt: number): boolean {
  for (const a of g.attacks) {
    if (a.kind !== 'foam' || rt < a.t || rt > a.t + a.life) continue;
    const dx = (x - a.x) / a.rx;
    const dy = (y - a.y) / a.ry;
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

export function windAt(g: Game, rt: number): number {
  for (const a of g.attacks) if (a.kind === 'wind' && rt >= a.t && rt <= a.t + a.dur) return a.dir * a.power;
  return 0;
}

// ── 한 걸음 진행 ─────────────────────────────────────────
export type Input = { x: number; y: number; dash: boolean };
export const STEP = 1 / 60;

const clampToArena = (d: Dog) => {
  d.x = Math.max(ARENA.x0, Math.min(ARENA.x1, d.x));
  d.y = Math.max(ARENA.y0, Math.min(ARENA.y1, d.y));
};

/** 판을 dt(보통 STEP)만큼 진행. inputs: 강아지 id → 입력. remote 강아지는 움직이지 않는다(밖에서 위치를 넣어 준다). */
export function step(g: Game, inputs: Record<string, Input>, dt = STEP) {
  if (g.phase === 'over') return;
  g.time += dt;
  const rt = roundTime(g);

  if (g.phase === 'break' && g.time - g.phaseAt >= BREAK_TIME) {
    g.phase = 'round';
    g.phaseAt = g.time;
    g.events.push({ type: 'roundStart', round: g.round });
  }

  if (g.phase === 'round') {
    // 공격 시작 (비누방울은 이때 태어난다)
    while (g.next < g.attacks.length && g.attacks[g.next].t <= rt) {
      const a = g.attacks[g.next++];
      if (a.kind === 'bubble') g.bubbles.push({ x: a.x, y: a.y, vx: a.vx, vy: a.vy, r: a.r, until: g.time + a.life, popped: false });
      if (a.kind === 'beam') g.events.push({ type: 'beam' });
    }
    // 물방울이 떨어지는 순간
    for (const a of g.attacks) {
      if (a.kind === 'drop') {
        const land = a.t + a.warn;
        if (land > rt - dt && land <= rt) g.events.push({ type: 'splash', x: a.x, y: a.y });
      }
    }
  }

  const wind = g.phase === 'round' ? windAt(g, rt) : 0;

  // 비누방울 이동 (울타리에 튕긴다, 바람에 밀린다)
  for (const b of g.bubbles) {
    b.x += (b.vx + wind * 0.5) * dt;
    b.y += b.vy * dt;
    if (b.x < ARENA.x0 - 20 + b.r || b.x > ARENA.x1 + 20 - b.r) {
      b.vx = -b.vx;
      b.x = Math.max(ARENA.x0 - 20 + b.r, Math.min(ARENA.x1 + 20 - b.r, b.x));
    }
    if (b.y > ARENA.y1 + 10 - b.r || b.y < ARENA.y0 - 30 + b.r) {
      b.vy = -b.vy;
      b.y = Math.max(ARENA.y0 - 30 + b.r, Math.min(ARENA.y1 + 10 - b.r, b.y));
    }
    if (g.time >= b.until && !b.popped) {
      b.popped = true;
      g.events.push({ type: 'pop', x: b.x, y: b.y });
    }
  }
  g.bubbles = g.bubbles.filter((b) => !b.popped);

  // 강아지 이동
  for (const d of g.dogs) {
    if (d.out || d.control === 'remote') continue;
    const inp = inputs[d.id] ?? { x: 0, y: 0, dash: false };
    let mx = inp.x;
    let my = inp.y;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    d.moving = len > 0.1;
    if (Math.abs(mx) > 0.15) d.face = mx > 0 ? 1 : -1;
    if (inp.dash && g.time >= d.dashReady) {
      const l = Math.hypot(mx, my);
      d.dashDir = l > 0.1 ? { x: mx / l, y: my / l } : { x: d.face, y: 0 };
      d.dashUntil = g.time + DASH.time;
      d.dashReady = g.time + DASH.cooldown;
      d.safeUntil = Math.max(d.safeUntil, d.dashUntil);
    }
    const slow = g.phase === 'round' && inFoam(g, d.x, d.y, rt) ? FOAM_SLOW : 1;
    if (g.time < d.dashUntil) {
      d.x += d.dashDir.x * DASH.speed * dt;
      d.y += d.dashDir.y * DASH.speed * dt;
      d.moving = true;
    } else {
      d.x += mx * SPEED * slow * dt + wind * dt;
      d.y += my * SPEED * slow * dt;
    }
    clampToArena(d);
  }

  if (g.phase !== 'round') return;

  // 맞았나? (내 강아지·봇만 여기서 판정한다. 온라인 상대는 자기 화면에서 판정해서 알려 준다.)
  for (const d of g.dogs) {
    if (d.out || d.control === 'remote') continue;
    d.survived += dt;
    if (g.time < d.safeUntil) continue;
    let hit = false;
    for (let i = 0; i < g.next && !hit; i++) hit = hits(g.attacks[i], d.x, d.y, rt);
    for (const b of g.bubbles) if (!hit && Math.hypot(d.x - b.x, d.y - b.y) < b.r + DOG_R * 0.75) {
      hit = true;
      b.popped = true;
      g.events.push({ type: 'pop', x: b.x, y: b.y });
    }
    if (hit) knockOut(g, d);
  }

  // 친구 살리기: 살아 있는 팀원이 옆에 있으면 게이지가 찬다
  for (const d of g.dogs) {
    if (!d.out) continue;
    const helper = g.dogs.find((o) => !o.out && o.team === d.team && Math.hypot(o.x - d.x, o.y - d.y) < REVIVE.range);
    if (helper) {
      d.revive += dt / REVIVE.time;
      if (d.revive >= 1 && d.control !== 'remote') reviveDog(g, d, helper);
    } else d.revive = Math.max(0, d.revive - dt);
  }

  checkWinner(g);

  if (g.phase === 'round' && rt >= ROUND_TIME) {
    if (g.round >= ROUNDS.length - 1) {
      const alive = (t: Team) => g.dogs.filter((d) => d.team === t && !d.out).length;
      const r = alive('red');
      const b = alive('blue');
      finish(g, r > b ? 'red' : b > r ? 'blue' : 'draw');
    } else {
      g.round += 1;
      g.phase = 'break';
      g.phaseAt = g.time;
      g.attacks = schedule(g.seed, g.round);
      g.next = 0;
      g.bubbles = [];
    }
  }
}

export function knockOut(g: Game, d: Dog) {
  if (d.out) return;
  d.out = true;
  d.outAt = g.time;
  d.revive = 0;
  d.moving = false;
  g.events.push({ type: 'out', dog: d });
}

export function reviveDog(g: Game, d: Dog, by: Dog) {
  d.out = false;
  d.revive = 0;
  d.safeUntil = g.time + REVIVE.safe;
  d.happyUntil = g.time + 0.9;
  by.revives += 1;
  by.happyUntil = g.time + 0.6;
  g.events.push({ type: 'revive', dog: d, by });
}

function checkWinner(g: Game) {
  const redLeft = g.dogs.some((d) => d.team === 'red' && !d.out);
  const blueLeft = g.dogs.some((d) => d.team === 'blue' && !d.out);
  if (!redLeft || !blueLeft) finish(g, redLeft ? 'red' : blueLeft ? 'blue' : 'draw');
}

function finish(g: Game, winner: Team | 'draw') {
  if (g.referee) finishGame(g, winner);
}

/** 판 끝. 온라인에서 방장이 아닌 화면은 방장이 보낸 결과로 직접 부른다. */
export function finishGame(g: Game, winner: Team | 'draw') {
  if (g.phase === 'over') return;
  g.phase = 'over';
  g.phaseAt = g.time;
  g.winner = winner;
  for (const d of g.dogs) if (!d.out && (winner === d.team || winner === 'draw')) d.happyUntil = g.time + 99;
  g.events.push({ type: 'over', winner });
}

/** 점수: 버틴 시간 + 살려 준 횟수 + 이긴 보너스 */
export function scoreOf(g: Game, d: Dog): number {
  return Math.round(d.survived * 10) + d.revives * 100 + (g.winner === d.team ? 500 : 0);
}

// ── 봇이 쓰는 위험도 (미래 시각 rt에 (x, y)가 얼마나 위험한가) ──
export function danger(g: Game, x: number, y: number, rt: number, seenBefore: number): number {
  let v = 0;
  for (const a of g.attacks) {
    if (a.t > seenBefore) break; // 아직 경고가 안 보인 공격은 모른다 (봇도 반응 시간이 있다)
    if (a.kind === 'beam' || a.kind === 'drop') {
      if (hits(a, x, y, rt, 26)) v += 10;
    } else if (a.kind === 'foam' && rt >= a.t && rt <= a.t + a.life) {
      const dx = (x - a.x) / a.rx;
      const dy = (y - a.y) / a.ry;
      if (dx * dx + dy * dy < 1.2) v += 1.5;
    }
  }
  const ahead = rt - roundTime(g);
  for (const b of g.bubbles) {
    const bx = b.x + b.vx * ahead;
    const by = b.y + b.vy * ahead;
    const dist = Math.hypot(x - bx, y - by);
    if (dist < b.r + DOG_R + 40) v += 6 * (1 - dist / (b.r + DOG_R + 40)) + 4;
  }
  return v;
}
