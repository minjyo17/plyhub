import test from 'node:test'
import assert from 'node:assert/strict'
import { mountLeaderboard, rankingModel } from '../packages/game-sdk/ui.js'

const r = (rank, userId, score) => ({ rank, userId, displayName: userId, score })

test('rankingModel: rows, me in list, guest names, limit', () => {
  const m = rankingModel({ records: [r(1, 'a', 900), r(2, 'guest_7bfe306c', 500), r(3, 'c', 100)], myRecord: r(2, 'guest_7bfe306c', 500) }, 'guest_7bfe306c', 2)
  assert.deepEqual(m.rows.map(x => [x.rank, x.name, x.score, x.me]), [[1, 'a', 900, false], [2, '게스트 7bfe', 500, true]])
  assert.equal(m.mine.rank, 2)
  assert.equal(m.mineOutside, false)
  assert.equal(m.empty, false)
  assert.ok(Object.isFrozen(m) && Object.isFrozen(m.rows))
})

test('rankingModel: my record outside the top, empty and broken input', () => {
  const m = rankingModel({ records: [r(1, 'a', 900)], myRecord: r(12, 'me', 40) }, 'me')
  assert.equal(m.mineOutside, true)
  assert.deepEqual([m.mine.rank, m.mine.me, m.mine.score], [12, true, 40])
  const empty = rankingModel({ records: [], myRecord: null }, 'me')
  assert.deepEqual([empty.empty, empty.mine, empty.mineOutside], [true, null, false])
  const broken = rankingModel(null)
  assert.deepEqual([broken.empty, broken.rows.length], [true, 0])
  assert.equal(rankingModel({ records: [{ rank: '1', userId: 'x', displayName: '', score: 'NaN' }] }).rows[0].score, 0)
})

test('mountLeaderboard validates its container and sdk', () => {
  assert.throws(() => mountLeaderboard(null, {}), TypeError)
  const fake = { attachShadow() {} }
  assert.throws(() => mountLeaderboard(fake, null), TypeError)
  assert.throws(() => mountLeaderboard(fake, { user: {} }), TypeError)
})
