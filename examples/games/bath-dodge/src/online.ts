// 온라인 팀 대전에서 판 진행을 맞추는 규칙. 화면(DOM) 없이 만들어서 테스트에서 그대로 돌린다.
//
// 누가 무엇을 정하나
// - 공격: 모두 같은 seed로 각자 계산한다 (같은 seed면 같은 공격).
// - 내 강아지: 내 화면에서 움직이고, 맞았는지도 내 화면에서 판정해서 알린다.
// - 컴퓨터 강아지(빈자리·나간 사람): 방장 화면에서 움직이고 판정한다.
// - 쓰러진 강아지 살리기: 쓰러진 강아지를 맡은 화면이 정해서 알린다 (옆에 온 친구 위치는 받은 위치로 본다).
// - 승패: 방장 화면이 정해서 알린다.
import { BREEDS, BREED_NAME, finishGame, knockOut, reviveDog, type Breed, type Game, type Team } from './sim.ts';
import { niceName, type LobbyState, type Sender, type StartInfo } from './lobby.ts';

/** 위치를 1초에 몇 번 보내나 (한 사람당). 로비 SDK tick rate 20보다 작게. */
export const SEND_HZ = 15;
export const TEAMS: Team[] = ['red', 'blue'];
export const teamOf = (n: number | null): Team => (n === 1 ? 'blue' : 'red');
export const teamNo = (t: Team) => (t === 'blue' ? 1 : 0);

/** 강아지 머리 위에 쓸 이름: 앞 8글자 */
export const shortName = (name: string) => Array.from(niceName(name)).slice(0, 8).join('');

export type NetMsg =
  | { k: 'p'; t: number; d: [id: string, x: number, y: number, face: 1 | -1, flags: number][] } // 위치 (flags: 1 움직임, 2 대시)
  | { k: 'out'; id: string } // 이 강아지 목욕 당함
  | { k: 'rev'; id: string; by: string } // 이 강아지를 by가 살림
  | { k: 'over'; w: Team | 'draw' }; // 방장: 판 끝

type DogSpec = Parameters<typeof import('./sim.ts').createGame>[1][number];

/** 시작 정보로 강아지 목록을 만든다. 모든 화면에서 같은 결과가 나와야 한다 (control만 화면마다 다르다). */
export function onlineLineup(state: LobbyState, info: StartInfo, me: string): DogSpec[] {
  const size = Math.max(1, Math.floor(state.max / 2));
  const amHost = state.host === me;
  const players = info.order.map((id) => state.players.find((p) => p.userId === id)).filter((p) => !!p);
  const dogs: DogSpec[] = [];
  for (const team of TEAMS) {
    const members = players.filter((p) => teamOf(p.team) === team).slice(0, size);
    for (let i = 0; i < size; i++) {
      const breed: Breed = BREEDS[i % BREEDS.length];
      const p = members[i];
      if (p) dogs.push({ id: p.userId, name: shortName(p.displayName), breed, team, control: p.userId === me ? 'local' : 'remote' });
      else dogs.push({ id: `bot-${team}-${i}`, name: BREED_NAME[breed], breed, team, control: amHost ? 'bot' : 'remote' });
    }
  }
  return dogs;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** 받은 메시지 모양 검사. 상대 게임이 보낸 값이라 믿지 않는다. */
export function parseNet(v: unknown): NetMsg | null {
  if (!isObj(v)) return null;
  if (v.k === 'p' && isNum(v.t, 0, 1e5) && Array.isArray(v.d) && v.d.length <= 8) {
    const ok = v.d.every((e) => Array.isArray(e) && e.length === 5 && isId(e[0]) && isNum(e[1], -100, 1800) && isNum(e[2], -100, 1100) && (e[3] === 1 || e[3] === -1) && Number.isInteger(e[4]));
    return ok ? (v as NetMsg) : null;
  }
  if (v.k === 'out' && isId(v.id)) return { k: 'out', id: v.id };
  if (v.k === 'rev' && isId(v.id) && isId(v.by)) return { k: 'rev', id: v.id, by: v.by };
  if (v.k === 'over' && (v.w === 'red' || v.w === 'blue' || v.w === 'draw')) return { k: 'over', w: v.w };
  return null;
}

/** 한 판 동안 화면 하나의 온라인 맞추기 */
export class OnlineSync {
  private targets = new Map<string, { x: number; y: number }>();
  private lastSent = -1;
  /** 방장 시각 - 내 시각 (초). 게임 루프가 조금씩 따라잡는 데 쓴다. */
  drift = 0;

  g: Game;
  me: string;
  private host: string;
  private send: (m: NetMsg) => void;

  constructor(g: Game, me: string, host: string, send: (m: NetMsg) => void) {
    this.g = g;
    this.me = me;
    this.host = host;
    this.send = send;
    g.referee = host === me;
  }

  get isHost() {
    return this.host === this.me;
  }

  /** 방장이 바뀌거나 누가 나갔을 때: 사람이 없는 강아지는 (새) 방장 화면의 컴퓨터가 맡는다 */
  setPeople(host: string, present: string[]) {
    this.host = host;
    this.g.referee = host === this.me;
    for (const d of this.g.dogs) {
      if (d.control === 'local') continue;
      const human = present.includes(d.id);
      d.control = !human && this.isHost ? 'bot' : 'remote';
    }
  }

  /** step 바로 뒤, events를 지우기 전에 부른다: 내가 맡은 강아지의 일을 알린다 */
  afterStep() {
    for (const ev of this.g.events) {
      if (ev.type === 'out' && ev.dog.control !== 'remote') this.send({ k: 'out', id: ev.dog.id });
      else if (ev.type === 'revive' && ev.dog.control !== 'remote') this.send({ k: 'rev', id: ev.dog.id, by: ev.by.id });
      else if (ev.type === 'over' && this.isHost) this.send({ k: 'over', w: ev.winner });
    }
  }

  /** 매 프레임: 정해진 간격마다 내가 맡은 강아지 위치를 보낸다 */
  tick() {
    const g = this.g;
    if (g.phase === 'over' || g.time - this.lastSent < 1 / SEND_HZ) return;
    this.lastSent = g.time;
    const d: NetMsg & { k: 'p' } = { k: 'p', t: round2(g.time), d: [] };
    for (const dog of g.dogs) {
      if (dog.control === 'remote') continue;
      d.d.push([dog.id, Math.round(dog.x), Math.round(dog.y), dog.face, (dog.moving ? 1 : 0) | (g.time < dog.dashUntil ? 2 : 0)]);
    }
    if (d.d.length) this.send(d);
  }

  receive(raw: unknown, from: Sender) {
    const m = parseNet(raw);
    if (!m) return;
    const g = this.g;
    const remote = (id: string) => g.dogs.find((d) => d.id === id && d.control === 'remote');
    if (m.k === 'p') {
      if (from.userId === this.host && !this.isHost) this.drift = m.t - g.time;
      for (const [id, x, y, face, flags] of m.d) {
        const d = remote(id);
        if (!d) continue;
        if (!this.targets.has(id)) {
          d.x = x;
          d.y = y;
        }
        this.targets.set(id, { x, y });
        d.face = face;
        d.moving = (flags & 1) !== 0 && !d.out;
        if (flags & 2) d.dashUntil = Math.max(d.dashUntil, g.time + 0.1);
      }
    } else if (m.k === 'out') {
      const d = remote(m.id);
      if (d && g.phase !== 'over') knockOut(g, d);
    } else if (m.k === 'rev') {
      const d = remote(m.id);
      const by = g.dogs.find((o) => o.id === m.by);
      if (d && d.out && by && g.phase !== 'over') reviveDog(g, d, by);
    } else if (m.k === 'over') {
      if (from.userId === this.host && !this.isHost) finishGame(g, m.w);
    }
  }

  /** 받은 위치로 부드럽게 따라간다 (매 프레임) */
  smooth(dt: number) {
    const k = 1 - Math.exp(-dt * 14);
    for (const d of this.g.dogs) {
      const t = this.targets.get(d.id);
      if (!t || d.control !== 'remote') continue;
      const dx = t.x - d.x;
      const dy = t.y - d.y;
      if (Math.hypot(dx, dy) > 260) {
        d.x = t.x;
        d.y = t.y;
      } else {
        d.x += dx * k;
        d.y += dy * k;
      }
    }
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;
