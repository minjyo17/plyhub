import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { Client } from '@heroiclabs/nakama-js'
import { createPlayHubSdk } from '../app/lib/playhub.ts'

const me = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const active = { user_id:me, username:'player', token:'token', refresh_token:'refresh', isexpired:()=>false, isrefreshexpired:()=>false }
let google, pages
beforeEach(() => {
  google = true
  pages = { friends:[] }
  mock.method(Client.prototype,'authenticateGoogle',async()=>active)
  mock.method(Client.prototype,'authenticateDevice',async()=>active)
  mock.method(Client.prototype,'getAccount',async()=>({user:{id:me,username:'player',google_id:google?'google-id':undefined}}))
  mock.method(Client.prototype,'getUsers',async()=>({users:[{id:other,username:'친구_1',display_name:'Private Google Name'}]}))
  mock.method(Client.prototype,'listFriends',async()=>pages)
  mock.method(Client.prototype,'addFriends',async()=>true)
  mock.method(Client.prototype,'deleteFriends',async()=>true)
  mock.method(Client.prototype,'sessionLogout',async()=>true)
})
afterEach(()=>mock.restoreAll())
async function sdk(guest=false) {
  const s=createPlayHubSdk({url:'http://127.0.0.1:7350',serverKey:'test'}, {getItem:()=>null,setItem(){}})
  if(guest) await s.loginGuest(); else await s.loginGoogle('credential')
  return s
}
test('friend lists preserve state and cursor, expose only public identity',async()=>{
  pages={friends:[{state:2,user:{id:other,username:'친구_1',display_name:'Private Google Name',google_id:'private-id'}},{state:1,user:{id:'wrong-state'}}],cursor:'next-page'}
  const s=await sdk()
  assert.deepEqual(await s.listFriends(2,'page-2'),{entries:[{userId:other,displayName:'친구_1',state:2}],cursor:'next-page'})
  assert.deepEqual(Client.prototype.listFriends.mock.calls[0].arguments,[active,2,100,'page-2'])
})
test('guest accounts cannot read or mutate friends; linked guest accounts can',async()=>{
  google=false; const s=await sdk(true)
  for(const action of [()=>s.listFriends(0),()=>s.getFriendTarget(other),()=>s.addFriend(other),()=>s.deleteFriend(other)]) {
    await assert.rejects(action(),e=>e.code==='GOOGLE_REQUIRED')
  }
  assert.equal(Client.prototype.listFriends.mock.callCount(),0)
  assert.equal(Client.prototype.addFriends.mock.callCount(),0)
  assert.equal(Client.prototype.deleteFriends.mock.callCount(),0)
  google=true; await s.addFriend(other)
  assert.deepEqual(Client.prototype.addFriends.mock.calls[0].arguments,[active,[other]])
})
test('friend target lookup checks later pages and recognizes blocked and pending states',async()=>{
  const s=await sdk()
  for(const state of [0,1,2,3]) {
    mock.method(Client.prototype,'listFriends',async(_s,_state,_limit,cursor)=>cursor?{friends:[{state,user:{id:other}}]}:{friends:[],cursor:'second'})
    assert.deepEqual(await s.getFriendTarget(other),{userId:other,displayName:'친구_1',state})
  }
})
test('unknown relationship is distinct from failed lookup and deleted accounts',async()=>{
  const s=await sdk()
  assert.equal((await s.getFriendTarget(other)).state,null)
  mock.method(Client.prototype,'getUsers',async()=>({users:[]}))
  await assert.rejects(s.getFriendTarget(other),e=>e.code==='FRIEND_NOT_FOUND')
})
test('self and malformed IDs are rejected without relationship writes',async()=>{
  const s=await sdk()
  for(const id of [me,'not-an-id','']) {
    await assert.rejects(s.addFriend(id),e=>['FRIEND_SELF','INVALID_FRIEND'].includes(e.code))
    await assert.rejects(s.deleteFriend(id))
  }
  assert.equal(Client.prototype.addFriends.mock.callCount(),0)
  assert.equal(Client.prototype.deleteFriends.mock.callCount(),0)
})
test('accept uses reciprocal add; reject and cancel use delete; network errors do not retry writes',async()=>{
  const s=await sdk();await s.addFriend(other);await s.deleteFriend(other)
  assert.deepEqual(Client.prototype.deleteFriends.mock.calls[0].arguments,[active,[other]])
  const write=mock.method(Client.prototype,'addFriends',async()=>{throw Error('connection lost')})
  await assert.rejects(s.addFriend(other),/connection lost/)
  assert.equal(write.mock.callCount(),1)
})
test('logout fences delayed friend list responses',async()=>{
  const s=await sdk();let resolve
  mock.method(Client.prototype,'listFriends',()=>new Promise(r=>{resolve=r}))
  const pending=s.listFriends(0)
  const rejected=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await new Promise(r=>setImmediate(r));await s.logout();resolve({friends:[]});await rejected
})
test('logout during eligibility lookup prevents starting a friend mutation',async()=>{
  const s=await sdk();let resolve
  mock.method(Client.prototype,'getAccount',()=>new Promise(r=>{resolve=r}))
  const pending=s.addFriend(other)
  const rejected=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await s.logout();resolve({user:{id:me,google_id:'google'}});await rejected
  assert.equal(Client.prototype.addFriends.mock.callCount(),0)
})
test('server hooks enforce Google eligibility for both sides, IDs and username requests',()=>{
  const context=vm.createContext({nkruntime:{SortOrder:{DESCENDING:'desc'},Operator:{BEST:'best'}}})
  vm.runInContext(ts.transpileModule(['google-auth.ts','profile.ts','friends.ts','profanity.ts','direct-chat.ts','invites.ts','yacht.ts','lobby.ts','main.ts'].map(name=>readFileSync(new URL(`../infra/nakama/src/${name}`,import.meta.url),'utf8')).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.None}}).outputText,context)
  let sender=true,target=true
  const nk={accountGetId:()=>({user:{googleId:sender?'google':''}}),usersGetId:ids=>ids.map(userId=>({userId,googleId:target?'google':''})),usersGetUsername:()=>[{userId:other,googleId:target?'google':''}]}
  const ctx={userId:me}
  const hooks={}
  context.InitModule({}, {info(){}}, {leaderboardCreate(){}}, new Proxy({}, {get:(_,name)=>fn=>{hooks[name]=fn}}))
  assert.equal(Object.keys(hooks).filter(name=>name.includes('Friends')).length,5)
  // Block/unblock have no hook, so guests can block anyone who DMs them.
  assert.equal(hooks.registerBeforeBlockFriends,undefined);assert.equal(hooks.registerBeforeDeleteFriends,undefined)
  sender=false
  for(const name of ['registerBeforeListFriends','registerBeforeAddFriends','registerBeforeListFriendsOfFriends']) {
    assert.throws(()=>hooks[name](ctx,null,nk,{ids:[other]}),e=>e.code===7)
  }
  assert.deepEqual(hooks.registerBeforeListFriends(ctx,null,nk,{state:3}),{state:3})
  for(const state of [0,1,2,undefined]) assert.throws(()=>hooks.registerBeforeListFriends(ctx,null,nk,{state}),e=>e.code===7)
  sender=true
  for(const request of [{ids:[other]},{usernames:['friend']},{ids:[other],usernames:['friend']}]) {
    assert.equal(hooks.registerBeforeAddFriends(ctx,null,nk,request),request)
    target=false;assert.throws(()=>hooks.registerBeforeAddFriends(ctx,null,nk,request),e=>e.code===7);target=true
  }
  assert.throws(()=>hooks.registerBeforeAddFriends(ctx,null,nk,{ids:[me]}),e=>e.code===3)
  nk.usersGetId=()=>[]
  assert.throws(()=>hooks.registerBeforeAddFriends(ctx,null,nk,{ids:[other]}),e=>e.code===3)
  for(const name of ['registerBeforeImportFacebookFriends','registerBeforeImportSteamFriends']) assert.throws(()=>hooks[name](),e=>e.code===7)
})
