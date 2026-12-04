// 규칙 점검: npm test
import assert from 'node:assert/strict';
import { ARENA, BREAK_TIME, ROUNDS, ROUND_TIME, STEP, createGame, hits, knockOut, schedule, scoreOf, step, type Game, type Input } from '../src/sim.ts';
import { botInput } from '../src/bot.ts';

const lineup = (n: number, control: 'bot' | 'local' = 'bot') => [
  ...Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: 'r', breed: 'kong' as const, team: 'red' as const, control })),
  ...Array.from({ length: n }, (_, i) => ({ id: `b${i}`, name: 'b', breed: 'bori' as const, team: 'blue' as const, control })),
];
const run = (g: Game, secs: number, inputs: (g: Game) => Record<string, Input> = () => ({})) => {
  for (let i = 0; i < secs / STEP && g.phase !== 'over'; i++) step(g, inputs(g));
};

// 1. 같은 seed면 같은 공격, 다른 seed면 다른 공격
for (let r = 0; r < ROUNDS.length; r++) {
  const a = schedule(42, r);
  assert.deepEqual(a, schedule(42, r), `round ${r} deterministic`);
  assert.notDeepEqual(a, schedule(43, r), `round ${r} differs by seed`);
  assert.ok(a.length >= 10, `round ${r} has attacks (${a.length})`);
  for (const x of a) {
    assert.ok(x.t >= 0 && x.t < ROUND_TIME, 'attack inside round');
    if ('x' in x && x.kind !== 'bubble') assert.ok(x.x >= ARENA.x0 && x.x <= ARENA.x1, 'attack inside yard');
  }
}

// 2. 물줄기·물방울 판정
const beam = { kind: 'beam' as const, t: 1, warn: 1, dur: 1, axis: 'h' as const, pos: 500, half: 30 };
assert.equal(hits(beam, 800, 500, 1.5), false, 'warning does not hit');
assert.equal(hits(beam, 800, 500, 2.5), true, 'beam hits');
assert.equal(hits(beam, 800, 600, 2.5), false, 'beam misses far dog');
const drop = { kind: 'drop' as const, t: 0, warn: 1, x: 500, y: 500, r: 50 };
assert.equal(hits(drop, 520, 510, 1.1), true, 'drop hits on landing');
assert.equal(hits(drop, 520, 510, 2), false, 'splash is short');

// 3. 가만히 서 있는 강아지는 결국 목욕 당한다 → 판이 끝난다
{
  const g = createGame(7, lineup(2, 'local'));
  run(g, BREAK_TIME + ROUND_TIME * 4 + 5);
  assert.equal(g.phase, 'over', 'game ends');
  assert.ok(g.dogs.some((d) => d.out), 'idle dogs get hit');
}

// 4. 탈락한 팀원 옆에 서 있으면 살아난다
{
  const g = createGame(9, lineup(2, 'local'));
  g.attacks = [];
  run(g, BREAK_TIME + 0.1);
  const [a, b] = g.dogs.filter((d) => d.team === 'red');
  knockOut(g, a);
  b.x = a.x + 10;
  b.y = a.y;
  run(g, 1.5);
  assert.equal(a.out, false, 'revived');
  assert.equal(b.revives, 1, 'revive counted');
  assert.ok(scoreOf(g, b) >= 100, 'revive gives score');
}

// 5. 컴퓨터끼리 여러 판 끝까지 돌려도 에러 없이 끝나고, 피하는 봇이 가만히 있는 강아지보다 오래 버틴다
{
  let botWins = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = createGame(seed, [
      ...lineup(3).filter((d) => d.team === 'red'),
      ...lineup(3, 'local').filter((d) => d.team === 'blue'),
    ]);
    run(g, BREAK_TIME * 4 + ROUND_TIME * 4 + 5, (g) => Object.fromEntries(g.dogs.filter((d) => d.control === 'bot' && !d.out).map((d) => [d.id, botInput(g, d)])));
    assert.equal(g.phase, 'over', `seed ${seed} ends`);
    if (g.winner === 'red') botWins++;
    console.log(`seed ${seed}: round ${g.round + 1}, winner ${g.winner}, bots alive ${g.dogs.filter((d) => d.team === 'red' && !d.out).length}`);
  }
  assert.ok(botWins >= 5, `bots dodge (won ${botWins}/6)`);
}

console.log('check-sim: all good');
