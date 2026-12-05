import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { openLobby, listLobbies } from '../app/lib/lobby.ts'
import { createGameBridge } from '../app/lib/game-bridge.ts'
import { canInviteFromRoom } from '../app/lib/invites.ts'
import { connectPlayHub } from '../packages/game-sdk/index.js'

// 진짜 서버 모듈(lobby.ts + invites.ts)을 가짜 Nakama 위에서 돌리고, 포털 쪽은 진짜 app/lib/lobby.ts를 쓴다.
function world() {
  const ctx = vm.createContext({ Date, Math, JSON })
  const source = ['friends.ts', 'invites.ts', 'lobby.ts'].map(n => readFileSync(new URL(`../infra/nakama/src/${n}`, import.meta.url), 'utf8')).join('\n')
  vm.runInContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None } }).outputText, ctx)
  const matches = new Map(), rows = new Map(), sockets = new Map()
  let ids = 0, uuid = 0
  const handler = ctx.lobbyMatch
  const fields = label => JSON.parse(label)
  const nk = {
    uuidv4: () => `0000000${++uuid}`.slice(-8) + '-0000-4000-8000-000000000000',
    binaryToString: data => new TextDecoder().decode(data),
    matchCreate: (_module, params) => {
      const id = `${String(++ids).padStart(8, '0')}-0000-4000-8000-000000000000.node`
      const m = { id, presences: [], queue: [], tick: 0 }
      m.d = {
        matchLabelUpdate: label => { m.label = label },
        matchKick: list => setImmediate(() => leave(m, list)),
        broadcastMessage: (op, data, to, sender) => {
          const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
          // 실제 Nakama 3.37처럼 중계 presence의 username에는 session ID가 들어온다.
          for (const p of to || m.presences) sockets.get(p.sessionId)?.onmatchdata?.({ match_id: id, op_code: op, data: bytes, presence: sender ? { user_id: sender.userId, session_id: sender.sessionId, username: sender.sessionId } : undefined })
        },
      }
      const init = handler.matchInit({ matchId: id }, null, nk, params)
      m.state = init.state; m.label = init.label
      matches.set(id, m)
      return id
    },
    matchGet: id => matches.has(id) ? { matchId: id, label: matches.get(id).label } : null,
    // 서버가 쓰는 두 모양만: +label.code:X, +label.gameId:X (따옴표 없이. 따옴표는 실제 Nakama에서 안 맞는다)
    matchList: (_limit, _auth, _label, _min, _max, query) => {
      const [, key, value] = /^\+label\.(\w+):([\w-]+)$/.exec(query)
      return [...matches.values()].filter(m => fields(m.label)[key] === value).map(m => ({ matchId: m.id, label: m.label }))
    },
    storageRead: refs => refs.map(r => rows.get(`${r.collection}/${r.userId}/${r.key}`)).filter(Boolean).map(r => structuredClone(r)),
    storageWrite: refs => { for (const r of refs) rows.set(`${r.collection}/${r.userId}/${r.key}`, structuredClone(r)); return [] },
  }
  function leave(m, list) {
    m.presences = m.presences.filter(p => !list.some(l => l.sessionId === p.sessionId))
    handler.matchLeave({}, null, nk, m.d, m.tick, m.state, list)
  }
  function tick() {
    for (const [id, m] of matches) {
      const queue = m.queue.splice(0)
      if (handler.matchLoop({}, null, nk, m.d, ++m.tick, m.state, queue) === null) matches.delete(id)
    }
  }
  const rpc = (userId, payload) => JSON.parse(ctx.rpcLobby({ userId }, null, nk, JSON.stringify(payload)))
  // nakama-js Client/Socket과 같은 모양의 가짜. 한 사용자 = 한 탭.
  function client(userId, sessionId = `${userId}-tab`) {
    const presence = { userId, sessionId, username: `name-${userId}`, node: 'node' }
    const session = { user_id: userId, username: presence.username }
    let current = null
    const socket = {
      connect: async () => { sockets.set(sessionId, socket) },
      joinMatch: async id => {
        const m = matches.get(id)
        if (!m) throw { code: 4, message: 'Match not found' }
        const r = handler.matchJoinAttempt({}, null, nk, m.d, m.tick, m.state, presence, {})
        if (!r.accept) throw { code: 4, message: r.rejectMessage }
        m.presences.push(presence); current = m
        handler.matchJoin({}, null, nk, m.d, m.tick, m.state, [presence])
        return { match_id: id }
      },
      sendMatchState: async (id, opCode, data) => { matches.get(id)?.queue.push({ sender: presence, opCode, data, persistence: false, status: '', receiveTimeMs: 0, reliable: true }) },
      disconnect: () => { sockets.delete(sessionId); if (current && current.presences.some(p => p.sessionId === sessionId)) leave(current, [presence]); current = null },
    }
    const api = {
      rpc: async (_session, _id, payload) => {
        try { return { payload: JSON.stringify(rpc(userId, payload)) } }
        catch (e) { throw new Response(JSON.stringify({ message: e.message, code: e.code }), { status: 400 }) }
      },
      createSocket: () => socket,
    }
    return { session, api, socket, presence }
  }
  async function join(userId, target, extra = {}) {
    const c = client(userId, extra.sessionId)
    const seen = { states: [], starts: [], data: [], closed: 0 }
    const lobby = await openLobby({ client: c.api, session: c.session, secure: false, gameId: extra.gameId || 'bath-dodge', target, assertCurrent() {}, registerClose: () => () => {},
      handlers: { onState: s => seen.states.push(s), onStart: i => seen.starts.push(i), onData: (d, from) => seen.data.push({ d, from }), onClose: () => seen.closed++ } })
    return { lobby, seen, ...c }
  }
  return { ctx, nk, matches, rows, rpc, client, join, tick, list: (userId, gameId = 'bath-dodge') => listLobbies(client(userId).api, client(userId).session, gameId) }
}
const room = (extra = {}) => ({ create: { title: '3:3 목욕', max: 6, teams: 2, ...extra } })
const flush = () => new Promise(r => setImmediate(r))

test('lobby: created room is listed with a unique 6-letter code and leaves the list when full or started', async () => {
  const w = world()
  assert.deepEqual(await w.list('a'), [])
  const a = await w.join('a', room({ max: 2 }))
  assert.match(a.lobby.state.code, /^[A-HJ-NP-Z2-9]{6}$/)
  const [listed] = await w.list('x')
  assert.deepEqual(listed, { id: a.lobby.state.id, code: a.lobby.state.code, title: '3:3 목욕', host: 'name-a', players: 1, max: 2, teams: 2, open: true })
  assert.deepEqual(await w.list('x', 'mungtari'), [])
  await w.join('b', { code: a.lobby.state.code })
  assert.deepEqual(await w.list('x'), [])
  // 코드 중복: 같은 난수가 나와도 살아 있는 방의 코드는 다시 쓰지 않는다
  const random = w.ctx.Math.random
  w.ctx.Math.random = () => 0
  w.rpc('c', { action: 'create', gameId: 'bath-dodge', title: 't', max: 2, teams: 0 })
  assert.throws(() => w.rpc('d', { action: 'create', gameId: 'bath-dodge', title: 't', max: 2, teams: 0 }), e => e.code === 13)
  w.ctx.Math.random = random
})

test('lobby: validates create input and throttles one account', () => {
  const w = world(), create = (extra) => w.rpc('a', { action: 'create', gameId: 'bath-dodge', title: '방', max: 4, teams: 2, ...extra })
  for (const bad of [{ max: 1 }, { max: 9 }, { max: 2.5 }, { teams: 1 }, { teams: 5 }, { max: 2, teams: 3 }, { title: ' ' }, { title: 'x'.repeat(41) }, { teamsMustBeFilled: 'no' }, { gameId: '../evil' }])
    assert.throws(() => create(bad), e => e.message === 'INVALID_ARGUMENT')
  create()
  assert.throws(() => create(), e => e.message === 'RATE_LIMITED')
})

test('lobby: rejects a full room and a started room; joinByCode of an unknown code is NO_ROOM', async () => {
  const w = world()
  const a = await w.join('a', room({ max: 2, teams: 0 }))
  const { code, id } = a.lobby.state
  await w.join('b', { code })
  await assert.rejects(w.join('c', { code }), { code: 'ROOM_FULL' })
  await assert.rejects(w.join('c', { code: 'ZZZZZZ' }), { code: 'NO_ROOM' })
  // 다른 게임의 로비나 로비가 아닌 match로는 들어갈 수 없다
  await assert.rejects(w.join('c', { id }, { gameId: 'mungtari' }), { code: 'NO_ROOM' })
  const b = await w.join('b', { code }, { sessionId: 'b-first-tab' })
  const b2 = await w.join('b', { id }, { sessionId: 'b-second-tab' })
  await flush()
  assert.equal(b2.lobby.state.players.length, 2, 'same account replaces its old socket')
  assert.equal(b.seen.closed, 1, 'old tab is told it was replaced')
  assert.equal(b2.seen.closed, 0)
  await a.lobby.setReady(true); await b2.lobby.setReady(true); w.tick()
  await a.lobby.start(); w.tick()
  await w.join('a', { code }, { sessionId: 'a-new-tab' }) // 이미 있는 사람은 다시 붙을 수 있다
  const c = w.client('c')
  await c.socket.connect()
  await assert.rejects(c.socket.joinMatch(id), { message: 'ROOM_STARTED' })
})

test('lobby: host passes to the earliest remaining player and the match ends when empty', async () => {
  const w = world()
  const a = await w.join('a', room())
  const { code, id } = a.lobby.state
  const b = await w.join('b', { code }), c = await w.join('c', { code })
  assert.deepEqual(b.lobby.state.players.map(p => p.team), [0, 1, 0], 'new players fill the emptier team')
  await a.lobby.leave()
  assert.equal(c.lobby.state.host, 'b')
  assert.equal(JSON.parse(w.matches.get(id).label).host, 'name-b')
  await assert.rejects(c.lobby.start(), { code: 'NOT_HOST' })
  await b.lobby.leave(); await c.lobby.leave()
  for (let i = 0; i < 20 * 30 + 1; i++) w.tick()
  assert.equal(w.matches.has(id), false)
})

test('lobby: start needs host, 2+ players, everyone ready and (by default) every team; all get the same seed/order', async () => {
  const w = world()
  const a = await w.join('a', room({ max: 4 }))
  await assert.rejects(a.lobby.start(), { code: 'NOT_READY' })
  const b = await w.join('b', { code: a.lobby.state.code })
  await a.lobby.setReady(true); w.tick()
  await assert.rejects(a.lobby.start(), { code: 'NOT_READY' })
  // 포털 사전 확인을 건너뛰고 보내도 서버가 거절한다
  await a.socket.sendMatchState(a.lobby.state.id, 4, new TextEncoder().encode('{}')); w.tick()
  assert.equal(a.seen.starts.length, 0)
  await b.lobby.setTeam(0); await b.lobby.setReady(true); w.tick()
  assert.equal(b.lobby.state.players[1].team, 0)
  await assert.rejects(a.lobby.start(), { code: 'NOT_READY' }, 'red team only')
  await b.lobby.setTeam(1); w.tick()
  assert.equal(b.lobby.state.players[1].ready, false, 'changing team clears ready')
  await b.lobby.setReady(true); w.tick()
  await assert.rejects(b.lobby.start(), { code: 'NOT_HOST' })
  await a.lobby.start(); w.tick()
  assert.equal(a.seen.starts.length, 1); assert.deepEqual(a.seen.starts, b.seen.starts)
  assert.ok(Number.isInteger(a.seen.starts[0].seed)); assert.deepEqual(a.seen.starts[0].order, ['a', 'b'])
  assert.equal(b.lobby.state.started, true)
  await assert.rejects(b.lobby.setReady(false), { code: 'ROOM_STARTED' })
  assert.deepEqual(await w.list('x'), [])
})

test('lobby: teamsMustBeFilled=false starts with one team; teams cap at ceil(max/teams)', async () => {
  const w = world()
  const a = await w.join('a', room({ max: 4, teamsMustBeFilled: false }))
  const b = await w.join('b', { code: a.lobby.state.code })
  await b.lobby.setTeam(0); w.tick()
  const c = await w.join('c', { code: a.lobby.state.code })
  await c.lobby.setTeam(0); w.tick()
  assert.equal(c.lobby.state.players[2].team, 1, 'team 0 already has 2 of 2 seats')
  await c.lobby.leave()
  for (const x of [a, b]) await x.lobby.setReady(true)
  w.tick()
  assert.equal(a.lobby.state.teamsMustBeFilled, false)
  await a.lobby.start(); w.tick()
  assert.equal(a.seen.starts.length, 1)
})

test('lobby: game messages reach everyone but the sender, with a server-stamped from, after start only', async () => {
  const w = world()
  const a = await w.join('a', room({ teams: 0 }))
  const b = await w.join('b', { code: a.lobby.state.code }), c = await w.join('c', { code: a.lobby.state.code })
  await assert.rejects(a.lobby.send({ t: 'move' }), { code: 'NOT_READY' })
  await b.socket.sendMatchState(a.lobby.state.id, 6, new TextEncoder().encode('{"early":1}')); w.tick()
  assert.equal(c.seen.data.length, 0, 'server drops game messages before start')
  for (const x of [a, b, c]) await x.lobby.setReady(true)
  w.tick(); await a.lobby.start(); w.tick()
  await b.lobby.send({ t: 'move', x: 1, from: { userId: 'a', displayName: '가짜' } }); w.tick()
  assert.equal(b.seen.data.length, 0)
  for (const x of [a, c]) assert.deepEqual(x.seen.data, [{ d: { t: 'move', x: 1, from: { userId: 'a', displayName: '가짜' } }, from: { userId: 'b', displayName: 'name-b' } }])
  // 한 사람당 초당 30개까지. 넘는 것은 버린다.
  for (let i = 0; i < 40; i++) await b.lobby.send({ i })
  w.tick()
  assert.equal(a.seen.data.length, 1 + 29) // 이 1초 창에서 이미 1개를 보냈다
})

test('lobby: reopen (host only) returns the same room to the waiting list with ready cleared', async () => {
  const w = world()
  const a = await w.join('a', room({ teams: 0 }))
  const b = await w.join('b', { code: a.lobby.state.code })
  for (const x of [a, b]) await x.lobby.setReady(true)
  w.tick(); await a.lobby.start(); w.tick()
  await assert.rejects(b.lobby.reopen(), { code: 'NOT_HOST' })
  await a.lobby.reopen(); w.tick()
  assert.equal(b.lobby.state.started, false)
  assert.ok(b.lobby.state.players.every(p => !p.ready))
  assert.equal(b.seen.states.at(-1).started, false)
  assert.equal((await w.list('x'))[0].id, a.lobby.state.id)
  await w.join('c', { code: a.lobby.state.code })
})

test('lobby: friend invites and share links read host/seats/start from the match label', async () => {
  const w = world()
  const a = await w.join('a', room({ max: 2, teams: 0 }))
  const { id } = a.lobby.state
  const row = w.rows.get('playhub_friend_rooms/a/host').value
  assert.equal(row.matchId, id); assert.equal(row.code, a.lobby.state.code)
  assert.equal(w.ctx.friendRoom(w.nk, 'a').matchId, id)
  assert.equal(w.ctx.friendRoom(w.nk, 'b'), null)
  assert.throws(() => w.ctx.rpcPlayHubInvites({ userId: 'a' }, null, w.nk, JSON.stringify({ action: 'availability', matchId: id, joinable: true })), e => e.code === 7)
  const b = await w.join('b', { code: a.lobby.state.code })
  assert.equal(w.ctx.friendRoom(w.nk, 'a'), null, 'full')
  await a.lobby.leave()
  assert.equal(w.ctx.friendRoom(w.nk, 'a'), null, 'no longer host')
  assert.equal(w.ctx.friendRoom(w.nk, 'b').hostId, 'b')
  assert.notEqual(w.rows.get('playhub_friend_rooms/b/host').value.linkId, row.linkId)
  // 포털의 초대 버튼은 로비 정원(max)으로 판단한다
  assert.equal(canInviteFromRoom({ gameId: 'yacht', code: 'X', matchId: id, joinable: true, max: 3, others: [{}] }), true)
  assert.equal(canInviteFromRoom({ gameId: 'yacht', code: 'X', matchId: id, joinable: true, max: 2, others: [{}] }), false)
})

test('public SDK ↔ bridge ↔ portal lobby: create, joinByCode, start and relay without exposing the session', async () => {
  const w = world()
  const portal = 'http://portal.example', game = 'http://game.example'
  const previous = globalThis.window
  let bridgeListener, sdkListener
  const frame = { postMessage: (data, target) => { assert.equal(target, game); setImmediate(() => sdkListener?.({ origin: portal, source: parent, data })) } }
  const parent = { postMessage: (data, target) => { assert.equal(target, portal); setImmediate(() => bridgeListener?.({ origin: game, source: frame, data })) } }
  globalThis.window = { parent, addEventListener: (_, fn) => { sdkListener = fn }, removeEventListener: () => { sdkListener = null } }
  const rooms = []
  const c = w.client('a')
  const dispose = createGameBridge({
    host: { addEventListener: (_, fn) => { bridgeListener = fn }, removeEventListener: () => {} },
    frame: () => frame, gameOrigin: game, gameId: 'bath-dodge', user: { userId: 'a', displayName: 'name-a' },
    submitScore: async () => {}, getTop: async () => ({ records: [], myRecord: null }),
    listLobbies: gameId => listLobbies(c.api, c.session, gameId),
    joinLobby: (gameId, target, handlers) => openLobby({ client: c.api, session: c.session, secure: false, gameId, target, handlers, assertCurrent() {}, registerClose: () => () => {} }),
    onRoomChange: r => rooms.push(r),
  })
  try {
    const sdk = await connectPlayHub({ platformOrigin: portal, timeoutMs: 1000 })
    await assert.rejects(sdk.joinByCode('NOPE00'), { code: 'NO_ROOM' })
    const lobby = await sdk.createRoom({ title: '같이 해요', max: 4, teams: 2, teamsMustBeFilled: false })
    assert.equal(lobby.me, 'a'); assert.equal(lobby.state.host, 'a'); assert.equal(lobby.state.teamsMustBeFilled, false)
    assert.equal((await sdk.listRooms())[0].code, lobby.state.code)
    assert.deepEqual(rooms.at(-1), { gameId: 'bath-dodge', code: lobby.state.code, matchId: lobby.state.id, max: 4, joinable: true, others: [] })
    const b = await w.join('b', { code: lobby.state.code })
    await flush()
    assert.equal(lobby.state.players.length, 2)
    assert.equal(rooms.at(-1).others[0].userId, 'b')
    const starts = [], got = []
    lobby.onStart(info => starts.push(info)); lobby.onMessage((data, from) => got.push([data, from.userId]))
    await lobby.setReady(true); await b.lobby.setReady(true); w.tick(); await flush()
    await lobby.start(); w.tick(); await flush()
    assert.deepEqual(starts, b.seen.starts)
    assert.equal(rooms.at(-1).joinable, false)
    await lobby.send({ t: 'move', x: 3 }); w.tick()
    assert.deepEqual(b.seen.data[0].from, { userId: 'a', displayName: 'name-a' })
    await b.lobby.send({ t: 'move', x: 4 }); w.tick(); await flush()
    assert.deepEqual(got, [[{ t: 'move', x: 4 }, 'b']])
    assert.ok(!JSON.stringify(rooms).includes('token'))
    await lobby.leave(); await flush()
    assert.equal(rooms.at(-1), null)
    assert.equal(b.lobby.state.host, 'b')
    sdk.dispose()
  } finally { dispose(); globalThis.window = previous }
})
