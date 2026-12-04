// 컴퓨터 강아지. 몇 군데 후보 자리를 미리 따져 보고 덜 위험한 쪽으로 간다.
import { ARENA, DASH, REVIVE, SPEED, danger, roundTime, type Dog, type Game, type Input } from './sim.ts';

// ── 조정 포인트: 봇 실력 ───────────────────────────────────
const THINK_EVERY = 0.12; // 이만큼마다 다시 생각한다(초)
const REACTION = 0.28; // 경고가 뜨고 이만큼 지나야 알아챈다(초)
const MISTAKE = 0.08; // 가끔 엉뚱한 쪽으로 가는 확률

type Brain = { nextThink: number; dir: { x: number; y: number }; dash: boolean };
// 강아지 객체마다 따로 기억한다 (새 판이면 새 강아지 → 처음부터 생각)
let brains = new WeakMap<Dog, Brain>();

export function resetBots() {
  brains = new WeakMap();
}

const SAMPLES = [0.05, 0.12, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1.0, 1.1];
const MOVES = [0.15, 0.35, 0.7, 1.1];
const DIRS = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i / 16) * Math.PI * 2), y: Math.sin((i / 16) * Math.PI * 2) }));

export function botInput(g: Game, d: Dog): Input {
  let b = brains.get(d);
  if (!b) {
    b = { nextThink: 0, dir: { x: 0, y: 0 }, dash: false };
    brains.set(d, b);
  }
  if (g.time < b.nextThink) return { ...b.dir, dash: false };
  b.nextThink = g.time + THINK_EVERY * (0.8 + Math.random() * 0.4);

  if (g.phase !== 'round') {
    // 쉬는 시간: 가운데 쪽으로 천천히
    const tx = (ARENA.x0 + ARENA.x1) / 2 + (d.team === 'red' ? -200 : 200);
    const dx = tx - d.x;
    b.dir = { x: Math.abs(dx) > 40 ? Math.sign(dx) * 0.5 : 0, y: 0 };
    return { ...b.dir, dash: false };
  }

  const rt = roundTime(g);
  const seen = rt - REACTION;
  const friendDown = g.dogs.find((o) => o.out && o.team === d.team);
  const cx = (ARENA.x0 + ARENA.x1) / 2;
  const cy = (ARENA.y0 + ARENA.y1) / 2;

  // 자리 자체의 불편함: 울타리 가까이(몰리기 쉬움), 가운데에서 먼 곳, 쓰러진 친구에게서 먼 곳
  const place = (x: number, y: number) => {
    let v = 0;
    const edge = Math.min(x - ARENA.x0, ARENA.x1 - x, (y - ARENA.y0) * 1.6, (ARENA.y1 - y) * 1.6);
    if (edge < 70) v += (70 - edge) / 35;
    v += Math.hypot(x - cx, y - cy) / 900;
    if (friendDown) v += Math.hypot(x - friendDown.x, y - friendDown.y) / 260;
    return v;
  };

  // 후보 = (방향, 몇 초 가다가 멈출지). 앞으로 1.1초 동안 지나가는 자리가 얼마나 위험한지 더한다.
  const plan = (dx: number, dy: number, move: number) => {
    let v = 0;
    let x = d.x;
    let y = d.y;
    for (const k of SAMPLES) {
      const m = Math.min(k, move);
      x = Math.max(ARENA.x0, Math.min(ARENA.x1, d.x + dx * SPEED * m));
      y = Math.max(ARENA.y0, Math.min(ARENA.y1, d.y + dy * SPEED * m));
      v += danger(g, x, y, rt + k, seen) * (k < 0.5 ? 1 : 0.6);
    }
    return v + place(x, y) - (dx * b.dir.x + dy * b.dir.y) * 0.3; // 가던 방향을 조금 더 좋아한다 (왔다 갔다 방지)
  };

  const here = plan(0, 0, 0);
  let best = { x: 0, y: 0, v: here };
  for (const dir of DIRS) {
    for (const move of MOVES) {
      const v = plan(dir.x, dir.y, move);
      if (v < best.v - 0.05) best = { x: dir.x, y: dir.y, v };
    }
  }
  // 친구 옆에 도착했으면 멈춰서 살린다
  if (friendDown && Math.hypot(d.x - friendDown.x, d.y - friendDown.y) < REVIVE.range * 0.6 && here < 2) best = { x: 0, y: 0, v: here };
  // 가끔 딴짓: 위험하지 않은 방향 중 아무 데나 (사람처럼 보이게, 일부러 맞으러 가지는 않는다)
  if (here < 1 && Math.random() < MISTAKE) {
    const r = DIRS[Math.floor(Math.random() * DIRS.length)];
    if (plan(r.x, r.y, 0.35) < 1) best = { x: r.x, y: r.y, v: here };
  }
  b.dir = { x: best.x, y: best.y };
  // 지금 자리가 곧 맞을 자리면 대시
  const urgent = danger(g, d.x, d.y, rt + 0.15, seen) >= 6 && g.time >= d.dashReady;
  return { ...b.dir, dash: urgent && Math.random() < 0.6 && DASH.speed > 0 };
}
