import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@heroiclabs/nakama-js'
import { createPlayHubSdk } from '../app/lib/playhub.ts'
import { credentialMatchesNonce } from '../app/lib/google-identity.ts'
const options = { url: 'http://127.0.0.1:7350', serverKey: 'test' }
function storage() { const map = new Map(); return { getItem: k => map.get(k) || null, setItem: (k,v) => map.set(k,v) } }
const active = (id = 'guest-1', extra = {}) => ({ user_id:id, username:'player', token:'test-token', refresh_token:'test-refresh', isexpired:()=>false, isrefreshexpired:()=>false, ...extra })
let linked
beforeEach(() => {
  linked = new Set(['google-1'])
  mock.method(Client.prototype, 'getAccount', async s => ({ user:{ id:s.user_id, username:'player', display_name:'private Google real name', google_id:linked.has(s.user_id) ? 'google-id' : undefined } }))
  mock.method(Client.prototype, 'authenticateDevice', async () => active())
  mock.method(Client.prototype, 'authenticateGoogle', async () => active('google-1'))
  mock.method(Client.prototype, 'sessionLogout', async () => true)
})
afterEach(() => mock.restoreAll())
test('linking preserves guest identity and score ownership without signing into another account', async () => {
  mock.method(Client.prototype, 'linkGoogle', async s => { linked.add(s.user_id); return true })
  const write = mock.method(Client.prototype, 'writeLeaderboardRecord', async () => ({}))
  const sdk = createPlayHubSdk(options, storage())
  const guest = await sdk.loginGuest()
  await sdk.submitScore('snake', 50)
  const connected = await sdk.linkGoogle('google-id-token')
  await sdk.submitScore('snake', 100)
  assert.equal(connected.userId, guest.userId)
  assert.equal(connected.googleLinked, true)
  assert.equal(connected.displayName, 'player')
  assert.equal(Client.prototype.authenticateGoogle.mock.callCount(), 0)
  assert.deepEqual(write.mock.calls.map(c => c.arguments[0].user_id), ['guest-1','guest-1'])
})
test('Google conflict preserves a usable guest session and never merges or switches', async () => {
  mock.method(Client.prototype, 'linkGoogle', async () => { throw { status:409 } })
  const write = mock.method(Client.prototype, 'writeLeaderboardRecord', async () => ({}))
  const sdk = createPlayHubSdk(options, storage()); await sdk.loginGuest()
  await assert.rejects(sdk.linkGoogle('taken'), e => e.code === 'GOOGLE_CONFLICT')
  await sdk.submitScore('snake', 10)
  assert.equal(write.mock.calls[0].arguments[0].user_id, 'guest-1')
  assert.equal(Client.prototype.authenticateGoogle.mock.callCount(), 0)
})
test('ambiguous linking failures are never automatically retried', async () => {
  const link = mock.method(Client.prototype, 'linkGoogle', async () => { throw {status:401} })
  const sdk = createPlayHubSdk(options, storage()); await sdk.loginGuest()
  await assert.rejects(sdk.linkGoogle('invalid'), e => e.code === 'GOOGLE_LINK_FAILED')
  assert.equal(link.mock.callCount(), 1)
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(), 1)
})
test('a post-link profile 401 only retries reading the profile, not linking again', async () => {
  let rejectNext = false
  const link = mock.method(Client.prototype, 'linkGoogle', async s => { linked.add(s.user_id); rejectNext = true; return true })
  mock.method(Client.prototype, 'getAccount', async s => {
    if(rejectNext) { rejectNext=false; throw {status:401} }
    return { user:{id:s.user_id, username:'player', google_id:linked.has(s.user_id) ? 'id' : undefined} }
  })
  const sdk = createPlayHubSdk(options, storage()); await sdk.loginGuest()
  assert.equal((await sdk.linkGoogle('token')).googleLinked,true)
  assert.equal(link.mock.callCount(),1)
})
test('an already linked guest cannot replace its linked Google identity', async () => {
  linked.add('guest-1')
  const link = mock.method(Client.prototype, 'linkGoogle', async () => true)
  const sdk=createPlayHubSdk(options,storage()); assert.equal((await sdk.loginGuest()).googleLinked,true)
  await assert.rejects(sdk.linkGoogle('other'),e=>e.code==='ALREADY_LINKED')
  assert.equal(link.mock.callCount(),0)
})
test('Google login can create a first account with a portal profile name separate from the public game name', async () => {
  const sdk=createPlayHubSdk(options,{getItem(){throw Error('must not read guest')},setItem(){throw Error('must not write guest')}})
  const user=await sdk.loginGoogle('token')
  assert.deepEqual(user,{userId:'google-1',displayName:'player',profileName:'private Google real name',googleLinked:true,authMethod:'google'})
  assert.deepEqual(Client.prototype.authenticateGoogle.mock.calls[0].arguments,['token',true])
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(),0)
})
test('Google login refuses to overwrite a currently active guest', async () => {
  const sdk=createPlayHubSdk(options,storage()); await sdk.loginGuest()
  await assert.rejects(sdk.loginGoogle('token'),e=>e.code==='LINK_REQUIRED')
  assert.equal(Client.prototype.authenticateGoogle.mock.callCount(),0)
})
test('Google session refresh expiry requires login and never falls back to device auth', async () => {
  mock.method(Client.prototype,'authenticateGoogle',async()=>active('google-1',{isexpired:()=>true,isrefreshexpired:()=>true}))
  const expired=mock.fn()
  const write=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>({}))
  const sdk=createPlayHubSdk(options,storage(),expired); await sdk.loginGoogle('token')
  await assert.rejects(sdk.submitScore('snake',10),e=>e.code==='SESSION_EXPIRED')
  assert.equal(expired.mock.callCount(),1); assert.equal(write.mock.callCount(),0)
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(),0)
})
test('Google request 401 retries after refresh for the same user, not device auth', async () => {
  const fresh=active('google-1')
  mock.method(Client.prototype,'sessionRefresh',async()=>fresh)
  let calls=0
  const write=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>{ if(!calls++)throw {status:401}; return {} })
  const sdk=createPlayHubSdk(options,storage());await sdk.loginGoogle('token');await sdk.submitScore('snake',10)
  assert.equal(write.mock.callCount(),2);assert.equal(write.mock.calls[1].arguments[0],fresh)
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(),0)
})
test('logout invalidates captured SDKs even if remote session closure fails', async () => {
  mock.method(Client.prototype,'sessionLogout',async()=>{throw Error('network')})
  const write=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>({}))
  const sdk=createPlayHubSdk(options,storage());await sdk.loginGoogle('token')
  await assert.rejects(sdk.logout(),/network/)
  await assert.rejects(sdk.submitScore('snake',10),e=>e.code==='STALE_SESSION')
  assert.equal(write.mock.callCount(),0)
})
test('a pending refresh cannot resurrect a session after logout', async () => {
  mock.method(Client.prototype,'authenticateGoogle',async()=>active('google-1',{isexpired:()=>true}))
  let resolveRefresh
  mock.method(Client.prototype,'sessionRefresh',()=>new Promise(resolve=>{resolveRefresh=resolve}))
  const write=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>({}))
  const sdk=createPlayHubSdk(options,storage());await sdk.loginGoogle('token')
  const pending=sdk.submitScore('snake',10)
  const rejection=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await sdk.logout(); resolveRefresh(active('google-1')); await rejection
  assert.equal(write.mock.callCount(),0)
})
test('late Google profile completion cannot sign in a disposed SDK and closes the candidate session', async () => {
  let resolveAccount
  mock.method(Client.prototype,'getAccount',()=>new Promise(resolve=>{resolveAccount=resolve}))
  const sdk=createPlayHubSdk(options,storage())
  const pending=sdk.loginGoogle('token');const rejection=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await Promise.resolve();sdk.dispose()
  resolveAccount({user:{id:'google-1',google_id:'id'}});await rejection
  assert.equal(Client.prototype.sessionLogout.mock.callCount(),1)
})
test('a popup credential must carry the current dialog nonce', () => {
  const token='header.'+Buffer.from(JSON.stringify({nonce:'current'})).toString('base64url')+'.signature'
  assert.equal(credentialMatchesNonce(token,'current'),true)
  assert.equal(credentialMatchesNonce(token,'old-dialog'),false)
  assert.equal(credentialMatchesNonce('broken','current'),false)
})
