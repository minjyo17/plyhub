import test from 'node:test'
import assert from 'node:assert/strict'
import { lobbyModel, mountWaitingRoom } from '../packages/game-sdk/ui.js'

const p = (userId, over = {}) => ({ userId, displayName: userId, ready: false, team: null, ...over })
const base = { id: 'L', code: 'ABC123', title: '우리 방', host: 'a', max: 4, teams: 0, teamsMustBeFilled: false, started: false }

test('lobbyModel: alone, then not ready, then ready to start', () => {
  let m = lobbyModel({ ...base, players: [p('a')] }, 'a')
  assert.equal(m.problem, '친구가 1명 이상 들어와야 시작할 수 있어요.')
  assert.equal(m.isHost, true)
  assert.equal(m.groups.length, 1)
  assert.equal(m.groups[0].open, 3)
  m = lobbyModel({ ...base, players: [p('a', { ready: true }), p('guest_7bfe306c')] }, 'guest_7bfe306c')
  assert.equal(m.problem, '모두 준비해야 시작할 수 있어요.')
  assert.equal(m.mine.name, '게스트 7bfe')
  assert.equal(m.isHost, false)
  m = lobbyModel({ ...base, players: [p('a', { ready: true }), p('b', { ready: true })] }, 'a')
  assert.equal(m.problem, null)
  assert.equal(m.ready, true)
})

test('lobbyModel: teams, open seats, overfull team and next team', () => {
  const s = { ...base, max: 6, teams: 2, players: [p('a', { team: 0 }), p('b', { team: 0 })] }
  let m = lobbyModel(s, 'a')
  assert.equal(m.size, 3)
  assert.deepEqual(m.groups.map(g => [g.players.length, g.open]), [[2, 1], [0, 3]])
  assert.equal(m.nextTeam, 1)
  m = lobbyModel({ ...s, max: 4, players: [p('a', { team: 0, ready: true }), p('b', { team: 0, ready: true }), p('c', { team: 0, ready: true })] }, 'a')
  assert.equal(m.problem, '한 팀에 자리가 모자라요. 팀을 바꿔 주세요.')
  m = lobbyModel({ ...s, max: 2, players: [p('a', { team: 0 }), p('b', { team: 1 })] }, 'a')
  assert.equal(m.nextTeam, null) // 상대 팀이 꽉 차 있다
  m = lobbyModel({ ...s, teamsMustBeFilled: true, players: [p('a', { team: 0, ready: true }), p('b', { team: 0, ready: true })] }, 'a')
  assert.equal(m.problem, '팀마다 1명 이상 있어야 해요.')
})

test('mountWaitingRoom validates its container', () => {
  assert.throws(() => mountWaitingRoom(null), TypeError)
})
