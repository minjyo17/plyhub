import test from 'node:test'
import assert from 'node:assert/strict'
import { CATEGORIES, completedTurns, isFinished, newGame, recordScore, rollDice, scoreDice, toggleHold, totals } from '../examples/games/yacht/src/rules.ts'

test('yacht: number categories only count their matching dice', () => {
  const dice = [1, 2, 2, 5, 6]
  assert.deepEqual(CATEGORIES.slice(0, 6).map(({ id }) => scoreDice(dice, id)), [1, 4, 0, 0, 5, 6])
})
test('yacht: three/four of a kind use all dice and accept larger groups', () => {
  assert.equal(scoreDice([2, 2, 2, 5, 6], 'threeKind'), 17)
  assert.equal(scoreDice([2, 2, 2, 5, 6], 'fourKind'), 0)
  assert.equal(scoreDice([4, 4, 4, 4, 1], 'fourKind'), 17)
  assert.equal(scoreDice([6, 6, 6, 6, 6], 'threeKind'), 30)
  assert.equal(scoreDice([6, 6, 6, 6, 6], 'fourKind'), 30)
})
test('yacht: full house requires distinct groups of three and two', () => {
  assert.equal(scoreDice([2, 5, 2, 5, 2], 'fullHouse'), 25)
  assert.equal(scoreDice([2, 2, 2, 2, 2], 'fullHouse'), 0)
  assert.equal(scoreDice([2, 2, 2, 2, 5], 'fullHouse'), 0)
})
test('yacht: small straight handles duplicates, sorting, and every starting point', () => {
  for (const dice of [[1, 2, 3, 4, 4], [5, 2, 3, 4, 2], [3, 6, 5, 4, 6], [1, 2, 3, 4, 5]]) assert.equal(scoreDice(dice, 'smallStraight'), 30)
  assert.equal(scoreDice([1, 2, 3, 5, 6], 'smallStraight'), 0)
  assert.equal(scoreDice([1, 2, 2, 3, 3], 'smallStraight'), 0)
})
test('yacht: large straight, yacht and chance score correctly', () => {
  assert.equal(scoreDice([1, 2, 3, 4, 5], 'largeStraight'), 40)
  assert.equal(scoreDice([6, 2, 5, 3, 4], 'largeStraight'), 40)
  assert.equal(scoreDice([1, 2, 3, 4, 4], 'largeStraight'), 0)
  assert.equal(scoreDice([3, 3, 3, 3, 3], 'yacht'), 50)
  assert.equal(scoreDice([3, 3, 3, 3, 4], 'yacht'), 0)
  assert.equal(scoreDice([1, 2, 3, 4, 6], 'chance'), 16)
})
test('yacht: bonus is awarded exactly once at 63, including at the final turn', () => {
  const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 17 }
  assert.deepEqual(totals(upper), { upper: 62, bonus: 0, total: 62 })
  assert.deepEqual(totals({ ...upper, sixes: 18, yacht: 50 }), { upper: 63, bonus: 35, total: 148 })
  const before = { ...newGame(), scores: Object.fromEntries(CATEGORIES.filter(({ id }) => id !== 'sixes').map(({ id }) => [id, upper[id] ?? 0])) }
  const after = recordScore(rollDice(before, () => 6), 'sixes')
  assert.equal(isFinished(after), true)
  assert.deepEqual(totals(after.scores), { upper: 75, bonus: 35, total: 110 })
})
test('yacht: cannot score or hold before the first roll', () => {
  const state = newGame()
  assert.throws(() => recordScore(state, 'chance'), /먼저/)
  assert.equal(toggleHold(state, 0), state)
  assert.equal(completedTurns(state), 0)
})
test('yacht: held dice survive rerolls, release works, and state is immutable', () => {
  const first = rollDice(newGame(), () => 6)
  const held = toggleHold(first, 2)
  let draws = 0
  const second = rollDice(held, () => { draws++; return 1 })
  assert.equal(draws, 4)
  assert.deepEqual(second.dice, [1, 1, 6, 1, 1])
  assert.deepEqual(first.held, [false, false, false, false, false])
  assert.deepEqual(held.dice, [6, 6, 6, 6, 6])
  assert.deepEqual(rollDice(toggleHold(second, 2), () => 2).dice, [2, 2, 2, 2, 2])
})
test('yacht: only three rolls and all-held attempts do not consume rolls', () => {
  let state = rollDice(newGame(), () => 2)
  for (let i = 0; i < 5; i++) state = toggleHold(state, i)
  assert.throws(() => rollDice(state), /보관/)
  assert.equal(state.rolls, 1)
  state = rollDice(toggleHold(state, 0), () => 3)
  state = rollDice(state, () => 4)
  assert.throws(() => rollDice(state), /세 번/)
  assert.equal(state.rolls, 3)
})
test('yacht: zero scores occupy a slot and recording resets dice, holds and roll count', () => {
  const rolled = toggleHold(rollDice(newGame(), () => 6), 0)
  const scored = recordScore(rolled, 'ones')
  assert.equal(scored.scores.ones, 0)
  assert.equal(completedTurns(scored), 1)
  assert.equal(scored.rolls, 0)
  assert.deepEqual(scored.dice, [0, 0, 0, 0, 0])
  assert.deepEqual(scored.held, [false, false, false, false, false])
  assert.throws(() => recordScore(rollDice(scored, () => 1), 'ones'), /이미/)
  assert.deepEqual(rolled.scores, {})
})
test('yacht: a complete 13-turn game ends once and new game is independent', () => {
  let state = newGame()
  for (const { id, face } of CATEGORIES) {
    state = recordScore(rollDice(state, () => face || 6), id)
  }
  assert.equal(isFinished(state), true)
  assert.equal(completedTurns(state), 13)
  assert.equal(totals(state.scores).bonus, 35)
  assert.throws(() => rollDice(state), /끝/)
  assert.throws(() => recordScore(state, 'chance'))
  assert.equal(toggleHold(state, 0), state)
  assert.equal(isFinished(newGame()), false)
  assert.equal(totals(newGame().scores).total, 0)
})
test('yacht: invalid dice cannot enter the scoring engine', () => {
  for (const dice of [[], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 7], [1, 2, 3, 4, 1.5]]) assert.throws(() => scoreDice(dice, 'chance'))
  assert.throws(() => rollDice(newGame(), () => 7))
  assert.throws(() => scoreDice([1, 2, 3, 4, 5], 'not-a-category'))
})
test('yacht: all 7,776 possible rolls have order-independent scores and the maximum is 375', () => {
  const maxima = Object.fromEntries(CATEGORIES.map(({ id }) => [id, 0]))
  for (let n = 0; n < 6 ** 5; n++) {
    let remaining = n
    const dice = Array.from({ length: 5 }, () => { const value = remaining % 6 + 1; remaining = Math.floor(remaining / 6); return value })
    for (const { id } of CATEGORIES) {
      const score = scoreDice(dice, id)
      assert.equal(score, scoreDice([...dice].reverse(), id))
      assert.ok(Number.isInteger(score) && score >= 0 && score <= 50)
      maxima[id] = Math.max(maxima[id], score)
    }
  }
  assert.equal(totals(maxima).total, 375)
})
