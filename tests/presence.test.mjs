import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@heroiclabs/nakama-js'
import { PresenceIndex, parseActivity } from '../app/lib/presence.ts'
import { createPlayHubSdk } from '../app/lib/playhub.ts'

const me='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222'
const p=(user_id,session_id,game=null)=>({user_id,session_id,username:user_id===me?'나':'친구',node:'test',status:JSON.stringify({game,room:null})})
const active={user_id:me,username:'나',token:'test',refresh_token:'refresh',isexpired:()=>false,isrefreshexpired:()=>false}
let socket, handlers
beforeEach(()=>{
  socket={connect:mock.fn(async()=>{}),disconnect:mock.fn(),joinChat:mock.fn(async()=>({id:'global-channel',self:p(me,'self'),presences:[p(other,'tab-1'),p(other,'tab-2')]})),followUsers:mock.fn(async()=>({presences:[]})),unfollowUsers:mock.fn(async()=>{}),updateStatus:mock.fn(async()=>{})}
  handlers={onPlayers:mock.fn(),onStatus:mock.fn(),onRelationships:mock.fn(),onClose:mock.fn()}
  mock.method(Client.prototype,'authenticateDevice',async()=>active)
  mock.method(Client.prototype,'getAccount',async()=>({user:{id:me,username:'나',google_id:'google'}}))
  mock.method(Client.prototype,'createSocket',()=>socket)
  mock.method(Client.prototype,'sessionLogout',async()=>true)
})
afterEach(()=>mock.restoreAll())
async function sdk() { const s=createPlayHubSdk({url:'http://127.0.0.1:7350',serverKey:'test'},{getItem:()=>null,setItem(){}});await s.loginGuest();return s }

test('multiple tabs count once and remain online until the final session leaves',()=>{
  const index=new PresenceIndex()
  index.membership([p(other,'tab-1'),p(other,'tab-2')]);assert.equal(index.players().length,1)
  index.membership([], [p(other,'tab-1')]);assert.equal(index.players().length,1)
  index.membership([], [p(other,'tab-2')]);assert.equal(index.players().length,0)
})
test('status updates and an idle second tab do not incorrectly mark a player offline',()=>{
  const index=new PresenceIndex()
  index.status([p(other,'tab-1','snake'),p(other,'tab-2')]);assert.equal(index.activity()[other].game,'snake')
  index.status([p(other,'tab-1','mungtari')],[p(other,'tab-1','snake')]);assert.equal(index.activity()[other].game,'mungtari')
  index.status([], [p(other,'tab-1')]);assert.deepEqual(index.activity()[other],{game:null,room:null})
  index.status([], [p(other,'tab-2')]);assert.equal(index.activity()[other],undefined)
})
test('untrusted status strings accept only known games and bounded room identifiers',()=>{
  for(const value of ['broken',JSON.stringify({game:'evil',room:'room'}),'x'.repeat(1200)]) assert.deepEqual(parseActivity(value),{game:null,room:null})
  assert.deepEqual(parseActivity(JSON.stringify({game:'snake',room:'<script>'})),{game:'snake',room:null})
})
test('the portal joins a visible global channel and enables status; unrelated channels are ignored',async()=>{
  const s=await sdk();const handle=await s.connectPresence(handlers)
  assert.deepEqual(socket.connect.mock.calls[0].arguments,[active,true])
  assert.deepEqual(socket.joinChat.mock.calls[0].arguments,['playhub',1,false,false])
  assert.equal(handlers.onPlayers.mock.calls.at(-1).arguments[0].length,2)
  socket.onchannelpresence({channel_id:'unrelated',joins:[],leaves:[p(other,'tab-1')]})
  assert.equal(handlers.onPlayers.mock.callCount(),1)
  socket.onchannelpresence({channel_id:'global-channel',joins:[],leaves:[p(other,'tab-1')]})
  assert.equal(handlers.onPlayers.mock.calls.at(-1).arguments[0].length,2)
  handle.close();assert.equal(socket.disconnect.mock.callCount(),1)
})
test('presence events received during join are applied after its initial snapshot',async()=>{
  let resolve
  socket.joinChat=mock.fn(()=>new Promise(r=>{resolve=r}))
  const pending=(await sdk()).connectPresence(handlers)
  await new Promise(r=>setImmediate(r))
  socket.onchannelpresence({channel_id:'global-channel',joins:[],leaves:[p(other,'old-tab')]})
  resolve({id:'global-channel',self:p(me,'self'),presences:[p(other,'old-tab')]})
  const handle=await pending
  assert.deepEqual(handlers.onPlayers.mock.calls.at(-1).arguments[0].map(p=>p.userId),[me]);handle.close()
})
test('follow reconciles subscriptions and newer status events win over a stale snapshot',async()=>{
  const handle=await (await sdk()).connectPresence(handlers)
  let resolve
  socket.followUsers=mock.fn(()=>new Promise(r=>{resolve=r}))
  const pending=handle.follow([other]);await new Promise(r=>setImmediate(r))
  socket.onstatuspresence({joins:[p(other,'tab-1','mungtari')],leaves:[p(other,'tab-1','snake')]})
  resolve({presences:[p(other,'tab-1','snake')]});await pending
  assert.equal(handlers.onStatus.mock.calls.at(-1).arguments[0][other].game,'mungtari')
  await handle.follow([])
  assert.deepEqual(socket.unfollowUsers.mock.calls[0].arguments,[[other]])
  assert.deepEqual(handlers.onStatus.mock.calls.at(-1).arguments[0],{});handle.close()
})
test('route status writes are serialized and ignored after logout',async()=>{
  const s=await sdk(),handle=await s.connectPresence(handlers)
  await Promise.all([handle.publish({game:'snake',room:null}),handle.publish({game:null,room:null})])
  assert.equal(JSON.parse(socket.updateStatus.mock.calls[0].arguments[0]).game,'snake')
  assert.equal(JSON.parse(socket.updateStatus.mock.calls[1].arguments[0]).game,null)
  await s.logout();await assert.rejects(handle.publish({game:'snake',room:null}))
  socket.onnotification({});assert.equal(handlers.onRelationships.mock.callCount(),0)
  assert.equal(handlers.onClose.mock.callCount(),1)
})
test('logout during connect closes a late successful socket',async()=>{
  let finish;socket.connect=mock.fn(()=>new Promise(r=>{finish=r}))
  const s=await sdk(),pending=s.connectPresence(handlers),rejected=assert.rejects(pending,e=>e.code==='STALE_SESSION')
  await new Promise(r=>setImmediate(r));await s.logout();finish();await rejected
  assert.equal(socket.joinChat.mock.callCount(),0);assert.equal(socket.disconnect.mock.callCount(),2)
})
test('public player lookup exposes no Google IDs or private profile fields',async()=>{
  mock.method(Client.prototype,'getUsers',async()=>({users:[{id:other,username:'공개닉네임',google_id:'private-google-id',display_name:'Private Name',avatar_url:'private-url'}]}))
  const s=await sdk()
  assert.deepEqual(await s.getPublicPlayers([other,other]),[{userId:other,displayName:'공개닉네임',googleLinked:true}])
  assert.deepEqual(Client.prototype.getUsers.mock.calls[0].arguments[1],[other])
})
test('friendships include all relationship states and pagination',async()=>{
  mock.method(Client.prototype,'listFriends',async(_session,_state,_limit,cursor)=>cursor?{friends:[{state:2,user:{id:'incoming',username:'받은신청'}}]}:{friends:[{state:0,user:{id:other,username:'친구'}}],cursor:'second'})
  const result=await (await sdk()).listFriendships()
  assert.deepEqual(result.map(entry=>entry.state),[0,2])
  assert.equal(Client.prototype.listFriends.mock.callCount(),2)
})
