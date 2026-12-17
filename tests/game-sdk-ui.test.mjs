import test from 'node:test'
import assert from 'node:assert/strict'
import { createChat, mountChat, niceName } from '../packages/game-sdk/ui.js'

const tick = () => new Promise(r => setTimeout(r, 0))
const me = { userId: 'me', displayName: '나' }
function fakeSdk({ history = [], fail = false, slow = false } = {}) {
  const joined = []
  let release
  const gate = slow ? new Promise(r => { release = r }) : null
  return {
    user: me,
    joined,
    release: () => release?.(),
    async joinChat(key) {
      if (gate) await gate
      if (fail) throw Object.assign(new Error('no'), { code: 'NOT_CONNECTED' })
      const listeners = { message: [], close: [] }
      const chat = {
        key, history, sent: [], left: false, sendError: null,
        async send(text) { if (chat.sendError) throw chat.sendError; chat.sent.push(text); chat.emit({ id: `m${chat.sent.length}`, text, from: me, at: 0 }) },
        async leave() { chat.left = true },
        onMessage(f) { listeners.message.push(f); return () => {} },
        onClose(f) { listeners.close.push(f); return () => {} },
        emit(m) { listeners.message.forEach(f => f(m)) },
        drop() { listeners.close.forEach(f => f()) },
      }
      joined.push(chat)
      return chat
    },
  }
}

test('niceName shortens guest ids and falls back to 친구', () => {
  assert.equal(niceName('guest_7BFE306c11'), '게스트 7bfe')
  assert.equal(niceName('  멍멍이 '), '멍멍이')
  assert.equal(niceName(''), '친구')
})

test('createChat validates the sdk and reports state to subscribers', async () => {
  assert.throws(() => createChat({}), TypeError)
  const sdk = fakeSdk({ history: [{ id: 'a', text: '안녕', from: { userId: 'x', displayName: 'guest_abcd1234' }, at: 1 }] })
  const chat = createChat(sdk)
  const seen = []
  chat.subscribe(s => seen.push(s.status))
  assert.deepEqual(seen, ['closed'], 'called once right away')
  await chat.open('ABC234')
  assert.equal(chat.state.status, 'open')
  assert.equal(chat.state.key, 'ABC234')
  assert.deepEqual(chat.state.messages.map(m => [m.from.name, m.text, m.mine]), [['게스트 abcd', '안녕', false]])
  assert.deepEqual(seen, ['closed', 'connecting', 'open'])
  assert.ok(Object.isFrozen(chat.state))
})

test('send trims, marks my message and reports why it did not send', async () => {
  const sdk = fakeSdk()
  const chat = createChat(sdk)
  assert.equal(await chat.send('hi'), 'closed')
  await chat.open('ABC234')
  assert.equal(await chat.send('   '), 'empty')
  assert.equal(await chat.send('  반가워 '), 'sent')
  assert.deepEqual(sdk.joined[0].sent, ['반가워'])
  assert.equal(chat.state.messages.at(-1).mine, true)
  sdk.joined[0].sendError = Object.assign(new Error('slow'), { code: 'RATE_LIMITED' })
  assert.equal(await chat.send('도배'), 'rate_limited')
  assert.equal(chat.state.notice, 'rate_limited')
  assert.equal(chat.state.sending, false)
  sdk.joined[0].sendError = new Error('x')
  assert.equal(await chat.send('또'), 'send_failed')
  sdk.joined[0].sendError = null
  assert.equal(await chat.send('이제 됨'), 'sent')
  assert.equal(chat.state.notice, null, 'a successful send clears the notice')
})

test('same key keeps the chat; a dropped connection lets it reopen; close leaves', async () => {
  const sdk = fakeSdk()
  const chat = createChat(sdk)
  await chat.open('ABC234')
  await chat.open('ABC234')
  assert.equal(sdk.joined.length, 1)
  sdk.joined[0].drop()
  assert.equal(chat.state.status, 'disconnected')
  await chat.open('ABC234')
  assert.equal(sdk.joined.length, 2)
  chat.close()
  assert.equal(sdk.joined[1].left, true)
  assert.equal(chat.state.status, 'closed')
  assert.deepEqual(chat.state.messages, [])
})

test('keeps only the latest messages', async () => {
  const sdk = fakeSdk()
  const chat = createChat(sdk, { keep: 10 })
  await chat.open('ABC234')
  for (let i = 0; i < 15; i++) sdk.joined[0].emit({ id: String(i), text: `m${i}`, from: { userId: 'x', displayName: 'x' }, at: i })
  assert.equal(chat.state.messages.length, 10)
  assert.equal(chat.state.messages[0].text, 'm5')
})

test('a slow join that finishes after close is left at once', async () => {
  const sdk = fakeSdk({ slow: true })
  const chat = createChat(sdk)
  const opening = chat.open('ABC234')
  chat.close()
  sdk.release()
  await opening
  await tick()
  assert.equal(sdk.joined[0].left, true)
  assert.equal(chat.state.status, 'closed')
})

test('join failure is reported, and destroy stops everything', async () => {
  const chat = createChat(fakeSdk({ fail: true }))
  await chat.open('ABC234')
  assert.equal(chat.state.status, 'failed')
  let calls = 0
  chat.subscribe(() => calls++)
  chat.destroy()
  assert.equal(chat.state.status, 'closed')
  assert.equal(calls, 2, 'subscribe + the close from destroy')
  await chat.open('XYZ999')
  assert.equal(chat.state.status, 'closed', 'destroyed controller ignores open')
  assert.equal(calls, 2, 'no more updates after destroy')
})

test('mountChat needs a real element and an sdk', () => {
  assert.throws(() => mountChat(null, fakeSdk()), TypeError)
  assert.throws(() => mountChat({ attachShadow() {} }, {}), TypeError)
})
