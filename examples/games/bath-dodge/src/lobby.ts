// 대기실(로비). 연호님이 만드는 "로비 SDK"와 같은 모양으로 만든다.
// 지금은 서버 로비가 없어서, 기존 실시간 방(sdk.joinRoom, relay)을 이용해 방장 컴퓨터가 대기실 상태를 들고 있는다.
// 로비 SDK가 나오면 openRelayLobby만 SDK 호출로 바꾸고, 게임 코드는 그대로 둔다.
//
// 방장이 하는 일: 사람 목록·팀·준비 상태를 정하고 모두에게 알린다. 시작할 때 seed와 순서(order)를 정해 보낸다.
// 방장이 나가면 남은 사람 중 가장 먼저 들어온 사람이 방장이 된다 (모두 같은 목록을 갖고 있어서 따로 정하지 않아도 같은 답이 나온다).

export type LobbyPlayer = { userId: string; displayName: string; team: number | null; ready: boolean };
export type LobbyState = {
  id: string;
  code: string;
  title: string;
  host: string; // 방장 userId
  max: number;
  teams: number; // 0이면 팀 없음
  started: boolean;
  players: LobbyPlayer[]; // 들어온 순서
};
export type StartInfo = { seed: number; order: string[] };
export type Sender = { userId: string; displayName: string };

export type LobbyErrorCode = 'NO_ROOM' | 'ROOM_FULL' | 'ROOM_STARTED' | 'NOT_HOST' | 'NOT_READY' | 'TIMEOUT';
export class LobbyError extends Error {
  code: LobbyErrorCode;
  constructor(code: LobbyErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** 게임이 쓰는 대기실. 연호님 로비 SDK의 lobby 객체와 같은 모양. */
export interface Lobby {
  readonly me: string;
  readonly state: LobbyState;
  onLobby(fn: (s: LobbyState) => void): () => void;
  setReady(ready: boolean): Promise<void>;
  setTeam(team: number): Promise<void>;
  start(): Promise<void>; // 방장만
  /** 판이 끝난 뒤 모두 대기실로 (방장만). 로비 SDK에 없으면 요청할 것. */
  reopen(): Promise<void>;
  onStart(fn: (info: StartInfo) => void): () => void;
  send(data: object): Promise<void>;
  onMessage(fn: (data: unknown, from: Sender) => void): () => void;
  onClose(fn: () => void): () => void;
  leave(): Promise<void>;
}

/** 지금 SDK의 Room에서 쓰는 부분만 (테스트에서 가짜 방을 넣을 수 있게) */
export interface RelayRoom {
  readonly code: string;
  readonly others: Sender[];
  send(data: object): Promise<void>;
  leave(): Promise<void>;
  onMessage(fn: (data: unknown, from: Sender) => void): () => void;
  onPlayers(fn: (change: { joined: Sender[]; left: Sender[] }) => void): () => void;
  onClose(fn: () => void): () => void;
}

export type LobbyRules = { title: string; max: number; teams: number };

/** 시작 조건 (로비 SDK 요구사항과 같게): 2명 이상, 전원 준비, 팀 게임이면 팀마다 1명 이상 */
export function startProblem(s: LobbyState): string | null {
  if (s.players.length < 2) return '친구가 1명 이상 들어와야 시작할 수 있어요.';
  if (s.players.some((p) => !p.ready)) return '모두 준비해야 시작할 수 있어요.';
  if (s.teams > 0) for (let t = 0; t < s.teams; t++) if (!s.players.some((p) => p.team === t)) return '팀마다 1명 이상 있어야 해요.';
  return null;
}

/** 새로 들어온 사람의 팀: 사람이 적은 팀 */
function emptierTeam(s: LobbyState): number | null {
  if (!s.teams) return null;
  let best = 0;
  for (let t = 1; t < s.teams; t++) if (count(s, t) < count(s, best)) best = t;
  return best;
}
const count = (s: LobbyState, t: number) => s.players.filter((p) => p.team === t).length;

// ── 방 안에서 주고받는 대기실 메시지 (게임 메시지는 { t: 'g', d } 로 감싼다) ──
type Wire =
  | { t: 'L'; s: LobbyState } // 방장 → 모두: 대기실 상태
  | { t: 'ready'; v: boolean } // → 방장
  | { t: 'team'; v: number } // → 방장
  | { t: 'start'; seed: number; order: string[] } // 방장 → 모두
  | { t: 'deny'; to: string; code: LobbyErrorCode } // 방장 → 들어오려던 사람
  | { t: 'hi' } // 들어온 사람 → 방장: 상태를 (다시) 보내 달라 (내 귀가 열리기 전에 보낸 상태를 놓쳤을 수 있다)
  | { t: 'g'; d: unknown }; // 게임 메시지

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function isState(v: unknown): v is LobbyState {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.code, 12) || typeof v.title !== 'string' || !isStr(v.host)) return false;
  if (!Number.isInteger(v.max) || !Number.isInteger(v.teams) || typeof v.started !== 'boolean' || !Array.isArray(v.players)) return false;
  return v.players.every(
    (p) => isObj(p) && isStr(p.userId) && typeof p.displayName === 'string' && (p.team === null || Number.isInteger(p.team)) && typeof p.ready === 'boolean',
  );
}

/**
 * 기존 실시간 방 위에 대기실을 연다.
 * create=true: 방장으로 만든다 (방에 아무도 없어야 한다).
 * create=false: 코드로 들어간다. 방장이 대기실 상태를 보내 줄 때까지 기다린다.
 */
export async function openRelayLobby(
  room: RelayRoom,
  me: Sender,
  opts: { create: true; rules: LobbyRules } | { create: false; timeoutMs?: number },
): Promise<Lobby> {
  let state!: LobbyState;
  let closed = false;
  const lobbyFns = new Set<(s: LobbyState) => void>();
  const startFns = new Set<(i: StartInfo) => void>();
  const msgFns = new Set<(d: unknown, f: Sender) => void>();
  const closeFns = new Set<() => void>();
  // 방에 실제로 있는 사람 (나 포함). 방장이 상태를 만들 때 쓴다.
  const present = new Map<string, Sender>([[me.userId, me], ...room.others.map((p) => [p.userId, p] as const)]);

  const isHost = () => state.host === me.userId;
  const send = (w: Wire) => room.send(w);
  const emit = () => {
    const snap = structuredClone(state);
    for (const fn of lobbyFns) fn(snap);
  };
  // 방장: 상태를 바꾸고 모두에게 알린다
  const publish = () => {
    emit();
    void send({ t: 'L', s: state }).catch(() => {});
  };

  const fail = (code: LobbyErrorCode, message: string) => new LobbyError(code, message);

  // 방장이 아니게 되거나 방장이 나갔을 때: 남은 사람 중 가장 먼저 들어온 사람이 이어받는다
  const handOver = () => {
    state.players = state.players.filter((p) => present.has(p.userId));
    if (!state.players.some((p) => p.userId === state.host) && state.players.length) {
      state.host = state.players[0].userId;
      if (isHost()) publish();
      else emit();
    }
  };

  const onWire = (raw: unknown, from: Sender) => {
    if (closed || !isObj(raw)) return;
    const w = raw as Wire;
    if (w.t === 'L') {
      // 방장이 보낸 상태만 믿는다 (처음에는 방장을 모르니 받아들인다)
      if (!isState(w.s) || (state && from.userId !== state.host && present.has(state.host))) return;
      if (!w.s.players.some((p) => p.userId === me.userId)) return;
      state = w.s;
      emit();
      return;
    }
    if (w.t === 'g') {
      if (state?.started) for (const fn of msgFns) fn(w.d, from);
      return;
    }
    if (w.t === 'start') {
      if (!state || from.userId !== state.host || !Number.isInteger(w.seed) || !Array.isArray(w.order)) return;
      state.started = true;
      emit();
      for (const fn of startFns) fn({ seed: w.seed, order: w.order.filter((id): id is string => isStr(id)) });
      return;
    }
    if (w.t === 'deny') {
      if (w.to === me.userId && !state) pendingDeny?.(w.code);
      return;
    }
    if (w.t === 'hi') {
      if (state && isHost()) publish();
      return;
    }
    if (!state || !isHost() || state.started) return;
    const p = state.players.find((q) => q.userId === from.userId);
    if (!p) return;
    if (w.t === 'ready' && typeof w.v === 'boolean') p.ready = w.v;
    else if (w.t === 'team' && Number.isInteger(w.v) && w.v >= 0 && w.v < state.teams) {
      p.team = w.v;
      p.ready = false;
    } else return;
    publish();
  };

  room.onPlayers(({ joined, left }) => {
    if (closed) return;
    for (const p of joined) present.set(p.userId, p);
    for (const p of left) present.delete(p.userId);
    if (!state) return;
    if (isHost()) {
      for (const p of joined) {
        if (state.players.some((q) => q.userId === p.userId)) continue;
        if (state.started) void send({ t: 'deny', to: p.userId, code: 'ROOM_STARTED' }).catch(() => {});
        else if (state.players.length >= state.max) void send({ t: 'deny', to: p.userId, code: 'ROOM_FULL' }).catch(() => {});
        else state.players.push({ userId: p.userId, displayName: p.displayName, team: emptierTeam(state), ready: false });
      }
    }
    const hostLeft = left.some((p) => p.userId === state.host);
    state.players = state.players.filter((p) => present.has(p.userId));
    if (hostLeft) handOver();
    else if (isHost()) publish();
    else emit();
  });
  room.onMessage(onWire);
  room.onClose(() => {
    if (closed) return;
    closed = true;
    for (const fn of closeFns) fn();
  });

  let pendingDeny: ((code: LobbyErrorCode) => void) | null = null;

  if (opts.create) {
    if (room.others.length) throw fail('NO_ROOM', '이미 쓰고 있는 코드예요.');
    state = {
      id: room.code,
      code: room.code,
      title: opts.rules.title,
      host: me.userId,
      max: opts.rules.max,
      teams: opts.rules.teams,
      started: false,
      players: [{ userId: me.userId, displayName: me.displayName, team: opts.rules.teams ? 0 : null, ready: false }],
    };
  } else {
    if (!room.others.length) throw fail('NO_ROOM', '그 코드의 방을 찾지 못했어요.');
    // 방장이 나를 목록에 넣은 상태를 보내 주거나, 거절할 때까지 기다린다
    await new Promise<void>((resolve, reject) => {
      const ok = () => {
        done();
        resolve();
      };
      const done = () => {
        clearTimeout(timer);
        lobbyFns.delete(ok);
        pendingDeny = null;
      };
      const timer = setTimeout(() => {
        done();
        reject(fail('TIMEOUT', '방장의 응답이 없어요.'));
      }, opts.timeoutMs ?? 5000);
      pendingDeny = (code) => {
        done();
        reject(fail(code, code === 'ROOM_FULL' ? '방이 꽉 찼어요.' : '이미 시작한 방이에요.'));
      };
      lobbyFns.add(ok);
      void send({ t: 'hi' }).catch(() => {});
    });
  }

  const lobby: Lobby = {
    me: me.userId,
    get state() {
      return structuredClone(state);
    },
    onLobby(fn) {
      lobbyFns.add(fn);
      return () => lobbyFns.delete(fn);
    },
    async setReady(ready) {
      if (state.started) throw fail('ROOM_STARTED', '이미 시작했어요.');
      if (isHost()) {
        state.players.find((p) => p.userId === me.userId)!.ready = ready;
        publish();
      } else await send({ t: 'ready', v: ready });
    },
    async setTeam(team) {
      if (state.started) throw fail('ROOM_STARTED', '이미 시작했어요.');
      if (!Number.isInteger(team) || team < 0 || team >= state.teams) return;
      if (isHost()) {
        const p = state.players.find((q) => q.userId === me.userId)!;
        p.team = team;
        p.ready = false;
        publish();
      } else await send({ t: 'team', v: team });
    },
    async start() {
      if (!isHost()) throw fail('NOT_HOST', '방장만 시작할 수 있어요.');
      const problem = startProblem(state);
      if (problem) throw fail('NOT_READY', problem);
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const order = state.players.map((p) => p.userId);
      state.started = true;
      publish();
      await send({ t: 'start', seed, order });
      for (const fn of startFns) fn({ seed, order });
    },
    async reopen() {
      if (!isHost()) throw fail('NOT_HOST', '방장만 대기실을 다시 열 수 있어요.');
      state.started = false;
      for (const p of state.players) p.ready = false;
      publish();
    },
    onStart(fn) {
      startFns.add(fn);
      return () => startFns.delete(fn);
    },
    send: (data) => send({ t: 'g', d: data }),
    onMessage(fn) {
      msgFns.add(fn);
      return () => msgFns.delete(fn);
    },
    onClose(fn) {
      closeFns.add(fn);
      return () => closeFns.delete(fn);
    },
    async leave() {
      if (closed) return;
      closed = true;
      await room.leave().catch(() => {});
      for (const fn of closeFns) fn();
    },
  };
  if (opts.create) publish();
  return lobby;
}
