// 온라인 대전: 방 목록 → 로비(준비·시작) → 같은 seed로 각자 판 → 방해줄 주고받기 → 마지막 생존자 승리 → 방장이 reopen.
// 로비 SDK(서버)는 방·방장·시작만 정하고 게임 메시지는 그대로 전달한다. 승패는 모두 같은 규칙(net.ts)으로 각자 계산한다.
import type { Lobby, LobbyState, PlayHub, StartInfo } from '@playhub/game-sdk';
import { ATTACK, W, type Game } from './game.ts';
import { BOARD_SEND_MS, aliveOf, encodeBoard, outcome, parseNet, pickTarget } from './net.ts';
import { uiModule } from './platform';

/** main.ts가 넘겨주는 판 조작 */
export type Hooks = {
  game(): Game;
  /** seed로 새 판 (null이면 혼자 모드로 새 판) */
  begin(seed: number | null): void;
  /** 판을 멈춘다 (이긴 사람의 판) */
  halt(): void;
  draw(c: CanvasRenderingContext2D, cells: string, cell: number): void;
};

type Match = {
  order: string[];
  names: Map<string, string>;
  dead: Set<string>;
  boards: Map<string, { b: string; s: number }>;
  done: boolean;
  winner: string | null;
  lastSent: number;
  lastBoard: string;
};

const ERRORS: Record<string, string> = {
  NO_ROOM: '방을 찾지 못했어요. 코드를 확인해 주세요.',
  ROOM_FULL: '방이 꽉 찼어요.',
  ROOM_STARTED: '이미 시작한 방이에요.',
  NOT_HOST: '방장만 할 수 있어요.',
  NOT_READY: '모두 준비해야 시작할 수 있어요.',
  RATE_LIMITED: '잠시 후 다시 만들어 주세요.',
  INVALID_ARGUMENT: '방 제목을 확인해 주세요.',
};
const errText = (e: unknown) => ERRORS[(e as { code?: string })?.code ?? ''] ?? '연결에 문제가 있어요. 잠시 후 다시 해 주세요.';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const app = document.querySelector<HTMLElement>('.app')!;
const msg = (text: string) => ($('net-msg').textContent = text);

export type View = 'solo' | 'list' | 'lobby' | 'match';

export function setupOnline(sdk: PlayHub, platformOrigin: string, hooks: Hooks) {
  let lobby: Lobby | null = null;
  let match: Match | null = null;
  const me = sdk.user.userId;
  // 방 채팅 칸은 포털 UI SDK가 PlayHub 디자인으로 그린다. 받기 전에 부른 open/close도 순서대로 처리된다.
  const chatView = uiModule.then((ui) => ui?.mountChat(document.getElementById('chat')!, sdk, { theme: 'dark' }) ?? null);
  const chat = {
    open: (code: string) => chatView.then((c) => c?.open(code)),
    close: () => void chatView.then((c) => c?.close()),
  };

  const setView = (v: View) => {
    app.dataset.view = v;
    $('net').hidden = v !== 'list' && v !== 'lobby';
    $('net-list').hidden = v !== 'list';
    $('net-lobby').hidden = v !== 'lobby';
    $('opps').hidden = v !== 'match';
    $('result').hidden = true;
    $('net-back').hidden = v === 'match';
    $('net-back').textContent = v === 'lobby' ? '방 나가기' : '혼자 하기로 돌아가기';
  };

  // ── 방 목록 ──
  async function openList() {
    setView('list');
    msg('');
    const input = $<HTMLInputElement>('room-title');
    if (!input.value) input.value = `${sdk.user.displayName}의 방`.slice(0, 40);
    await refresh();
  }

  async function refresh() {
    const list = $('rooms');
    list.replaceChildren(li('불러오는 중...', 'empty'));
    try {
      const rooms = await sdk.listRooms();
      list.replaceChildren();
      if (!rooms.length) list.append(li('열린 방이 없어요. 방을 만들어 친구를 불러 보세요.', 'empty'));
      for (const r of rooms) {
        const row = li(r.title);
        const count = document.createElement('small');
        count.textContent = `${r.host} · ${r.players}/${r.max}`;
        const join = document.createElement('button');
        join.textContent = '입장';
        join.onclick = () => enter(() => sdk.joinLobby(r.id));
        row.append(count, join);
        list.append(row);
      }
    } catch (e) {
      list.replaceChildren();
      msg(errText(e));
    }
  }

  function li(text: string, className = '') {
    const el = document.createElement('li');
    if (className) el.className = className;
    const span = document.createElement('span');
    span.textContent = text;
    el.append(span);
    return el;
  }

  async function enter(open: () => Promise<Lobby>) {
    msg('들어가는 중...');
    try {
      const l = await open();
      msg('');
      attach(l);
    } catch (e) {
      msg(errText(e));
    }
  }

  // ── 로비 ──
  function attach(l: Lobby) {
    lobby = l;
    l.onLobby((s) => {
      if (lobby !== l) return;
      if (match && !s.started) {
        // 방장이 reopen: 같은 방 대기실로
        match = null;
        hooks.begin(null);
        setView('lobby');
      }
      if (match) checkEnd();
      else renderLobby(s);
    });
    l.onStart((info) => lobby === l && begin(info));
    l.onMessage((data, from) => lobby === l && onNet(data, from.userId));
    l.onClose(() => {
      if (lobby !== l) return;
      chat.close();
      lobby = null;
      match = null;
      hooks.begin(null);
      setView('solo');
    });
    setView('lobby');
    renderLobby(l.state);
    void chat.open(l.state.code);
  }

  function renderLobby(s: LobbyState) {
    if (app.dataset.view !== 'lobby') setView('lobby');
    $('lobby-title').textContent = s.title;
    $('lobby-code').textContent = s.code;
    const list = $('lobby-players');
    list.replaceChildren();
    for (const p of s.players) {
      const row = li(p.userId === me ? `${p.displayName} (나)` : p.displayName);
      if (p.userId === s.host) row.append(tag('방장'));
      row.append(tag(p.ready ? '준비 완료' : '대기', p.ready ? 'ok' : ''));
      list.append(row);
    }
    for (let i = s.players.length; i < s.max; i++) list.append(li('빈자리', 'empty'));
    const mine = s.players.find((p) => p.userId === me);
    $('ready').textContent = mine?.ready ? '준비 취소' : '준비';
    const host = s.host === me;
    const startBtn = $<HTMLButtonElement>('start');
    startBtn.hidden = !host;
    startBtn.disabled = s.players.length < 2 || s.players.some((p) => !p.ready);
    msg(s.players.length < 2 ? '친구가 들어오면 모두 준비 후 방장이 시작해요.' : !host ? '방장이 시작하기를 기다려요.' : startBtn.disabled ? '모두 준비하면 시작할 수 있어요.' : '');
  }

  function tag(text: string, className = '') {
    const el = document.createElement('span');
    el.className = `tag ${className}`;
    el.textContent = text;
    return el;
  }

  // ── 대전 ──
  function begin({ seed, order }: StartInfo) {
    const names = new Map(lobby!.state.players.map((p) => [p.userId, p.displayName]));
    match = { order, names, dead: new Set(), boards: new Map(), done: false, winner: null, lastSent: 0, lastBoard: '' };
    setView('match');
    hooks.begin(seed);
    renderOpps();
  }

  const present = () => new Set(lobby?.state.players.map((p) => p.userId) ?? []);
  const alive = () => (match ? aliveOf(match.order, present(), match.dead) : []);

  function onNet(raw: unknown, from: string) {
    const m = parseNet(raw);
    if (!m || !match || !match.order.includes(from) || from === me) return;
    if (m.t === 'b') {
      match.boards.set(from, { b: m.b, s: m.s });
      if (m.d) match.dead.add(from);
      renderOpps();
      checkEnd();
    } else if (m.to === me && !match.done && !match.dead.has(me)) {
      const hole = Math.floor(Math.random() * W);
      hooks.game().pending.push(...Array(m.n).fill(hole));
    }
  }

  function sendBoard(now: number) {
    const g = hooks.game();
    const b = encodeBoard(g);
    match!.lastSent = now;
    if (b === match!.lastBoard && !g.over) return;
    match!.lastBoard = b;
    void lobby?.send({ t: 'b', b, s: g.score, d: g.over }).catch(() => {});
  }

  function checkEnd() {
    if (!match) return;
    renderOpps();
    const result = outcome(alive());
    if (result.done && !match.done) {
      match.done = true;
      match.winner = result.winner;
      if (result.winner === me) hooks.halt();
    }
    if (match.done || match.dead.has(me)) showResult();
  }

  function showResult() {
    const m = match!;
    const name = (id: string) => m.names.get(id) ?? '친구';
    $('result').hidden = false;
    $('result-title').textContent = !m.done ? '탈락!' : m.winner === me ? '승리!' : m.winner ? '패배' : '무승부';
    $('result-detail').textContent = !m.done
      ? `남은 ${alive().length}명이 끝날 때까지 지켜봐요.`
      : m.winner && m.winner !== me ? `${name(m.winner)} 님이 끝까지 살아남았어요.` : `점수 ${hooks.game().score.toLocaleString('ko-KR')} · 대전 점수는 랭킹에 올라가지 않아요.`;
    const host = lobby?.state.host === me;
    $('again').hidden = !m.done || !host;
    if (m.done && !host) $('result-detail').textContent += ' 방장이 다시 하기를 누르면 대기실로 가요.';
  }

  function renderOpps() {
    if (!match) return;
    const box = $('opps');
    box.replaceChildren();
    const here = present();
    for (const id of match.order) {
      if (id === me) continue;
      const el = document.createElement('div');
      const out = match.dead.has(id) || !here.has(id);
      el.className = out ? 'opp out' : 'opp';
      const canvas = document.createElement('canvas');
      canvas.width = 50;
      canvas.height = 100;
      const state = match.boards.get(id);
      if (state) hooks.draw(canvas.getContext('2d')!, state.b, 5);
      const label = document.createElement('span');
      label.textContent = match.names.get(id) ?? '친구';
      const sub = document.createElement('span');
      sub.textContent = !here.has(id) ? '나감' : match.dead.has(id) ? '탈락' : (state?.s ?? 0).toLocaleString('ko-KR');
      el.append(canvas, label, sub);
      box.append(el);
    }
  }

  // ── 버튼 ──
  $('online').hidden = false;
  $('online').onclick = () => void openList();
  $('refresh').onclick = () => void refresh();
  $('net-back').onclick = () => {
    if (lobby) void lobby.leave().catch(() => {});
    else {
      hooks.begin(null);
      setView('solo');
    }
  };
  $('exit').onclick = () => void lobby?.leave().catch(() => {});
  // 포털 iframe은 allow-forms가 없어서 form 제출 대신 버튼·Enter로 만든다
  $('room-title').onkeydown = (e) => e.key === 'Enter' && $('create').click();
  $('create').onclick = () => {
    const title = $<HTMLInputElement>('room-title').value.trim();
    const max = Number($<HTMLSelectElement>('room-max').value);
    void enter(() => sdk.createRoom({ title, max, teams: 0 }));
  };
  $('ready').onclick = () => {
    const mine = lobby?.state.players.find((p) => p.userId === me);
    if (lobby && mine) void lobby.setReady(!mine.ready).catch((e) => msg(errText(e)));
  };
  $('start').onclick = () => void lobby?.start().catch((e) => msg(errText(e)));
  $('again').onclick = () => void lobby?.reopen().catch((e) => ($('result-detail').textContent = errText(e)));
  $('copy-link').onclick = async () => {
    if (!lobby) return;
    const link = `${platformOrigin}/play/${sdk.gameId}?room=${lobby.state.code}`;
    try {
      await navigator.clipboard.writeText(link);
      msg('초대 링크를 복사했어요.');
    } catch {
      msg(link);
    }
  };

  // 초대 링크(?room=코드)로 들어왔거나 포털의 "친구 초대"(?createRoom=1)로 열렸으면 바로 방으로
  const query = new URLSearchParams(location.search);
  const code = (query.get('room') ?? '').toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(code)) {
    void openList().then(() => enter(() => sdk.joinByCode(code)));
  } else if (query.get('createRoom') === '1') {
    void openList().then(() => enter(() => sdk.createRoom({ title: `${sdk.user.displayName}의 방`.slice(0, 40), max: 2, teams: 0 })));
  }

  return {
    /** 방 목록·대기실 화면: 뒤의 혼자 판은 멈춘다 */
    get waiting() {
      return app.dataset.view === 'list' || app.dataset.view === 'lobby';
    },
    /** 대전 중(아직 결과 전)이면 일시정지·랭킹 저장을 하지 않는다 */
    get active() {
      return !!match;
    },
    /** 줄을 지웠을 때: 2줄 이상이면 상대 하나에게 방해줄 */
    cleared(n: number) {
      if (!match || match.done || !ATTACK[n]) return;
      const to = pickTarget(alive(), me);
      if (to) void lobby?.send({ t: 'atk', to, n: ATTACK[n] }).catch(() => {});
    },
    /** 내 판이 끝났을 때 */
    dead() {
      if (!match || match.dead.has(me)) return;
      match.dead.add(me);
      sendBoard(performance.now());
      checkEnd();
    },
    /** 매 프레임: 미니 보기용 내 판을 초당 10회 이하로 보낸다 */
    tick(now: number) {
      if (match && !match.done && !match.dead.has(me) && now - match.lastSent >= BOARD_SEND_MS) sendBoard(now);
    },
  };
}
