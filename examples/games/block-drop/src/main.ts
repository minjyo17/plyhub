import { connection, embedded, platformOrigin, reportHeight, saveScore, topRanks } from './platform';
import { H, W, dropInterval, ghostRow, hardDrop, levelOf, makeRng, newGame, rotate, shapeOf, shift, step, type Game } from './game';
import { setupOnline } from './online';

// I O T S Z J L, 8 방해줄
const COLORS = ['', '#4dd9ff', '#ffd84d', '#b57bff', '#5fe08a', '#ff6b7a', '#5b8cff', '#ff9f4d', '#6b6894'];
const CELL = 30;
const BEST_KEY = 'block-drop.best';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');
const ctx = canvas.getContext('2d')!;
const nextCtx = $<HTMLCanvasElement>('next').getContext('2d')!;

let game: Game;
let best = Number(localStorage.getItem(BEST_KEY) ?? 0);
let paused = false;
let halted = false; // 대전에서 이겨서 멈춘 판
let lastDrop = 0;
let online: ReturnType<typeof setupOnline> | null = null;

function block(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha = 1) {
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.fillRect(x + 1, y + 1, size - 2, size - 2);
  c.fillStyle = 'rgba(255,255,255,0.25)';
  c.fillRect(x + 1, y + 1, size - 2, 4);
  c.globalAlpha = 1;
}

/** 상대 미니 보기: 칸마다 한 글자(0~8)인 판 */
function drawCells(c: CanvasRenderingContext2D, cells: string, size: number) {
  c.clearRect(0, 0, W * size, H * size);
  for (let i = 0; i < cells.length; i++) {
    const v = Number(cells[i]);
    if (v) block(c, (i % W) * size, Math.floor(i / W) * size, size, COLORS[v]);
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) ctx.strokeRect(c * CELL + 0.5, r * CELL + 0.5, CELL - 1, CELL - 1);
  game.board.forEach((row, r) => row.forEach((v, c) => v && block(ctx, c * CELL, r * CELL, CELL, COLORS[v])));
  const p = game.piece;
  if (!game.over) {
    const ghost = ghostRow(game);
    for (const [row, alpha] of [[ghost, 0.22], [p.r, 1]] as const) {
      p.m.forEach((line, i) => line.forEach((v, j) => {
        if (v && row + i >= 0) block(ctx, (p.c + j) * CELL, (row + i) * CELL, CELL, COLORS[p.kind], alpha);
      }));
    }
  }

  nextCtx.clearRect(0, 0, 80, 80);
  const m = shapeOf(game.next).filter((line) => line.some(Boolean));
  const size = 18;
  const ox = (80 - m[0].length * size) / 2, oy = (80 - m.length * size) / 2;
  m.forEach((line, i) => line.forEach((v, j) => v && block(nextCtx, ox + j * size, oy + i * size, size, COLORS[game.next])));

  if (game.score > best) {
    best = game.score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  $('score').textContent = String(game.score);
  $('best').textContent = String(best);
  $('level').textContent = String(levelOf(game.lines));
  $('lines').textContent = String(game.lines);
}

/** seed가 있으면 대전: 모두 같은 블록 순서 */
function start(seed: number | null = null) {
  game = newGame(seed === null ? Math.random : makeRng(seed));
  paused = false;
  halted = false;
  lastDrop = performance.now();
  $('over').hidden = true;
  $('paused').hidden = true;
  draw();
}

function setPaused(value: boolean) {
  if (game.over || online?.active) return;
  paused = value;
  $('paused').hidden = !paused;
  lastDrop = performance.now();
}

function loop(now: number) {
  if (!paused && !halted && !online?.waiting && !game.over && now - lastDrop >= dropInterval(levelOf(game.lines))) {
    lastDrop = now;
    after(step(game).cleared);
  }
  online?.tick(now);
  requestAnimationFrame(loop);
}

function after(cleared: number) {
  online?.cleared(cleared);
  draw();
  if (!game.over) return;
  if (online?.active) online.dead();
  else void endGame();
}

type Action = 'left' | 'right' | 'rotate' | 'rotateBack' | 'down' | 'drop';
function act(action: Action) {
  if (paused || halted || game.over) return;
  if (action === 'left') shift(game, -1);
  else if (action === 'right') shift(game, 1);
  else if (action === 'rotate') rotate(game, 1);
  else if (action === 'rotateBack') rotate(game, -1);
  else if (action === 'down') {
    lastDrop = performance.now();
    return after(step(game, true).cleared);
  } else return after(hardDrop(game));
  draw();
}

// 포털 연결은 게임 시작과 동시에 백그라운드로. 실패해도 게임은 그대로 할 수 있다.
const playerEl = $('player');
if (!embedded) playerEl.textContent = '연습 모드 · 기록은 이 브라우저에만';
else {
  playerEl.textContent = 'PlayHub에 연결하는 중...';
  void connection.then((sdk) => {
    playerEl.textContent = sdk ? sdk.user.displayName : '연결 실패 · 랭킹 미등록';
    if (!sdk) return;
    online = setupOnline(sdk, platformOrigin, {
      game: () => game,
      begin: start,
      halt: () => (halted = true),
      draw: drawCells,
    });
  });
}

const SAVE_TEXT = {
  saved: '랭킹에 등록했어요',
  practice: '연습 모드라 서버에는 저장하지 않아요',
  offline: 'PlayHub에 연결되지 않아 랭킹에 등록하지 못했어요',
  failed: '랭킹 등록에 실패했어요',
} as const;

async function showRanking() {
  const list = $('over-ranking');
  list.replaceChildren();
  const top = await topRanks(5).catch(() => null);
  list.hidden = !top;
  if (!top) return;
  if (!top.records.length) {
    list.innerHTML = '<li class="empty">아직 기록이 없어요</li>';
    return;
  }
  for (const r of top.records) {
    const li = document.createElement('li');
    if (r.userId === top.myUserId) li.className = 'me';
    const name = document.createElement('span');
    name.textContent = r.userId === top.myUserId ? `${r.displayName} (나)` : r.displayName;
    li.append(`${r.rank}`, name, r.score.toLocaleString('ko-KR'));
    list.append(li);
  }
}

async function endGame() {
  const finalScore = game.score;
  $('final').textContent = String(finalScore);
  $('over').hidden = false;

  const status = $('submit-status');
  if (finalScore === 0) {
    status.textContent = '';
    void showRanking();
    return;
  }
  status.textContent = embedded ? '랭킹에 등록하는 중...' : '';
  const result = await saveScore(finalScore);
  status.textContent = SAVE_TEXT[result];
  void showRanking();
}

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'rotate', ArrowDown: 'down', ' ': 'drop',
  a: 'left', d: 'right', w: 'rotate', s: 'down', x: 'rotate', z: 'rotateBack',
};
window.addEventListener('keydown', (e) => {
  if (online?.waiting) return; // 방 목록·대기실에서는 글자 입력·버튼에 맡긴다
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === 'p' || key === 'Escape') {
    e.preventDefault();
    setPaused(!paused);
    return;
  }
  const action = KEYS[key];
  if (!action) return;
  e.preventDefault();
  if (action === 'drop' && e.repeat) return; // 꾹 누르면 다음 블록까지 떨어지는 사고 방지
  act(action);
});

// 화면 버튼 (모바일)
document.querySelectorAll<HTMLButtonElement>('.pad button').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    act(btn.dataset.key as Action);
  });
});

// 탭을 벗어나면 자동 정지
document.addEventListener('visibilitychange', () => document.hidden && setPaused(true));
$('resume').addEventListener('click', () => setPaused(false));
$('restart').addEventListener('click', () => start());
$('retry').addEventListener('click', () => start());

start();
requestAnimationFrame(loop);
reportHeight(document.querySelector<HTMLElement>('.app')!);
