import { test, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@heroiclabs/nakama-js'
import { probeGoogleLogin } from '../app/lib/google-probe.ts'
const options = { url: 'http://127.0.0.1:7350', serverKey: 'test', credential: 'fake', create: false }
const session = { token: 'test-session', refresh_token: 'test-refresh' }
afterEach(() => mock.restoreAll())
test('probe uses explicit create=false, verifies account and closes only its temporary session', async () => {
  const auth = mock.method(Client.prototype, 'authenticateGoogle', async () => session)
  mock.method(Client.prototype, 'getAccount', async () => ({ user: { id: 'user-1', google_id: 'google-1' } }))
  const logout = mock.method(Client.prototype, 'sessionLogout', async () => true)
  assert.deepEqual(await probeGoogleLogin(options), { userId: 'user-1', googleLinked: true })
  assert.deepEqual(auth.mock.calls[0].arguments, ['fake', false])
  assert.deepEqual(logout.mock.calls[0].arguments, [session, 'test-session', 'test-refresh'])
})
test('probe closes issued session when account verification fails', async () => {
  mock.method(Client.prototype, 'authenticateGoogle', async () => session)
  mock.method(Client.prototype, 'getAccount', async () => { throw new Error('offline') })
  const logout = mock.method(Client.prototype, 'sessionLogout', async () => true)
  await assert.rejects(probeGoogleLogin(options), /offline/)
  assert.equal(logout.mock.callCount(), 1)
})
test('diagnostic does not call a remote backend', async () => {
  const auth = mock.method(Client.prototype, 'authenticateGoogle', async () => session)
  await assert.rejects(probeGoogleLogin({ ...options, url: 'https://example.com' }), /LOCAL_SERVER_REQUIRED/)
  assert.equal(auth.mock.callCount(), 0)
})
