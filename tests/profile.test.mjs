import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { Client } from '@heroiclabs/nakama-js'
import { createPlayHubSdk, validateNickname } from '../app/lib/playhub.ts'
const options={url:'http://127.0.0.1:7350',serverKey:'test'}
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}}
const session={user_id:'user-1',username:'old-name',token:'token',refresh_token:'refresh',isexpired:()=>false,isrefreshexpired:()=>false}
let name
beforeEach(()=>{
  name='old-name'
  mock.method(Client.prototype,'authenticateDevice',async()=>session)
  mock.method(Client.prototype,'getAccount',async()=>({user:{id:'user-1',username:name,display_name:'Private Google Name'}}))
  mock.method(Client.prototype,'updateAccount',async(_s,request)=>{name=request.username;return true})
})
afterEach(()=>mock.restoreAll())
async function loggedIn(){const sdk=createPlayHubSdk(options,storage());await sdk.loginGuest();return sdk}
test('nickname updates preserve identity, Google name and scores, and survive a new login',async()=>{
  const write=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>({}))
  const sdk=await loggedIn();const user=await sdk.updateNickname('  새닉네임_27  ')
  assert.equal(user.userId,'user-1');assert.equal(user.displayName,'새닉네임_27');assert.equal(user.profileName,'Private Google Name')
  assert.deepEqual(Client.prototype.updateAccount.mock.calls[0].arguments[1],{username:'새닉네임_27'})
  assert.equal(write.mock.callCount(),0)
  assert.equal((await (await loggedIn()).getProfile()).displayName,'새닉네임_27')
})
test('invalid nickname is rejected before any backend mutation',async()=>{
  const sdk=await loggedIn()
  for(const value of ['', 'a', 'a'.repeat(13), 'name space', '<script>', '🙂🙂', '가\n나']) {
    await assert.rejects(sdk.updateNickname(value),e=>e.code==='INVALID_NICKNAME')
  }
  assert.equal(Client.prototype.updateAccount.mock.callCount(),0)
  assert.equal(validateNickname('한글_12'),'한글_12')
  assert.equal(validateNickname('가'.repeat(12)), '가'.repeat(12))
})
test('duplicate nickname keeps the old profile and explains the conflict',async()=>{
  mock.method(Client.prototype,'updateAccount',async()=>{throw new Response(JSON.stringify({code:3,message:'rpc error: code = AlreadyExists desc = Username is already in use.'}),{status:400})})
  const sdk=await loggedIn()
  await assert.rejects(sdk.updateNickname('중복이름'),e=>e.code==='NICKNAME_TAKEN')
  assert.equal((await sdk.getProfile()).displayName,'old-name')
})
test('ambiguous rename is not retried and a subsequent read can confirm server state',async()=>{
  const write=mock.method(Client.prototype,'updateAccount',async(_s,request)=>{name=request.username;throw Error('connection lost')})
  const sdk=await loggedIn()
  await assert.rejects(sdk.updateNickname('새이름'),/connection lost/)
  assert.equal(write.mock.callCount(),1)
  assert.equal((await sdk.getProfile()).displayName,'새이름')
})
test('post-write account failure reports an unconfirmed save without repeating the write',async()=>{
  const sdk=await loggedIn()
  mock.method(Client.prototype,'getAccount',async()=>{throw {status:503}})
  await assert.rejects(sdk.updateNickname('새이름'),e=>e.code==='PROFILE_UNCONFIRMED')
  assert.equal(Client.prototype.updateAccount.mock.callCount(),1)
})
test('rankings resolve current public usernames while preserving old scores and outside-top owner rank',async()=>{
  mock.method(Client.prototype,'listLeaderboardRecords',async()=>({records:[{owner_id:'other',username:'obsolete-name',score:120,rank:1}],owner_records:[{owner_id:'user-1',username:'old-name',score:50,rank:22}]}))
  const lookup=mock.method(Client.prototype,'getUsers',async()=>({users:[{id:'other',username:'현재이름',display_name:'Private Other Name'},{id:'user-1',username:'새이름',display_name:'Private Google Name'}]}))
  const result=await (await loggedIn()).getTop('snake')
  assert.deepEqual(result.records,[{userId:'other',displayName:'현재이름',score:120,rank:1}])
  assert.deepEqual(result.myRecord,{userId:'user-1',displayName:'새이름',score:50,rank:22})
  assert.deepEqual(lookup.mock.calls[0].arguments[1],['other','user-1'])
  assert.equal(JSON.stringify(result).includes('Private'),false)
})
test('a rename completing after logout cannot restore a stale user',async()=>{
  let resolve
  mock.method(Client.prototype,'updateAccount',()=>new Promise(r=>{resolve=r}))
  mock.method(Client.prototype,'sessionLogout',async()=>true)
  const sdk=await loggedIn();const pending=sdk.updateNickname('새이름')
  const rejected=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await sdk.logout();resolve(true);await rejected
})
test('server hook rejects invalid public names even without portal validation',()=>{
  const context=vm.createContext({})
  vm.runInContext(ts.transpileModule(readFileSync(new URL('../infra/nakama/src/profile.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.None}}).outputText,context)
  for(const username of ['', 'a', 'a'.repeat(13), 'with space', '<script>', '가\n나', '이름\n']) {
    assert.throws(()=>context.beforePlayHubUpdateAccount({},null,null,{username}),e=>e.code===3)
  }
  for(const request of [{username:'새이름_1'},{displayName:'Private Name'}]) {
    assert.equal(context.beforePlayHubUpdateAccount({},null,null,request),request)
  }
})

test('legacy migration refreshes the session username before starting sockets', async()=>{
  const legacySession={...session,username:'guest_0182f8ac83ff4225'}
  mock.method(Client.prototype,'authenticateDevice',async()=>legacySession)
  name='졸린수달_123456'
  const refresh=mock.method(Client.prototype,'sessionRefresh',async()=>({...legacySession,token:'fresh',username:'misdecoded-utf8-name'}))
  const sdk=await loggedIn()
  assert.equal((await sdk.getProfile()).displayName,name)
  assert.equal(refresh.mock.callCount(),1)
  assert.equal(legacySession.token,'fresh')
  assert.equal(legacySession.username,name)
})
