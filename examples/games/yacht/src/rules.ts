export const CATEGORIES = [
  { id: 'ones', name: '에이스', detail: '1이 나온 주사위의 합', short: '1의 합', face: 1 },
  { id: 'twos', name: '듀얼', detail: '2가 나온 주사위의 합', short: '2의 합', face: 2 },
  { id: 'threes', name: '트리플', detail: '3이 나온 주사위의 합', short: '3의 합', face: 3 },
  { id: 'fours', name: '쿼드', detail: '4가 나온 주사위의 합', short: '4의 합', face: 4 },
  { id: 'fives', name: '펜타', detail: '5가 나온 주사위의 합', short: '5의 합', face: 5 },
  { id: 'sixes', name: '헥사', detail: '6이 나온 주사위의 합', short: '6의 합', face: 6 },
  { id: 'threeKind', name: '쓰리 오브 어 카인드', detail: '같은 눈 3개 이상이면 모든 주사위의 합', short: '같은 눈 3개 이상', face: 0 },
  { id: 'fourKind', name: '포 오브 어 카인드', detail: '같은 눈 4개 이상이면 모든 주사위의 합', short: '같은 눈 4개 이상', face: 0 },
  { id: 'fullHouse', name: '풀하우스', detail: '같은 눈 3개 + 다른 같은 눈 2개면 25점', short: '3개 + 2개', face: 0 },
  { id: 'smallStraight', name: '스몰 스트레이트', detail: '연속된 눈 4종류가 있으면 30점', short: '연속된 눈 4개', face: 0 },
  { id: 'largeStraight', name: '라지 스트레이트', detail: '연속된 눈 5종류면 40점', short: '연속된 눈 5개', face: 0 },
  { id: 'yacht', name: '요트', detail: '주사위 5개가 모두 같은 눈이면 50점', short: '같은 눈 5개', face: 0 },
  { id: 'chance', name: '찬스', detail: '조건 없이 모든 주사위의 합', short: '모든 눈의 합', face: 0 },
] as const
export type Category = typeof CATEGORIES[number]['id']
export type Scorecard = Partial<Record<Category, number>>
export interface GameState { dice: number[]; held: boolean[]; rolls: number; scores: Scorecard }

export function newGame(): GameState {
  return { dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false], rolls: 0, scores: {} }
}
export const isFinished = (state: GameState) => CATEGORIES.every(({ id }) => state.scores[id] !== undefined)
export const completedTurns = (state: GameState) => CATEGORIES.filter(({ id }) => state.scores[id] !== undefined).length
export function totals(scores: Scorecard) {
  const upper = CATEGORIES.slice(0, 6).reduce((sum, { id }) => sum + (scores[id] ?? 0), 0)
  const bonus = upper >= 63 ? 35 : 0
  const total = CATEGORIES.reduce((sum, { id }) => sum + (scores[id] ?? 0), bonus)
  return { upper, bonus, total }
}
export function scoreDice(dice: readonly number[], category: Category): number {
  if (dice.length !== 5 || dice.some(value => !Number.isInteger(value) || value < 1 || value > 6)) throw new Error('주사위 5개를 먼저 굴려 주세요.')
  const counts = Array.from({ length: 7 }, (_, face) => dice.filter(value => value === face).length)
  const sum = dice.reduce((total, value) => total + value, 0)
  const entry = CATEGORIES.find(({ id }) => id === category)
  if (!entry) throw new Error('알 수 없는 점수 항목입니다.')
  if (entry.face) return counts[entry.face]! * entry.face
  switch (category) {
    case 'threeKind': return Math.max(...counts) >= 3 ? sum : 0
    case 'fourKind': return Math.max(...counts) >= 4 ? sum : 0
    case 'fullHouse': return counts.includes(3) && counts.includes(2) ? 25 : 0
    case 'smallStraight': return [1, 2, 3].some(start => [0, 1, 2, 3].every(offset => counts[start + offset]! > 0)) ? 30 : 0
    case 'largeStraight': return [1, 2].some(start => [0, 1, 2, 3, 4].every(offset => counts[start + offset]! > 0)) ? 40 : 0
    case 'yacht': return counts.includes(5) ? 50 : 0
    case 'chance': return sum
    default: throw new Error('알 수 없는 점수 항목입니다.')
  }
}
// Local practice only. Multiplayer will draw and validate dice on Nakama.
export function randomDie(): number {
  const buffer = new Uint32Array(1)
  do { globalThis.crypto.getRandomValues(buffer) } while (buffer[0]! >= 4294967292)
  return buffer[0]! % 6 + 1
}
export function rollDice(state: GameState, draw: () => number = randomDie): GameState {
  if (isFinished(state)) throw new Error('이번 게임이 끝났어요.')
  if (state.rolls >= 3) throw new Error('세 번 모두 굴렸어요. 점수를 기록해 주세요.')
  if (state.held.every(Boolean)) throw new Error('다시 굴릴 주사위의 보관을 해제해 주세요.')
  const dice = state.dice.map((value, index) => state.held[index] ? value : draw())
  if (dice.some(value => !Number.isInteger(value) || value < 1 || value > 6)) throw new Error('올바르지 않은 주사위 결과입니다.')
  return { ...state, dice, held: [...state.held], rolls: state.rolls + 1 }
}
export function toggleHold(state: GameState, index: number): GameState {
  if (!Number.isInteger(index) || index < 0 || index > 4 || !state.rolls || isFinished(state)) return state
  return { ...state, held: state.held.map((value, i) => i === index ? !value : value) }
}
export function recordScore(state: GameState, category: Category): GameState {
  if (!state.rolls || isFinished(state)) throw new Error('주사위를 먼저 굴려 주세요.')
  if (state.scores[category] !== undefined) throw new Error('이미 기록한 항목이에요.')
  return { ...newGame(), scores: { ...state.scores, [category]: scoreDice(state.dice, category) } }
}
