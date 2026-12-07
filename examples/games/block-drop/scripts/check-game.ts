// game.ts 간단 검증. 실행: npm test
import { ATTACK, GARBAGE, H, W, addGarbage, collides, emptyBoard, ghostRow, hardDrop, makeRng, newGame, rotate, shapeOf, shift, step, type Game } from '../src/game.ts';
import { aliveOf, encodeBoard, outcome, parseNet, pickTarget } from '../src/net.ts';

let fails = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? `  (${extra})` : ''}`);
  if (!ok) fails++;
};
const put = (g: Game, kind: number) => {
  const m = shapeOf(kind);
  g.piece = { kind, m, r: 0, c: 3 };
};

// 1) 7개 봉투: 처음 7개 블록에 7종류가 다 나온다
{
  const g = newGame(makeRng(1));
  const seen = new Set([g.piece.kind]);
  for (let i = 0; i < 6; i++) { seen.add(g.piece.kind); hardDrop(g); }
  seen.add(g.piece.kind);
  check('처음 7개 블록은 7종류', seen.size === 7, [...seen].join(','));
}

// 2) 네 번 돌리면 원래 모양, 시계·반시계는 서로 되돌린다
{
  const g = newGame(makeRng(2));
  put(g, 3); g.piece.r = 5;
  const before = JSON.stringify(g.piece.m);
  for (let i = 0; i < 4; i++) rotate(g, 1);
  const four = JSON.stringify(g.piece.m) === before;
  rotate(g, 1); rotate(g, -1);
  check('회전 4번 = 제자리, CW→CCW = 제자리', four && JSON.stringify(g.piece.m) === before);
}

// 3) 벽에 붙은 세로 I를 돌리면 안쪽으로 밀려서 돈다
{
  const g = newGame(makeRng(3));
  put(g, 1); g.piece.r = 5;
  rotate(g, 1);
  while (shift(g, 1));
  const ok = rotate(g, 1);
  check('벽 차기로 회전', ok && !collides(g.board, g.piece.m, g.piece.r, g.piece.c), `c=${g.piece.c}`);
}

// 4) 벽 밖으로 못 나간다
{
  const g = newGame(makeRng(4));
  put(g, 2);
  for (let i = 0; i < 20; i++) shift(g, -1);
  check('왼쪽 벽에서 멈춤', g.piece.c === 0);
}

// 5) 한 줄 지우기: 맨 아래 9칸 채우고 I를 세워 떨어뜨리면 1줄, 100점(+하드드롭 점수)
{
  const g = newGame(makeRng(5));
  g.board[H - 1] = [1, 1, 1, 1, 1, 1, 1, 1, 1, 0];
  put(g, 1); rotate(g, 1);
  while (shift(g, 1));
  const before = g.score;
  const dropped = (ghostRow(g) - g.piece.r) * 2;
  const cleared = hardDrop(g);
  check('한 줄 지움', cleared === 1 && g.lines === 1, `cleared=${cleared}`);
  check('맨 아래 줄은 I 남은 3칸만', g.board[H - 1].filter(Boolean).length === 1 && g.board[H - 2][W - 1] > 0);
  check('점수 = 100 + 하드드롭', g.score - before === 100 + dropped, `${g.score - before} vs ${100 + dropped}`);
}

// 6) 테트리스(4줄) 800점, 레벨은 10줄마다
{
  const g = newGame(makeRng(6));
  g.lines = 10;
  for (let r = H - 4; r < H; r++) g.board[r] = [1, 1, 1, 1, 1, 1, 1, 1, 1, 0];
  put(g, 1); rotate(g, 1);
  while (shift(g, 1));
  const before = g.score + (ghostRow(g) - g.piece.r) * 2;
  const cleared = hardDrop(g);
  check('4줄 = 800 × 레벨2', cleared === 4 && g.score - before === 1600, `${g.score - before}`);
  check('보드가 비었다', g.board.every((row) => row.every((v) => !v)));
}

// 7) 꽉 차면 끝, 끝난 뒤엔 아무것도 안 움직인다
{
  const g = newGame(makeRng(7));
  let n = 0;
  while (!g.over && n++ < 200) hardDrop(g);
  const score = g.score;
  check('가운데로만 쌓으면 게임 오버', g.over, `${n}개`);
  check('끝난 뒤 입력 무시', !shift(g, 1) && !rotate(g) && hardDrop(g) === 0 && !step(g).locked && g.score === score);
}

// 8) 소프트 드롭 1칸 1점, 바닥에서 step하면 붙는다
{
  const g = newGame(makeRng(8));
  g.board = emptyBoard();
  const s = g.score;
  step(g, true);
  check('소프트 드롭 1점', g.score === s + 1);
  let guard = 0;
  while (!step(g).locked && guard++ < 50);
  check('바닥에서 붙고 다음 블록', g.board.some((row) => row.some(Boolean)) && g.piece.r <= 0);
}

// 9) 대전: 같은 seed면 같은 블록 순서
{
  const a = newGame(makeRng(42)), b = newGame(makeRng(42));
  const seq = (g: Game) => Array.from({ length: 20 }, () => (hardDrop(g), g.piece.kind)).join('');
  check('같은 seed = 같은 블록 순서', seq(a) === seq(b));
}

// 10) 방해줄: 2줄 이상부터 보내고, 다음 블록이 붙을 때 아래에서 올라온다
{
  check('보내는 방해줄 1·2·3·4줄 → 0·1·2·4', ATTACK.slice(1).join() === '0,1,2,4');
  const g = newGame(makeRng(10));
  g.pending.push(3, 3);
  hardDrop(g);
  const bottom = g.board[H - 1];
  check('방해줄 2줄이 바닥에 생김', g.board[H - 2].every((v, c) => (c === 3 ? v === 0 : v === GARBAGE)) && bottom[3] === 0 && bottom.filter((v) => v === GARBAGE).length === W - 1);
  check('받은 방해줄은 비워짐', g.pending.length === 0 && !g.over);
  const full = newGame(makeRng(11));
  full.board[0][0] = 1;
  addGarbage(full, [5]);
  check('꼭대기 블록이 밀려나면 끝', full.over);
}

// 11) 대전 메시지 검사와 승패
{
  const g = newGame(makeRng(12));
  const b = encodeBoard(g);
  check('판 문자열 200자, 떨어지는 블록 포함', b.length === W * H && /[1-7]/.test(b));
  check('정상 메시지 통과', !!parseNet({ t: 'b', b, s: 10, d: false }) && !!parseNet({ t: 'atk', to: 'u1', n: 4 }));
  check(
    '이상한 메시지 거절',
    [null, [], { t: 'b', b: 'x', s: 0, d: false }, { t: 'b', b, s: -1, d: false }, { t: 'atk', to: 'u1', n: 9 }, { t: 'atk', to: 1, n: 1 }, { t: '?' }].every((v) => parseNet(v) === null),
  );
  const order = ['a', 'b', 'c'];
  const here = new Set(order);
  check('셋 다 살아 있으면 계속', !outcome(aliveOf(order, here, new Set())).done);
  check('한 명 남으면 승자', outcome(aliveOf(order, here, new Set(['a', 'c']))).winner === 'b');
  here.delete('b');
  check('나간 사람은 탈락으로 본다', outcome(aliveOf(order, here, new Set(['a']))).winner === 'c');
  check('모두 끝나면 무승부', (({ done, winner }) => done && winner === null)(outcome(aliveOf(order, here, new Set(['a', 'c'])))));
  check('방해줄 대상은 나를 뺀 생존자', pickTarget(['a', 'b'], 'a') === 'b' && pickTarget(['a'], 'a') === null);
}

if (fails) {
  console.log(`\n${fails}개 실패`);
  process.exit(1);
}
console.log('\n전부 통과');
