// 화면·입력·게임 루프. 규칙은 sim.ts, 그리기는 draw.ts, 컴퓨터 강아지는 bot.ts.
import './style.css';
import { imageUrl, isSoundOn, play, preloadImages, setSoundOn, startBgm } from './assets.ts';
import { botInput, resetBots } from './bot.ts';
import { draw, type Fx } from './draw.ts';
import { reportHeight, saveScore, topRanks } from './platform.ts';
import {
  BREEDS, BREED_NAME, H, STEP, W, createGame, scoreOf, step,
  type Breed, type Dog, type Game, type Input, type Team,
} from './sim.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const canvas = $<HTMLCanvasElement>('#game');
const ctx = canvas.getContext('2d')!;
const menu = $<HTMLDivElement>('#menu');
const result = $<HTMLDivElement>('#result');
const soundBtn = $<HTMLButtonElement>('#sound');

preloadImages();
reportHeight(document.querySelector('.app') as HTMLElement);

// ── 메뉴: 내 강아지·팀 인원 고르기 ─────────────────────────
let myBreed: Breed = 'kong';
let teamSize = 3;
const breedsBox = $<HTMLDivElement>('#breeds');
for (const b of BREEDS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'breed' + (b === myBreed ? ' on' : '');
  btn.dataset.breed = b;
  const im = document.createElement('img');
  im.src = imageUrl(`${b}-red-idle`);
  im.alt = '';
  btn.append(im, BREED_NAME[b]);
  btn.addEventListener('click', () => {
    myBreed = b;
    breedsBox.querySelectorAll('.breed').forEach((el) => el.classList.toggle('on', el === btn));
  });
  breedsBox.append(btn);
}
document.querySelectorAll<HTMLButtonElement>('[data-size]').forEach((btn) =>
  btn.addEventListener('click', () => {
    teamSize = Number(btn.dataset.size);
    start();
  }),
);
$('#again').addEventListener('click', () => start());
$('#to-menu').addEventListener('click', () => {
  result.classList.add('hidden');
  menu.classList.remove('hidden');
  game = null;
});

const renderSound = () => (soundBtn.textContent = isSoundOn() ? '소리 켜짐' : '소리 꺼짐');
soundBtn.addEventListener('click', () => {
  setSoundOn(!isSoundOn());
  renderSound();
});
renderSound();

// ── 판 시작 ───────────────────────────────────────────────
const ME = 'me';
let game: Game | null = null;
let fx: Fx[] = [];
let saved = false;

function lineup(): Parameters<typeof createGame>[1] {
  const others = BREEDS.filter((b) => b !== myBreed);
  const red: Breed[] = [myBreed, ...others].slice(0, teamSize);
  // 상대 팀은 내 강아지와 같은 종부터 (겹쳐 보여도 반다나 색으로 구분)
  const blue: Breed[] = [myBreed, ...others].slice(0, teamSize).reverse();
  const make = (breed: Breed, team: Team, i: number, me: boolean) => ({
    id: me ? ME : `${team}-${i}`,
    name: BREED_NAME[breed],
    breed,
    team,
    control: me ? ('local' as const) : ('bot' as const),
  });
  return [...red.map((b, i) => make(b, 'red', i, i === 0)), ...blue.map((b, i) => make(b, 'blue', i, false))];
}

function start() {
  startBgm();
  resetBots();
  game = createGame(Math.floor(Math.random() * 1e9), lineup());
  fx = [];
  saved = false;
  menu.classList.add('hidden');
  result.classList.add('hidden');
  canvas.focus();
}

// ── 입력: 키보드 + 터치 끌기 ───────────────────────────────
const keys = new Set<string>();
let dashPressed = false;
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === ' ' || k === 'shift') dashPressed = true;
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

let touch: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (touch && e.pointerId === touch.id) {
    touch.x = e.clientX;
    touch.y = e.clientY;
  }
});
const endTouch = (e: PointerEvent) => {
  if (touch && e.pointerId === touch.id) touch = null;
};
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);
$('#dash').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  dashPressed = true;
});

function myInput(): Input {
  let x = 0;
  let y = 0;
  if (keys.has('arrowleft') || keys.has('a')) x -= 1;
  if (keys.has('arrowright') || keys.has('d')) x += 1;
  if (keys.has('arrowup') || keys.has('w')) y -= 1;
  if (keys.has('arrowdown') || keys.has('s')) y += 1;
  if (touch) {
    const dx = touch.x - touch.ox;
    const dy = touch.y - touch.oy;
    const len = Math.hypot(dx, dy);
    if (len > 8) {
      x = dx / Math.max(len, 40);
      y = dy / Math.max(len, 40);
    }
  }
  const dash = dashPressed;
  dashPressed = false;
  return { x, y, dash };
}

// ── 이벤트 → 효과·소리 ─────────────────────────────────────
function handleEvents(g: Game, now: number) {
  for (const ev of g.events) {
    if (ev.type === 'splash') {
      play('splash');
    } else if (ev.type === 'pop') {
      fx.push({ kind: 'pop', x: ev.x, y: ev.y, at: now, life: 0.35 });
      play('pop');
    } else if (ev.type === 'beam') {
      play('beam');
    } else if (ev.type === 'out') {
      fx.push({ kind: 'droplets', x: ev.dog.x, y: ev.dog.y, at: now, life: 0.6 });
      play('out');
    } else if (ev.type === 'revive') {
      fx.push({ kind: 'heart', x: ev.dog.x, y: ev.dog.y, at: now, life: 0.9 });
      fx.push({ kind: 'droplets', x: ev.dog.x, y: ev.dog.y, at: now, life: 0.5 });
      play('revive');
    } else if (ev.type === 'roundStart') {
      play('round');
    } else if (ev.type === 'over') {
      const me = g.dogs.find((d) => d.id === ME)!;
      play(ev.winner === me.team ? 'win' : 'lose');
      setTimeout(() => showResult(g, me), 1200);
    }
  }
  g.events.length = 0;
  fx = fx.filter((f) => now - f.at < f.life);
}

let lastDashFx = 0;
function dashDust(g: Game, now: number) {
  for (const d of g.dogs) if (!d.out && g.time < d.dashUntil && now - lastDashFx > 0.04) {
    fx.push({ kind: 'dust', x: d.x - d.dashDir.x * 30, y: d.y + 10, at: now, life: 0.35 });
    lastDashFx = now;
  }
}

// ── 결과 화면 ─────────────────────────────────────────────
async function showResult(g: Game, me: Dog) {
  if (game !== g) return;
  const won = g.winner === me.team;
  $('#result-title').textContent = g.winner === 'draw' ? '무승부!' : won ? '우리 팀 승리! 🎉' : '목욕 당했다… 🛁';
  const score = scoreOf(g, me);
  $('#result-detail').innerHTML =
    `버틴 시간 <b>${me.survived.toFixed(1)}초</b> · 살려 준 친구 <b>${me.revives}번</b><br>점수 <b>${score.toLocaleString()}</b>`;
  result.classList.remove('hidden');
  const note = $('#result-save');
  const ranks = $<HTMLOListElement>('#ranks');
  ranks.innerHTML = '';
  if (saved) return;
  saved = true;
  note.textContent = '점수 저장 중…';
  const res = await saveScore(score);
  note.textContent =
    res === 'saved' ? '점수를 저장했어요.' : res === 'practice' ? '연습 모드라 점수는 저장되지 않아요.' : '점수를 저장하지 못했어요.';
  if (res !== 'saved') return;
  const top = await topRanks(5).catch(() => null);
  if (!top) return;
  for (const r of top.records) {
    const li = document.createElement('li');
    if (r.userId === top.myUserId) li.className = 'me';
    const name = document.createElement('span');
    name.textContent = `${r.rank}. ${r.displayName}`;
    const sc = document.createElement('b');
    sc.textContent = r.score.toLocaleString();
    li.append(name, sc);
    ranks.append(li);
  }
}

// ── 루프 ─────────────────────────────────────────────────
// 메뉴 뒤에는 컴퓨터끼리 노는 화면을 보여 준다
let demo = createGame(1, [
  ...BREEDS.map((b, i) => ({ id: `r${i}`, name: BREED_NAME[b], breed: b, team: 'red' as Team, control: 'bot' as const })),
  ...BREEDS.map((b, i) => ({ id: `b${i}`, name: BREED_NAME[b], breed: b, team: 'blue' as Team, control: 'bot' as const })),
]);

let last = performance.now();
let acc = 0;
function frame(t: number) {
  const now = t / 1000;
  acc = Math.min(acc + (t - last) / 1000, 0.25);
  last = t;
  const g = game ?? demo;
  while (acc >= STEP) {
    acc -= STEP;
    const inputs: Record<string, Input> = {};
    for (const d of g.dogs) {
      if (d.out) continue;
      if (d.control === 'local') inputs[d.id] = myInput();
      else if (d.control === 'bot') inputs[d.id] = botInput(g, d);
    }
    const dashing = g.dogs.find((d) => d.id === ME && g.time < d.dashUntil);
    step(g, inputs);
    if (!dashing && g.dogs.find((d) => d.id === ME && g.time < d.dashUntil)) play('dash');
    if (game) handleEvents(g, now);
    else {
      g.events.length = 0;
      if (g.phase === 'over' && g.time - g.phaseAt > 3) demo = createGame(Math.floor(Math.random() * 1e9), demo.dogs);
    }
  }
  dashDust(g, now);
  draw(ctx, g, fx, game ? ME : null, now);
  requestAnimationFrame(frame);
}
canvas.width = W;
canvas.height = H;
canvas.tabIndex = 0;
requestAnimationFrame(frame);
