import test from 'node:test'
import assert from 'node:assert/strict'
import { createRooms, mountRooms, normalizeCode, roomTitle, roomType, roomErrorText } from '../packages/game-sdk/ui.js'

const tick = () => new Promise(r => setTimeout(r, 0))
const room = (over = {}) => ({ id: 'r1', code: 'ABC123', title: '방', host: 'guest_7bfe306c', players: 1, max: 4, teams: 2, open: true, ...over })
function fakeSdk({ rooms = [room()], fail = false } = {}) {
  return {
    user: { userId: 'me', displayName: '졸린판다' },
    calls: 0,
    rooms,
    fail,
    async listRooms() { this.calls++; if (this.fail) throw new Error('down'); return this.rooms },
  }
}
const noop = () => {}

test('helpers: code, title, type, error text', () => {
  assert.equal(normalizeCode(' ab-c 12z9x'), 'ABC12Z')
  assert.equal(normalizeCode(undefined), '')
  assert.equal(roomTitle('  우리   방 ', '나'), '우리 방')
  assert.equal(roomTitle('', 'guest_7bfe306c'), '게스트 7bfe의 방')
  assert.equal(roomTitle('🐶'.repeat(25), '나'), '🐶'.repeat(20))
  assert.equal(roomType({ max: 4, teams: 2 }), '2:2')
  assert.equal(roomType({ max: 2, teams: 2 }), '1:1')
  assert.equal(roomType({ max: 3, teams: 0 }), '3명')
  assert.equal(roomErrorText({ code: 'ROOM_FULL' }), '방이 꽉 찼어요.')
  assert.equal(roomErrorText(new Error('x')), '연결을 확인해 주세요.')
})

test('createRooms needs sdk and handlers', () => {
  assert.throws(() => createRooms(null, { onCreate: noop, onJoin: noop }), TypeError)
  assert.throws(() => createRooms(fakeSdk(), {}), TypeError)
})

test('start loads the list, maps rooms, and stop halts polling', async () => {
  const sdk = fakeSdk({ rooms: [room(), room({ id: 'r2', open: false }), room({ id: 'r3', players: 4 })] })
  const rooms = createRooms(sdk, { onCreate: noop, onJoin: noop, interval: 1000 })
  const seen = []
  rooms.subscribe(s => seen.push(s.status))
  rooms.start()
  await tick()
  assert.equal(rooms.state.status, 'ready')
  assert.deepEqual(rooms.state.rooms.map(r => r.id), ['r1', 'r3'])
  assert.equal(rooms.state.rooms[0].hostName, '게스트 7bfe')
  assert.equal(rooms.state.rooms[0].type, '2:2')
  assert.equal(rooms.state.rooms[1].full, true)
  assert.deepEqual(seen.slice(0, 3), ['idle', 'idle', 'loading'])
  rooms.stop()
  assert.equal(rooms.state.running, false)
  rooms.destroy()
})

test('a failed first load shows failed, a later failure keeps the old list', async () => {
  const sdk = fakeSdk({ fail: true })
  const rooms = createRooms(sdk, { onCreate: noop, onJoin: noop })
  rooms.start()
  await tick()
  assert.equal(rooms.state.status, 'failed')
  sdk.fail = false
  rooms.refresh()
  await tick()
  assert.equal(rooms.state.status, 'ready')
  sdk.fail = true
  rooms.refresh()
  await tick()
  assert.equal(rooms.state.status, 'ready')
  assert.equal(rooms.state.rooms.length, 1)
  rooms.destroy()
})

test('create passes the default title and choice, locks while busy', async () => {
  let release
  const made = []
  const rooms = createRooms(fakeSdk(), {
    onCreate: req => { made.push(req); return new Promise(r => { release = r }) },
    onJoin: noop,
  })
  const first = rooms.create('', 3)
  assert.equal(rooms.state.busy, 'create')
  assert.equal(await rooms.create('again'), false) // 잠겨 있는 동안은 무시
  release()
  assert.equal(await first, true)
  assert.deepEqual(made, [{ title: '졸린판다의 방', choice: 3 }])
  assert.equal(rooms.state.busy, null)
})

test('join errors turn into text; bad codes and full rooms never reach the game', async () => {
  const joins = []
  const rooms = createRooms(fakeSdk(), {
    onCreate: noop,
    onJoin: t => { joins.push(t); if (t.code === 'NOROOM') throw Object.assign(new Error('x'), { code: 'NO_ROOM' }) },
  })
  assert.equal(await rooms.joinCode('ab1'), false)
  assert.match(rooms.state.error, /6자리/)
  assert.equal(await rooms.join({ id: 'r', code: 'FULL11', full: true }), false)
  assert.equal(rooms.state.error, '방이 꽉 찼어요.')
  assert.equal(await rooms.joinCode('noroom'), false)
  assert.equal(rooms.state.error, '그 코드의 방을 찾지 못했어요.')
  assert.equal(await rooms.joinCode('abc-123'), true)
  assert.equal(rooms.state.error, null)
  assert.deepEqual(joins, [{ id: null, code: 'NOROOM' }, { id: null, code: 'ABC123' }])
  rooms.setError('게임이 직접 쓴 문구')
  assert.equal(rooms.state.error, '게임이 직접 쓴 문구')
})

test('mountRooms validates its arguments', () => {
  assert.throws(() => mountRooms(null, fakeSdk(), { onCreate: noop, onJoin: noop }), TypeError)
  assert.throws(() => mountRooms({ attachShadow() {} }, null, { onCreate: noop, onJoin: noop }), TypeError)
})
