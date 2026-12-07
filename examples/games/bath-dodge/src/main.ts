// 화면·입력·게임 루프. 규칙은 sim.ts, 그리기는 draw.ts, 컴퓨터 강아지는 bot.ts,
// 온라인 대기실은 lobby.ts, 온라인 판 맞추기는 online.ts.
import './style.css';
import type { Chat, ChatMessage } from '@playhub/game-sdk';
import { imageUrl, isSoundOn, play, preloadImages, setSoundOn, startBgm } from './assets.ts';
import { botInput, resetBots } from './bot.ts';
import { draw, type Fx } from './draw.ts';
import { lobbyErrorText, niceName, roomTitle, roomType, startProblem, type Lobby, type LobbyState } from './lobby.ts';
import { OnlineSync, TEAMS, onlineLineup, teamNo, teamOf } from './online.ts';
import { connection, createInviteRoom, embedded, inviteCode, inviteLink, reportHeight, saveScore, topRanks } from './platform.ts';
import {
  BREEDS, BREED_NAME, H, STEP, W, createGame, scoreOf, step,
  type Breed, type Dog, type Game, type Input, type Team,
} from './sim.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const canvas = $<HTMLCanvasElement>('#game');
const ctx = canvas.getContext('2d')!;
const menu = $<HTMLDivElement>('#menu');
const result = $<HTMLDivElement>('#result');
const lobbyEl = $<HTMLDivElement>('#lobby');
const soundBtn = $<HTMLButtonElement>('#sound');
const onlineNote = $<HTMLParagraphElement>('#online-note');

preloadImages();
reportHeight(document.querySelector('.app') as HTMLElement);

const show = (el: HTMLElement | null) => {
  for (const o of [menu, result, lobbyEl]) o.classList.toggle('hidden', o !== el);
};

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
    startSolo();
  }),
);
$('#again').addEventListener('click', () => {
  if (lobby) void backToLobby();
  else startSolo();
});
$('#to-menu').addEventListener('click', () => {
  if (lobby) void leaveOnline('');
  else toMenu();
});

const renderSound = () => (soundBtn.textContent = isSoundOn() ? '소리 켜짐' : '소리 꺼짐');
soundBtn.addEventListener('click', () => {
  setSoundOn(!isSoundOn());
  renderSound();
});
renderSound();

// ── 판 시작 ───────────────────────────────────────────────
let meId = 'me';
let game: Game | null = null;
let fx: Fx[] = [];
let saved = false;

function toMenu() {
  game = null;
  sync = null;
  show(menu);
}

function soloLineup(): Parameters<typeof createGame>[1] {
  const others = BREEDS.filter((b) => b !== myBreed);
  const red: Breed[] = [myBreed, ...others].slice(0, teamSize);
  // 상대 팀은 내 강아지와 같은 종부터 (겹쳐 보여도 반다나 색으로 구분)
  const blue: Breed[] = [myBreed, ...others].slice(0, teamSize).reverse();
  const make = (breed: Breed, team: Team, i: number, me: boolean) => ({
    id: me ? 'me' : `${team}-${i}`,
    name: BREED_NAME[breed],
    breed,
    team,
    control: me ? ('local' as const) : ('bot' as const),
  });
  return [...red.map((b, i) => make(b, 'red', i, i === 0)), ...blue.map((b, i) => make(b, 'blue', i, false))];
}

function begin(g: Game) {
  startBgm();
  resetBots();
  game = g;
  fx = [];
  saved = false;
  show(null);
  canvas.focus();
}

function startSolo() {
  meId = 'me';
  sync = null;
  begin(createGame(Math.floor(Math.random() * 1e9), soloLineup()));
}

// ── 입력: 키보드 + 터치 끌기 ───────────────────────────────
const keys = new Set<string>();
let dashPressed = false;
const typing = (e: Event) => e.target instanceof HTMLInputElement;
window.addEventListener('keydown', (e) => {
  if (typing(e)) return;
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
      const me = g.dogs.find((d) => d.id === meId)!;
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
  paintResultButtons();
  show(result);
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
    name.textContent = `${r.rank}. ${niceName(r.displayName)}`;
    const sc = document.createElement('b');
    sc.textContent = r.score.toLocaleString();
    li.append(name, sc);
    ranks.append(li);
  }
}

function paintResultButtons() {
  const again = $<HTMLButtonElement>('#again');
  const host = !!lobby && lobby.state.host === lobby.me;
  again.textContent = lobby ? '대기실로' : '한 판 더';
  again.hidden = !!lobby && !host;
  $('#to-menu').textContent = lobby ? '방 나가기' : '처음으로';
  $('#result-wait').textContent = lobby && !host ? '방장이 대기실을 열면 같이 돌아가요.' : '';
}

// ── 친구와 하기 (온라인) ────────────────────────────────────
let lobby: Lobby | null = null;
let sync: OnlineSync | null = null;
let busy = false;
const CODE_LENGTH = 6;
const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);

async function readySdk() {
  const sdk = await connection;
  if (!sdk) onlineNote.textContent = embedded ? 'PlayHub에 연결되지 않아 친구와 할 수 없어요' : 'PlayHub 포털에서 열면 친구와 할 수 있어요';
  return sdk;
}

/** 방 만들기·들어가기 공통: 서버 로비를 열고 대기실로 간다 */
async function openLobby(doing: string, open: (sdk: NonNullable<Awaited<typeof connection>>) => Promise<Lobby>) {
  if (busy) return;
  busy = true;
  onlineNote.textContent = doing;
  try {
    const sdk = await readySdk();
    if (!sdk) return;
    enterLobby(await open(sdk));
  } catch (e) {
    onlineNote.textContent = lobbyErrorText(e);
  } finally {
    busy = false;
  }
}

const titleInput = $<HTMLInputElement>('#room-title');
const createRoom = (size: number) =>
  openLobby('방을 만드는 중…', (sdk) =>
    // 빈자리는 컴퓨터가 채우니까 한 팀에만 사람이 있어도 시작할 수 있다
    sdk.createRoom({ title: roomTitle(titleInput.value, sdk.user.displayName), max: size * 2, teams: 2, teamsMustBeFilled: false }),
  );

function joinByCode(raw: string) {
  const code = normalizeCode(raw);
  if (code.length !== CODE_LENGTH) {
    onlineNote.textContent = `초대코드 ${CODE_LENGTH}자리를 입력해 주세요`;
    return;
  }
  void openLobby('방에 들어가는 중…', (sdk) => sdk.joinByCode(code));
}

// ── 열린 방 목록 (메뉴에 있을 때만 3초마다 새로) ──
const roomList = $<HTMLUListElement>('#room-list');
let listTimer = 0;
async function refreshRooms() {
  clearTimeout(listTimer);
  if (menu.classList.contains('hidden') || lobby) return;
  const sdk = await connection;
  if (!sdk) return;
  try {
    const rooms = await sdk.listRooms();
    roomList.replaceChildren();
    for (const r of rooms) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room';
      const name = document.createElement('span');
      name.className = 'room-name';
      name.textContent = r.title;
      const host = document.createElement('span');
      host.className = 'room-host';
      host.textContent = `👑 ${niceName(r.host)}`;
      const type = document.createElement('span');
      type.className = 'room-type';
      type.textContent = roomType(r.max);
      const count = document.createElement('span');
      count.className = 'room-count';
      count.textContent = `${r.players}/${r.max}명`;
      btn.append(name, host, type, count);
      btn.title = `${r.title} — ${roomType(r.max)}, ${r.players}/${r.max}명 (누르면 들어가요)`;
      btn.addEventListener('click', () => void openLobby('방에 들어가는 중…', (s) => s.joinLobby(r.id)));
      li.append(btn);
      roomList.append(li);
    }
    if (!rooms.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = '열린 방이 없어요. 방을 만들어 친구를 불러 보세요!';
      roomList.append(li);
    }
  } catch {
    /* 다음 번에 다시 */
  }
  listTimer = window.setTimeout(() => void refreshRooms(), 3000);
}
$('#room-refresh').addEventListener('click', () => void refreshRooms());
new MutationObserver(() => void refreshRooms()).observe(menu, { attributes: true, attributeFilter: ['class'] });
void refreshRooms();

document.querySelectorAll<HTMLButtonElement>('[data-room]').forEach((btn) =>
  btn.addEventListener('click', () => void createRoom(Number(btn.dataset.room))),
);
const codeInput = $<HTMLInputElement>('#room-code');
codeInput.addEventListener('input', () => (codeInput.value = normalizeCode(codeInput.value)));
codeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinByCode(codeInput.value);
});
$('#room-join').addEventListener('click', () => joinByCode(codeInput.value));

function enterLobby(l: Lobby) {
  lobby = l;
  onlineNote.textContent = '';
  game = null;
  sync = null;
  l.onLobby((s) => {
    if (lobby !== l) return;
    if (sync) sync.setPeople(s.host, s.players.map((p) => p.userId));
    maybeBackToLobby(s);
    paintLobby(s);
    paintResultButtons();
  });
  l.onStart((info) => {
    if (lobby !== l) return;
    const s = l.state;
    meId = l.me;
    const g = createGame(info.seed, onlineLineup(s, info, l.me));
    sync = new OnlineSync(g, l.me, s.host, (m) => void l.send(m).catch(() => {}));
    sync.setPeople(s.host, s.players.map((p) => p.userId));
    begin(g);
  });
  l.onMessage((data, from) => {
    if (lobby === l) sync?.receive(data, from);
  });
  l.onClose(() => {
    if (lobby === l) void leaveOnline('연결이 끊겼어요.');
  });
  paintLobby(l.state);
  show(lobbyEl);
  void openChat(l.state.code);
}

async function backToLobby() {
  if (!lobby) return;
  try {
    await lobby.reopen();
  } catch (e) {
    $('#result-wait').textContent = lobbyErrorText(e);
    return;
  }
  game = null;
  sync = null;
  show(lobbyEl);
}

async function leaveOnline(note: string) {
  const l = lobby;
  lobby = null;
  sync = null;
  game = null;
  closeChat();
  await l?.leave().catch(() => {});
  onlineNote.textContent = note;
  show(menu);
}

// 판이 끝나고 방장이 대기실을 다시 열면 모두 대기실로
function maybeBackToLobby(s: LobbyState) {
  if (lobby && !s.started && game && game.phase === 'over') {
    game = null;
    sync = null;
    show(lobbyEl);
  }
}

function paintLobby(s: LobbyState) {
  $('#lobby-code').textContent = s.code;
  $('#lobby-title').textContent = s.title || '대기실';
  const size = s.max / 2;
  for (const team of TEAMS) {
    const ol = $<HTMLOListElement>(`#team-${team}`);
    ol.replaceChildren();
    const members = s.players.filter((p) => teamOf(p.team) === team);
    for (let i = 0; i < size; i++) {
      const p = members[i];
      const li = document.createElement('li');
      const name = document.createElement('span');
      const tag = document.createElement('span');
      tag.className = 'tag';
      if (p) {
        if (p.userId === lobby?.me) li.className = 'me';
        name.textContent = `${p.userId === s.host ? '👑 ' : ''}${niceName(p.displayName)}${p.userId === lobby?.me ? ' (나)' : ''}`;
        tag.textContent = p.ready ? '✅ 준비' : '…';
      } else {
        li.className = 'bot';
        name.textContent = `${BREED_NAME[BREEDS[i % BREEDS.length]]} (컴퓨터)`;
      }
      li.append(name, tag);
      ol.append(li);
    }
    // 정원보다 많이 들어간 팀(팀을 바꾼 경우)은 넘친 사람도 보여 준다
    for (const p of members.slice(size)) {
      const li = document.createElement('li');
      li.textContent = `${niceName(p.displayName)} (자리 없음)`;
      ol.append(li);
    }
  }
  const me = s.players.find((p) => p.userId === lobby?.me);
  const host = s.host === lobby?.me;
  const full = (t: Team) => s.players.filter((p) => teamOf(p.team) === t).length >= size;
  const other = me ? (teamOf(me.team) === 'red' ? 'blue' : 'red') : 'red';
  const teamBtn = $<HTMLButtonElement>('#lobby-team');
  teamBtn.disabled = !me || full(other);
  teamBtn.textContent = other === 'red' ? '빨강 팀으로' : '파랑 팀으로';
  const readyBtn = $<HTMLButtonElement>('#lobby-ready');
  readyBtn.textContent = me?.ready ? '준비 취소' : '준비';
  const startBtn = $<HTMLButtonElement>('#lobby-start');
  startBtn.hidden = !host;
  const overfull = TEAMS.some((t) => s.players.filter((p) => teamOf(p.team) === t).length > size);
  const problem = overfull ? '한 팀에 자리가 모자라요. 팀을 바꿔 주세요.' : startProblem(s);
  startBtn.disabled = !!problem;
  $('#lobby-note').textContent = problem ?? (host ? '모두 준비됐어요. 시작을 눌러 주세요!' : '방장이 시작하기를 기다리는 중…');
}

$('#lobby-team').addEventListener('click', () => {
  const me = lobby?.state.players.find((p) => p.userId === lobby?.me);
  if (!lobby || !me) return;
  void lobby.setTeam(teamNo(teamOf(me.team) === 'red' ? 'blue' : 'red')).catch(() => {});
});
$('#lobby-ready').addEventListener('click', () => {
  const me = lobby?.state.players.find((p) => p.userId === lobby?.me);
  if (!lobby || !me) return;
  void lobby.setReady(!me.ready).catch(() => {});
});
$('#lobby-start').addEventListener('click', () => {
  void lobby?.start().catch((e) => ($('#lobby-note').textContent = lobbyErrorText(e)));
});
$('#lobby-leave').addEventListener('click', () => void leaveOnline(''));
$('#lobby-copy').addEventListener('click', async () => {
  const sdk = await connection;
  const code = lobby?.state.code ?? '';
  const link = sdk ? inviteLink(sdk.gameId, code) : '';
  const text = link || code;
  const ok = await navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  );
  $('#lobby-note').textContent = ok ? '초대 링크를 복사했어요. 친구에게 보내 주세요!' : `이 링크를 친구에게 보내 주세요: ${text}`;
});

// ── 채팅 ─────────────────────────────────────────────────
const CHAT_KEEP = 50;
let chat: Chat | null = null;
let chatTicket = 0;
const chatEl = $<HTMLElement>('#chat');
const chatLog = $<HTMLOListElement>('#chat-log');
const chatInput = $<HTMLInputElement>('#chat-input');
const chatSend = $<HTMLButtonElement>('#chat-send');

function chatLine(text: string, cls: string, who?: string) {
  const li = document.createElement('li');
  if (cls) li.className = cls;
  if (who) {
    const b = document.createElement('b');
    b.textContent = who;
    li.append(b);
  }
  li.append(document.createTextNode(text));
  chatLog.append(li);
  while (chatLog.children.length > CHAT_KEEP) chatLog.firstElementChild!.remove();
  chatLog.scrollTop = chatLog.scrollHeight;
}
const showChat = (m: ChatMessage) => {
  const mine = m.from.userId === lobby?.me;
  chatLine(m.text, mine ? 'mine' : '', mine ? undefined : niceName(m.from.displayName));
};

async function openChat(code: string) {
  const ticket = ++chatTicket;
  const sdk = await connection;
  if (!sdk || ticket !== chatTicket) return;
  chatLog.replaceChildren();
  chatEl.hidden = false;
  chatInput.disabled = chatSend.disabled = true;
  chatLine('채팅에 연결하는 중…', 'note');
  try {
    const c = await sdk.joinChat(code);
    if (ticket !== chatTicket) return void c.leave();
    chat = c;
    chatLog.replaceChildren();
    c.history.forEach(showChat);
    c.onMessage(showChat);
    c.onClose(() => {
      if (chat === c) {
        chat = null;
        chatInput.disabled = chatSend.disabled = true;
        chatLine('채팅 연결이 끊겼어요.', 'note');
      }
    });
    chatInput.disabled = chatSend.disabled = false;
  } catch {
    if (ticket === chatTicket) chatLine('채팅에 연결하지 못했어요.', 'note');
  }
}

function closeChat() {
  chatTicket++;
  void chat?.leave();
  chat = null;
  chatEl.hidden = true;
}

async function sendChat() {
  const text = chatInput.value.trim();
  if (!chat || !text) return;
  chatInput.value = '';
  try {
    await chat.send(text);
  } catch (e) {
    chatLine((e as { code?: string }).code === 'RATE_LIMITED' ? '조금 천천히 보내 주세요.' : '보내지 못했어요.', 'note');
  }
}
chatSend.addEventListener('click', () => void sendChat());
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) void sendChat();
  if (e.key === 'Escape') canvas.focus();
});

// 초대 링크로 들어왔으면 바로 그 방으로
if (inviteCode) {
  codeInput.value = normalizeCode(inviteCode);
  joinByCode(inviteCode);
} else if (createInviteRoom) void createRoom(3);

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
  const dt = Math.min((t - last) / 1000, 0.25);
  acc = Math.min(acc + dt, 0.25);
  last = t;
  const g = game ?? demo;
  // 온라인: 방장 시각에 조금씩 맞춘다 (탭이 잠깐 멈췄다 돌아와도 따라잡는다)
  if (game && sync && !sync.isHost && Math.abs(sync.drift) > 0.05) {
    const fix = Math.max(-0.1, Math.min(0.5, sync.drift * 0.3));
    acc = Math.max(-0.1, Math.min(acc + fix, 0.75));
    sync.drift -= fix;
  }
  while (acc >= STEP) {
    acc -= STEP;
    const inputs: Record<string, Input> = {};
    for (const d of g.dogs) {
      if (d.out) continue;
      if (d.control === 'local') inputs[d.id] = myInput();
      else if (d.control === 'bot') inputs[d.id] = botInput(g, d);
    }
    const dashing = g.dogs.find((d) => d.id === meId && g.time < d.dashUntil);
    step(g, inputs);
    if (game && !dashing && g.dogs.find((d) => d.id === meId && g.time < d.dashUntil)) play('dash');
    if (game) {
      sync?.afterStep();
      handleEvents(g, now);
    } else {
      g.events.length = 0;
      if (g.phase === 'over' && g.time - g.phaseAt > 3) demo = createGame(Math.floor(Math.random() * 1e9), demo.dogs);
    }
  }
  if (game && sync) {
    sync.tick();
    sync.smooth(dt);
  }
  dashDust(g, now);
  draw(ctx, g, fx, game ? meId : null, now);
  requestAnimationFrame(frame);
}
canvas.width = W;
canvas.height = H;
canvas.tabIndex = 0;
requestAnimationFrame(frame);
