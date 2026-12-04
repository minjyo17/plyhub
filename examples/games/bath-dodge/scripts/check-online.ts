// 온라인 대기실·판 맞추기 점검 (가짜 방으로): npm test
import assert from 'node:assert/strict';
import { LobbyError, openRelayLobby, type Lobby, type RelayRoom, type Sender, type StartInfo } from '../src/lobby.ts';
import { OnlineSync, onlineLineup, parseNet, type NetMsg } from '../src/online.ts';
import { botInput, resetBots } from '../src/bot.ts';
import { STEP, createGame, step, type Game, type Input } from '../src/sim.ts';

// ── 가짜 relay 방: 보낸 사람 빼고 전달, 들어오고 나가면 알림 ──
type Member = { who: Sender; msg: Set<(d: unknown, f: Sender) => void>; ppl: Set<(c: { joined: Sender[]; left: Sender[] }) => void>; close: Set<() => void> };
const hubs = new Map<string, Member[]>();
const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeJoin(code: string, who: Sender): RelayRoom {
  const list = hubs.get(code) ?? [];
  hubs.set(code, list);
  const others = list.map((m) => m.who);
  const me: Member = { who, msg: new Set(), ppl: new Set(), close: new Set() };
  for (const m of list) setTimeout(() => m.ppl.forEach((f) => f({ joined: [who], left: [] })), 0);
  list.push(me);
  return {
    code,
    others,
    async send(data) {
      const text = JSON.stringify(data);
      assert.ok(text.length <= 4096, 'message fits');
      for (const m of list) if (m !== me) setTimeout(() => m.msg.forEach((f) => f(JSON.parse(text), who)), 0);
    },
    async leave() {
      list.splice(list.indexOf(me), 1);
      for (const m of list) setTimeout(() => m.ppl.forEach((f) => f({ joined: [], left: [who] })), 0);
    },
    onMessage: (f) => (me.msg.add(f), () => me.msg.delete(f)),
    onPlayers: (f) => (me.ppl.add(f), () => me.ppl.delete(f)),
    onClose: (f) => (me.close.add(f), () => me.close.delete(f)),
  };
}
const user = (n: string): Sender => ({ userId: `u-${n}`, displayName: n });
const rules = { title: '테스트', max: 4, teams: 2 };

// 1. 방 만들기 → 코드로 들어오기 → 팀이 고르게 나뉜다
const host = await openRelayLobby(fakeJoin('AAAAAA', user('a')), user('a'), { create: true, rules });
const b = await openRelayLobby(fakeJoin('AAAAAA', user('b')), user('b'), { create: false });
await tick();
assert.deepEqual(b.state.players.map((p) => [p.userId, p.team]), [['u-a', 0], ['u-b', 1]], 'joiner gets state, other team');
assert.equal(b.state.host, 'u-a');

// 2. 없는 코드 → NO_ROOM
await assert.rejects(openRelayLobby(fakeJoin('ZZZZZZ', user('x')), user('x'), { create: false }), (e: unknown) => e instanceof LobbyError && e.code === 'NO_ROOM');

// 3. 전원 준비 전 시작 거절, 방장 아니면 시작 거절
await assert.rejects(host.start(), (e: unknown) => e instanceof LobbyError && e.code === 'NOT_READY');
await assert.rejects(b.start(), (e: unknown) => e instanceof LobbyError && e.code === 'NOT_HOST');

// 4. 팀 바꾸기·준비가 방장을 거쳐 모두에게 보인다
const c = await openRelayLobby(fakeJoin('AAAAAA', user('c')), user('c'), { create: false });
await tick();
await c.setTeam(0);
await tick();
await tick();
assert.equal(host.state.players.find((p) => p.userId === 'u-c')!.team, 0, 'team change reaches host');
assert.equal(b.state.players.find((p) => p.userId === 'u-c')!.team, 0, 'team change reaches others');

// 5. 정원 초과 거절
await openRelayLobby(fakeJoin('AAAAAA', user('d')), user('d'), { create: false });
await assert.rejects(openRelayLobby(fakeJoin('AAAAAA', user('e')), user('e'), { create: false }), (e: unknown) => e instanceof LobbyError && e.code === 'ROOM_FULL');
await tick();
assert.equal(host.state.players.length, 4, 'full room keeps 4');

// 6. 한 명이라도 준비 안 하면 시작 못 한다
const all = [host, b, c];
// d는 위에서 만든 4번째 사람: host 목록에서 찾아 준비시킨다
for (const l of all) await l.setReady(true);
await tick();
await tick();
const dReady = host.state.players.find((p) => p.userId === 'u-d')!;
assert.equal(dReady.ready, false);
await assert.rejects(host.start(), (e: unknown) => e instanceof LobbyError && e.code === 'NOT_READY');

// 7. 방장이 나가면 남은 사람 중 먼저 들어온 사람이 방장
const room2Host = await openRelayLobby(fakeJoin('BBBBBB', user('h')), user('h'), { create: true, rules });
const p2 = await openRelayLobby(fakeJoin('BBBBBB', user('p')), user('p'), { create: false });
const q2 = await openRelayLobby(fakeJoin('BBBBBB', user('q')), user('q'), { create: false });
await tick();
await room2Host.leave();
await tick();
await tick();
assert.equal(p2.state.host, 'u-p', 'host handed to earliest');
assert.equal(q2.state.host, 'u-p', 'everyone agrees on new host');
assert.deepEqual(q2.state.players.map((p) => p.userId), ['u-p', 'u-q']);

// 8. 시작하면 모두 같은 seed/order를 받고, 시작한 방에는 못 들어온다
const got: StartInfo[] = [];
q2.onStart((i) => got.push(i));
p2.onStart((i) => got.push(i));
await p2.setReady(true);
await q2.setReady(true);
await tick();
await tick();
await p2.start();
await tick();
assert.equal(got.length, 2);
assert.deepEqual(got[0], got[1], 'same seed and order');
await assert.rejects(openRelayLobby(fakeJoin('BBBBBB', user('late')), user('late'), { create: false }), (e: unknown) => e instanceof LobbyError && e.code === 'ROOM_STARTED');

// 9. 게임 메시지: 보낸 사람 빼고 전달, from은 방이 채운다
const seen: [unknown, string][] = [];
q2.onMessage((d, f) => seen.push([d, f.userId]));
await p2.send({ k: 'out', id: 'x' });
await tick();
assert.deepEqual(seen, [[{ k: 'out', id: 'x' }, 'u-p']]);

// 10. 받은 메시지 검사
assert.equal(parseNet({ k: 'p', t: 1, d: [['a', 1, 2, 1, 0]] })?.k, 'p');
assert.equal(parseNet({ k: 'p', t: 1, d: [['a', 1, 2, 3, 0]] }), null, 'bad face');
assert.equal(parseNet({ k: 'over', w: 'green' }), null);
assert.equal(parseNet('hi'), null);

// 11. 두 화면이 메시지로 한 판을 끝까지 같이 간다: 같은 판 결과·같은 탈락 상태
{
  const state = { ...p2.state, max: 6, players: [{ userId: 'A', displayName: '에이', team: 0, ready: true }, { userId: 'B', displayName: '비', team: 1, ready: true }], host: 'A' };
  const info = { seed: 77, order: ['A', 'B'] };
  const queues: Record<string, [NetMsg, Sender][]> = { A: [], B: [] };
  const mk = (me: string) => {
    const g = createGame(info.seed, onlineLineup(state, info, me));
    const other = me === 'A' ? 'B' : 'A';
    const sync = new OnlineSync(g, me, 'A', (m) => queues[other].push([JSON.parse(JSON.stringify(m)), { userId: me, displayName: me }]));
    return { g, sync };
  };
  const A = mk('A');
  const B = mk('B');
  assert.deepEqual(A.g.dogs.map((d) => d.id), B.g.dogs.map((d) => d.id), 'same lineup');
  assert.equal(A.g.dogs.filter((d) => d.control === 'bot').length, 4, 'host runs 4 bots');
  assert.equal(B.g.dogs.filter((d) => d.control === 'bot').length, 0, 'guest runs no bots');
  resetBots();
  const frame = (s: { g: Game; sync: OnlineSync }, me: string) => {
    for (const [m, f] of queues[me].splice(0)) s.sync.receive(m, f);
    const inputs: Record<string, Input> = {};
    for (const d of s.g.dogs) if (!d.out && d.control !== 'remote') inputs[d.id] = botInput(s.g, d); // 사람 자리도 봇이 대신 움직인다
    step(s.g, inputs);
    s.sync.afterStep();
    s.g.events.length = 0;
    s.sync.tick();
    s.sync.smooth(STEP);
  };
  for (let i = 0; i < 60 * 120 && (A.g.phase !== 'over' || B.g.phase !== 'over'); i++) {
    frame(A, 'A');
    frame(B, 'B');
  }
  assert.equal(A.g.phase, 'over', 'host ends');
  assert.equal(B.g.phase, 'over', 'guest ends by host');
  assert.equal(A.g.winner, B.g.winner, 'same winner');
  assert.deepEqual(A.g.dogs.map((d) => d.out), B.g.dogs.map((d) => d.out), 'same knocked-out dogs');
  console.log(`online sim: round ${A.g.round + 1}, winner ${A.g.winner}, out ${A.g.dogs.filter((d) => d.out).length}/6`);

  // 방장이 나가면 남은 화면이 컴퓨터 강아지를 이어받는다
  B.sync.setPeople('B', ['B']);
  assert.equal(B.g.dogs.filter((d) => d.control === 'bot').length, 5, 'new host takes over bots and the left player');
}

void ({} as Lobby);
console.log('check-online: all good');
process.exit(0);
