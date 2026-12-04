import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@heroiclabs/nakama-js'
import { createPlayHubSdk, cleanChatText } from '../app/lib/playhub.ts'
import { createGameBridge } from '../app/lib/game-bridge.ts'
import { connectPlayHub } from '../packages/game-sdk/index.js'

const origin = 'http://game.example'
const portal = 'http://portal.example'
const user = { userId: 'player-1', displayName: 'Guest' }
const friend = { userId: 'friend', displayName: 'Friend' }
const channel = 'playhub.sdk.v1'
const msg = (id, text, from = friend, at = 1000) => ({ id, text, from, at })
const envelope = (method, payload = {}, id = method, clientId = 'client-1') => ({ channel, type: 'request', id, clientId, method, payload })

// ── 포털의 Nakama 층 ───────────────────────────────────
let socket, active, events
beforeEach(() => {
  active = { user_id: 'user-1', username: 'player', token: 'token', refresh_token: 'refresh', isexpired: () => false, isrefreshexpired: () => false }
  socket = {
    connect: mock.fn(async () => {}),
    joinChat: mock.fn(async () => ({ id: 'chan-1', presences: [] })),
    writeChatMessage: mock.fn(async () => ({})),
    disconnect: mock.fn(),
  }
  events = { onMessage: mock.fn(), onClose: mock.fn() }
  mock.method(Client.prototype, 'authenticateGoogle', async () => active)
  mock.method(Client.prototype, 'getAccount', async () => ({ user: { id: 'user-1', username: 'player', google_id: 'google' } }))
  mock.method(Client.prototype, 'createSocket', () => socket)
  mock.method(Client.prototype, 'sessionLogout', async () => true)
  // 최근 메시지는 최신순으로 온다. 내용이 이상한 메시지는 버려야 한다.
  mock.method(Client.prototype, 'listChannelMessages', async () => ({ messages: [
    { message_id: 'm2', sender_id: 'friend', username: 'Friend', content: { text: '두번째' }, create_time: '2026-12-04T00:00:02Z' },
    { message_id: 'bad', sender_id: 'friend', username: 'Friend', content: { text: 'x'.repeat(201) }, create_time: '2026-12-04T00:00:01Z' },
    { message_id: 'm1', sender_id: 'user-1', username: 'player', content: { text: '첫번째' }, create_time: '2026-12-04T00:00:00Z' },
  ] }))
})
afterEach(() => mock.restoreAll())
async function sdk() { const s = createPlayHubSdk({ url: 'http://127.0.0.1:7350', serverKey: 'test' }, { getItem: () => null, setItem() {} }); await s.loginGoogle('google'); return s }

test('chat text is trimmed, flattened and limited to 200 characters', () => {
  assert.equal(cleanChatText('  안녕\n하세요  '), '안녕 하세요')
  assert.equal(cleanChatText('   '), null)
  assert.equal(cleanChatText('x'.repeat(200)), 'x'.repeat(200))
  assert.equal(cleanChatText('x'.repeat(201)), null)
  assert.equal(cleanChatText(42), null)
})

test('chat joins a game-scoped persistent room channel, returns oldest-first history and closes on logout', async () => {
  const s = await sdk()
  const chat = await s.joinChat('mungtari', 'ABC123', events)
  assert.equal(socket.connect.mock.calls[0].arguments[0], active)
  assert.deepEqual(socket.joinChat.mock.calls[0].arguments, ['mungtari:ABC123', 1, true, false])
  assert.deepEqual(chat.history.map(m => [m.id, m.text, m.from.userId]), [['m1', '첫번째', 'user-1'], ['m2', '두번째', 'friend']])
  assert.equal(chat.history[0].at, Date.parse('2026-12-04T00:00:00Z'))
  await chat.send('  ㅋㅋ 빗나감 ')
  assert.deepEqual(socket.writeChatMessage.mock.calls[0].arguments, ['chan-1', { text: 'ㅋㅋ 빗나감' }])
  await assert.rejects(chat.send('   '), /Invalid chat text/)
  socket.onchannelmessage({ channel_id: 'chan-1', message_id: 'm3', sender_id: 'friend', username: 'Friend', content: { text: '굿' }, create_time: '2026-12-04T00:00:03Z' })
  socket.onchannelmessage({ channel_id: 'other', message_id: 'm4', sender_id: 'friend', username: 'Friend', content: { text: '다른 방' }, create_time: '' })
  socket.onchannelmessage({ channel_id: 'chan-1', message_id: 'm5', sender_id: 'friend', username: 'Friend', content: { html: '<b>' }, create_time: '' })
  assert.equal(events.onMessage.mock.callCount(), 1)
  assert.equal(events.onMessage.mock.calls[0].arguments[0].text, '굿')
  await s.logout()
  assert.equal(socket.disconnect.mock.callCount(), 1)
  assert.equal(events.onClose.mock.callCount(), 1)
  await assert.rejects(chat.send('늦음'), e => e.code === 'STALE_SESSION')
})

test('chat rejects unknown games and bad keys before opening a socket', async () => {
  const s = await sdk()
  await assert.rejects(s.joinChat('unknown', 'ABC123', events), /Unknown game/)
  await assert.rejects(s.joinChat('mungtari', 'has space', events), /Invalid chat key/)
  await assert.rejects(s.joinChat('mungtari', 'x'.repeat(41), events), /Invalid chat key/)
  assert.equal(Client.prototype.createSocket.mock.callCount(), 0)
})

// ── 포털 브리지 ───────────────────────────────────────
function fakeChats() {
  const chats = []
  const joinChat = async (gameId, key, handlers) => {
    const chat = { gameId, key, handlers, sent: [], left: false }
    chats.push(chat)
    return { history: [msg('h1', '안녕')], send: async text => { chat.sent.push(text) }, leave: async () => { chat.left = true } }
  }
  return { chats, joinChat }
}
function setup(overrides = {}) {
  let listener
  const replies = []
  const target = { postMessage: data => replies.push({ data }) }
  let clock = 0
  const dispose = createGameBridge({
    host: { addEventListener: (_, fn) => { listener = fn }, removeEventListener: () => { listener = null } },
    frame: () => target, gameOrigin: origin, gameId: 'mungtari', user,
    submitScore: async () => {}, getTop: async () => ({ records: [], myRecord: null }),
    now: () => clock,
    ...overrides,
  })
  const send = data => listener?.({ data, source: target, origin })
  return { replies, dispose, send, tick: ms => { clock += ms } }
}

test('bridge opens chats scoped to the registered game, relays messages and closes on reconnect/dispose', async () => {
  const fake = fakeChats()
  const h = setup({ joinChat: fake.joinChat })
  await h.send(envelope('connect'))
  await h.send(envelope('chatSend', { text: 'hi' }, 'early'))
  assert.equal(h.replies.at(-1).data.error.code, 'NO_CHAT')
  await h.send(envelope('chatJoin', { key: 'bad key' }, 'bad'))
  assert.equal(h.replies.at(-1).data.error.code, 'INVALID_ARGUMENT')
  await h.send(envelope('chatJoin', { key: 'ABC123', gameId: 'snake' }, 'join'))
  assert.deepEqual(h.replies.at(-1).data.result, { key: 'ABC123', history: [msg('h1', '안녕')] })
  assert.equal(fake.chats[0].gameId, 'mungtari')
  await h.send(envelope('chatSend', { text: '  굿  ' }, 's1'))
  await h.send(envelope('chatSend', { text: 'x'.repeat(201) }, 's2'))
  assert.equal(h.replies.at(-1).data.error.code, 'INVALID_ARGUMENT')
  assert.deepEqual(fake.chats[0].sent, ['굿'])
  fake.chats[0].handlers.onMessage(msg('m1', 'ㅋㅋ'))
  assert.deepEqual(h.replies.at(-1).data, { channel, type: 'event', clientId: 'client-1', event: 'chatMessage', payload: msg('m1', 'ㅋㅋ') })
  await h.send(envelope('connect', {}, 'reconnect', 'client-2'))
  assert.equal(fake.chats[0].left, true)
  const count = h.replies.length
  fake.chats[0].handlers.onMessage(msg('late', '늦음'))
  assert.equal(h.replies.length, count)
  await h.send(envelope('chatJoin', { key: 'ABC123' }, 'join-2', 'client-2'))
  h.dispose()
  assert.equal(fake.chats[1].left, true)
})

test('bridge limits chat to 5 messages per 5 seconds', async () => {
  const fake = fakeChats()
  const h = setup({ joinChat: fake.joinChat })
  await h.send(envelope('connect'))
  await h.send(envelope('chatJoin', { key: 'ABC123' }, 'join'))
  for (let i = 0; i < 6; i++) await h.send(envelope('chatSend', { text: `m${i}` }, `s${i}`))
  assert.equal(h.replies.at(-1).data.error.code, 'RATE_LIMITED')
  assert.equal(fake.chats[0].sent.length, 5)
  h.tick(5000)
  await h.send(envelope('chatSend', { text: 'later' }, 's-later'))
  assert.equal(h.replies.at(-1).data.ok, true)
  h.dispose()
})

test('bridge rejects chat when the platform does not support it', async () => {
  const h = setup()
  await h.send(envelope('connect'))
  await h.send(envelope('chatJoin', { key: 'ABC123' }))
  assert.equal(h.replies.at(-1).data.error.code, 'UNSUPPORTED')
  h.dispose()
})

// ── 게임 쪽 공개 SDK ──────────────────────────────────
function browserHarness() {
  const previous = globalThis.window
  const handlers = new Set()
  const sent = []
  const parent = { postMessage(data, targetOrigin) { sent.push({ data, targetOrigin }) } }
  globalThis.window = { parent, addEventListener: (_, fn) => handlers.add(fn), removeEventListener: (_, fn) => handlers.delete(fn) }
  const respond = (request, result) => { for (const fn of handlers) fn({ origin: portal, source: parent, data: { channel, type: 'response', id: request.id, clientId: request.clientId, ok: true, result } }) }
  const event = (clientId, name, payload, extra = {}) => { for (const fn of handlers) fn({ origin: portal, source: parent, data: { channel, type: 'event', clientId, event: name, payload }, ...extra }) }
  return { sent, respond, event, restore() { globalThis.window = previous } }
}
async function connected(h) {
  const connecting = connectPlayHub({ platformOrigin: portal, timeoutMs: 100 })
  h.respond(h.sent[0].data, { gameId: 'mungtari', user })
  return connecting
}

test('public SDK chat validates input, keeps history, drops forged or duplicate messages and closes once', async () => {
  const h = browserHarness()
  let sdk
  try {
    sdk = await connected(h)
    await assert.rejects(sdk.joinChat('has space'), { code: 'INVALID_ARGUMENT' })
    const joining = sdk.joinChat('ABC123')
    const request = h.sent.at(-1).data
    assert.deepEqual(request.payload, { key: 'ABC123' })
    h.respond(request, { key: 'ABC123', history: [msg('h1', '안녕')] })
    const chat = await joining
    assert.deepEqual(chat.history, [msg('h1', '안녕')])
    const got = []
    let closes = 0
    chat.onMessage(m => got.push(m.id))
    chat.onClose(() => closes++)
    const cid = request.clientId
    h.event(cid, 'chatMessage', msg('m1', '굿'))
    h.event(cid, 'chatMessage', msg('m1', '굿'))
    h.event(cid, 'chatMessage', msg('h1', '안녕'))
    h.event(cid, 'chatMessage', msg('forged', '가짜'), { origin: 'http://evil.example' })
    h.event(cid, 'chatMessage', msg('long', 'x'.repeat(201)))
    h.event(cid, 'chatMessage', { id: 'nofrom', text: 'x', at: 1 })
    assert.deepEqual(got, ['m1'])
    await assert.rejects(chat.send('   '), { code: 'INVALID_ARGUMENT' })
    const sending = chat.send('  ㅋㅋ  ')
    assert.deepEqual(h.sent.at(-1).data.payload, { text: 'ㅋㅋ' })
    h.respond(h.sent.at(-1).data, { sent: true })
    await sending
    h.event(cid, 'chatClosed', {})
    h.event(cid, 'chatClosed', {})
    assert.equal(closes, 1)
    assert.equal(chat.closed, true)
    await assert.rejects(chat.send('늦음'), { code: 'NO_CHAT' })
  } finally { sdk?.dispose(); h.restore() }
})

test('public SDK chat and room events do not mix, and early chat messages are kept', async () => {
  const h = browserHarness()
  let sdk
  try {
    sdk = await connected(h)
    const joining = sdk.joinChat('ABC123')
    const request = h.sent.at(-1).data
    h.event(request.clientId, 'chatMessage', msg('early', '먼저 옴'))
    h.event(request.clientId, 'roomData', { data: { t: 'x' }, from: friend })
    h.respond(request, { key: 'ABC123', history: [] })
    const chat = await joining
    const got = []
    chat.onMessage(m => got.push(m.text))
    await Promise.resolve()
    assert.deepEqual(got, ['먼저 옴'])
  } finally { sdk?.dispose(); h.restore() }
})
