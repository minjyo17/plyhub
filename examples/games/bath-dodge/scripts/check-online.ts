// 온라인 대기실 도우미·판 맞추기 점검: npm test
import assert from 'node:assert/strict';
import { lobbyErrorText, niceName, roomTitle, roomType, startProblem, type LobbyState, type Sender } from '../src/lobby.ts';
import { OnlineSync, onlineLineup, parseNet, shortName, type NetMsg } from '../src/online.ts';
import { botInput, resetBots } from '../src/bot.ts';
import { STEP, createGame, step, type Game, type Input } from '../src/sim.ts';

// 1. 게스트 기본 이름은 짧게
assert.equal(niceName('guest_7bfe306c9a'), '게스트 7bfe');
assert.equal(niceName('  멍멍이 '), '멍멍이');
assert.equal(niceName(''), '친구');
assert.equal(shortName('guest_ABCD1234'), '게스트 abcd');

// 1-1. 방 이름·게임 타입
assert.equal(roomTitle('  같이   놀자 ', 'guest_ab12cd'), '같이 놀자');
assert.equal(roomTitle('', 'guest_ab12cd'), '게스트 ab12의 방');
assert.equal(roomTitle('가'.repeat(30), '멍멍'), '가'.repeat(20));
assert.equal(roomType(4), '2:2');
assert.equal(roomType(6), '3:3');

// 2. 시작 조건 (서버와 같은 규칙: 팀 채우기 옵션 끄면 한 팀에 몰려도 된다)
const base: LobbyState = { id: 'r', code: 'AAAAAA', title: 't', host: 'A', max: 6, teams: 2, teamsMustBeFilled: false, started: false, players: [] };
const pl = (userId: string, team: number, ready = true) => ({ userId, displayName: userId, team, ready });
assert.match(startProblem({ ...base, players: [pl('A', 0)] }) ?? '', /1명 이상/);
assert.match(startProblem({ ...base, players: [pl('A', 0), pl('B', 0, false)] }) ?? '', /준비/);
assert.equal(startProblem({ ...base, players: [pl('A', 0), pl('B', 0)] }), null, 'same team ok');
assert.match(startProblem({ ...base, teamsMustBeFilled: true, players: [pl('A', 0), pl('B', 0)] }) ?? '', /팀마다/);

// 3. SDK 오류 문구
assert.equal(lobbyErrorText({ code: 'ROOM_FULL' }), '방이 꽉 찼어요.');
assert.equal(lobbyErrorText(new Error('x')), '연결을 확인해 주세요.');

// 4. 받은 메시지 검사
assert.equal(parseNet({ k: 'p', t: 1, d: [['a', 1, 2, 1, 0]] })?.k, 'p');
assert.equal(parseNet({ k: 'p', t: 1, d: [['a', 1, 2, 3, 0]] }), null, 'bad face');
assert.equal(parseNet({ k: 'over', w: 'green' }), null);
assert.equal(parseNet('hi'), null);

// 5. 두 화면이 메시지로 한 판을 끝까지 같이 간다: 같은 판 결과·같은 탈락 상태
{
  const state: LobbyState = { ...base, started: true, players: [pl('A', 0), pl('B', 1)] };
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

console.log('check-online: all good');
process.exit(0);
