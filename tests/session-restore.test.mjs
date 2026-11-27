import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Client, Session } from '@heroiclabs/nakama-js'
import { createPlayHubSdk } from '../app/lib/playhub.ts'
import { createSessionStore, sessionKeys } from '../app/lib/session-store.ts'
const options = { url:'http://127.0.0.1:7350', serverKey:'test' }
const keys = sessionKeys(options.url)
const storage = () => { const data = new Map(); return { getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k) } }
const jwt = (uid='google-1', lifetime=3600) => 'header.' + Buffer.from(JSON.stringify({uid,usn:'player',exp:Math.floor(Date.now()/1000)+lifetime})).toString('base64url') + '.test-signature'
const active = (lifetime=3600) => Session.restore(jwt('google-1',lifetime),jwt('google-1',86400))
let tab, shared, saved
beforeEach(()=>{
  tab=storage();shared=storage();saved=createSessionStore(tab,shared,options.url)
  mock.method(Client.prototype,'getAccount',async s=>({user:{id:s.user_id,username:'player',google_id:'google-id'}}))
  mock.method(Client.prototype,'authenticateGoogle',async()=>active())
  mock.method(Client.prototype,'authenticateDevice',async()=>{throw Error('must not fall back to guest')})
  mock.method(Client.prototype,'sessionLogout',async()=>true)
})
afterEach(()=>mock.restoreAll())
const sdk = () => createPlayHubSdk(options,shared,undefined,saved)
function seed(lifetime=3600, refreshLifetime=86400) {
  saved.write({token:jwt('google-1',lifetime),refreshToken:jwt('google-1',refreshLifetime),authMethod:'google'})
}
test('Google login stores only Nakama credentials in the tab and restores after server verification',async()=>{
  await sdk().loginGoogle('google-credential-never-persisted')
  assert.equal(tab.getItem(keys.session).includes('google-credential-never-persisted'),false)
  assert.equal(shared.getItem(keys.session),null)
  const restored=await sdk().restoreSession()
  assert.equal(restored.userId,'google-1')
  assert.equal(restored.authMethod,'google')
  assert.equal(Client.prototype.getAccount.mock.callCount(),2)
  assert.equal(Client.prototype.authenticateGoogle.mock.callCount(),1)
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(),0)
})
test('expired access token is refreshed and the latest credentials are persisted',async()=>{
  seed(-10)
  const next=active(7200)
  const refresh=mock.method(Client.prototype,'sessionRefresh',async()=>next)
  assert.equal((await sdk().restoreSession()).userId,'google-1')
  assert.equal(refresh.mock.callCount(),1)
  assert.equal(saved.read().token,next.token)
})
test('refresh expiry clears saved session without creating a guest',async()=>{
  seed(-10,-1)
  await assert.rejects(sdk().restoreSession(),e=>e.code==='SESSION_EXPIRED')
  assert.equal(saved.read(),null)
  assert.equal(Client.prototype.authenticateDevice.mock.callCount(),0)
})
test('revoked access and refresh credentials require login',async()=>{
  seed()
  mock.method(Client.prototype,'getAccount',async()=>{throw {status:401}})
  mock.method(Client.prototype,'sessionRefresh',async()=>{throw {status:401}})
  await assert.rejects(sdk().restoreSession(),e=>e.code==='SESSION_EXPIRED')
  assert.equal(saved.read(),null)
})
test('temporary server failure retains saved credentials but exposes no restored user',async()=>{
  seed()
  mock.method(Client.prototype,'getAccount',async()=>{throw {status:503}})
  await assert.rejects(sdk().restoreSession(),e=>e.status===503)
  assert.ok(saved.read())
})
test('malformed JSON and malformed JWT are cleared with a login error',async()=>{
  tab.setItem(keys.session,'broken')
  await assert.rejects(sdk().restoreSession(),e=>e.code==='SESSION_INVALID')
  assert.equal(saved.read(),null)
  saved.write({token:'broken',refreshToken:'',authMethod:'google'})
  await assert.rejects(sdk().restoreSession(),e=>e.code==='SESSION_INVALID')
  assert.equal(saved.read(),null)
})
test('account mismatch never becomes the logged-in user',async()=>{
  seed()
  mock.method(Client.prototype,'getAccount',async()=>({user:{id:'someone-else'}}))
  await assert.rejects(sdk().restoreSession(),e=>e.code==='ACCOUNT_MISMATCH')
  assert.equal(saved.read(),null)
})
test('logout clears persisted credentials even when server logout fails',async()=>{
  seed();const current=sdk();await current.restoreSession()
  mock.method(Client.prototype,'sessionLogout',async()=>{throw Error('offline')})
  await assert.rejects(current.logout(),/offline/)
  assert.equal(saved.read(),null)
  await assert.rejects(current.restoreSession(),e=>e.code==='STALE_SESSION')
})
test('a logout in another tab blocks pending restoration before it can persist',async()=>{
  seed();let resolve
  mock.method(Client.prototype,'getAccount',()=>new Promise(r=>{resolve=r}))
  const current=sdk();const pending=current.restoreSession()
  shared.setItem(keys.logout,'another-tab-logout')
  resolve({user:{id:'google-1',google_id:'id'}})
  await assert.rejects(pending,e=>e.code==='STALE_SESSION')
  assert.equal(tab.getItem(keys.session),null)
})
test('a suspended tab cannot restore credentials from before logout, even after another tab signs in',async()=>{
  seed();shared.setItem(keys.logout,'logout-1')
  shared.setItem(`playhub.auth-choice.v1:${options.url}`,'google')
  const resumed=createSessionStore(tab,shared,options.url)
  assert.equal(resumed.read(),null)
  assert.equal(tab.getItem(keys.session),null)
})
test('an old SDK cannot overwrite storage after logout during token refresh',async()=>{
  seed();const current=sdk();await current.restoreSession()
  let resolve
  mock.method(Client.prototype,'listLeaderboardRecords',async()=>{throw {status:401}})
  mock.method(Client.prototype,'sessionRefresh',()=>new Promise(r=>{resolve=r}))
  const pending=current.getTop('snake')
  const rejection=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await new Promise(r=>setImmediate(r))
  await current.logout();resolve(active(7200));await rejection
  assert.equal(saved.read(),null)
})
test('blocked session storage does not leave an apparently successful Google login',async()=>{
  const blocked={...saved,write(){throw Error('quota')}}
  const current=createPlayHubSdk(options,shared,undefined,blocked)
  await assert.rejects(current.loginGoogle('google-credential'),e=>e.code==='SESSION_STORAGE_FAILED')
  assert.equal(Client.prototype.sessionLogout.mock.callCount(),1)
  await assert.rejects(current.getTop('snake'),e=>e.code==='LOGIN_REQUIRED')
})
test('logout still attempts server revocation when clearing tab storage fails',async()=>{
  seed()
  let blocked=false
  const current=createPlayHubSdk(options,shared,undefined,{...saved,clear(){if(blocked)throw Error('storage blocked');saved.clear()}})
  await current.restoreSession();blocked=true
  await assert.rejects(current.logout(),/storage blocked/)
  assert.equal(Client.prototype.sessionLogout.mock.callCount(),1)
})
test('a guest authentication finishing after logout closes its newly issued session',async()=>{
  let resolve
  mock.method(Client.prototype,'authenticateDevice',()=>new Promise(r=>{resolve=r}))
  const current=sdk();const pending=current.loginGuest()
  const rejected=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await current.logout();resolve(active());await rejected
  assert.equal(Client.prototype.sessionLogout.mock.callCount(),1)
  assert.equal(saved.read(),null)
})
