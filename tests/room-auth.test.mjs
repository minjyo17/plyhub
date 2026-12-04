import {test,beforeEach,afterEach,mock} from 'node:test'
import assert from 'node:assert/strict'
import {Client} from '@heroiclabs/nakama-js'
import {createPlayHubSdk} from '../app/lib/playhub.ts'
let socket, active, events
beforeEach(()=>{
  active={user_id:'user-1',username:'player',token:'token',refresh_token:'refresh',isexpired:()=>false,isrefreshexpired:()=>false}
  socket={connect:mock.fn(async()=>{}),createMatch:mock.fn(async()=>({match_id:'match-1',self:{session_id:'self'},presences:[]})),disconnect:mock.fn(),sendMatchState:mock.fn(async()=>{})}
  events={onData:mock.fn(),onPresence:mock.fn(),onClose:mock.fn()}
  mock.method(Client.prototype,'authenticateGoogle',async()=>active)
  mock.method(Client.prototype,'getAccount',async()=>({user:{id:'user-1',username:'player',google_id:'google'}}))
  mock.method(Client.prototype,'createSocket',()=>socket)
  mock.method(Client.prototype,'sessionLogout',async()=>true)
})
afterEach(()=>mock.restoreAll())
async function sdk(){const s=createPlayHubSdk({url:'http://127.0.0.1:7350',serverKey:'test'},{getItem:()=>null,setItem(){}});await s.loginGoogle('google');return s}
test('rooms use Google sessions, preserve Korean payloads, and close on logout',async()=>{
  const s=await sdk(), room=await s.joinRoom('mungtari','ABC123',events)
  assert.equal(socket.connect.mock.calls[0].arguments[0],active)
  assert.equal(socket.createMatch.mock.calls[0].arguments[0],'mungtari:ABC123')
  await room.send({name:'초코'})
  assert.equal(new TextDecoder().decode(socket.sendMatchState.mock.calls[0].arguments[2]),'{"name":"초코"}')
  await s.logout()
  assert.equal(socket.disconnect.mock.callCount(),1);assert.equal(events.onClose.mock.callCount(),1)
  socket.onmatchdata({match_id:'match-1',presence:{session_id:'other'},data:new TextEncoder().encode('{}')})
  assert.equal(events.onData.mock.callCount(),0)
  await assert.rejects(room.send({late:true}),e=>e.code==='STALE_SESSION')
})
test('logout during socket connect closes even a late successful connection',async()=>{
  let finish
  socket.connect=mock.fn(()=>new Promise(r=>{finish=r}))
  const s=await sdk();const joining=s.joinRoom('mungtari','ABC123',events)
  const rejected=assert.rejects(joining,e=>e.code==='STALE_SESSION')
  await new Promise(r=>setImmediate(r));await s.logout();finish();await rejected
  assert.equal(socket.createMatch.mock.callCount(),0)
  assert.equal(socket.disconnect.mock.callCount(),2)
})
test('session expiry closes existing rooms and cannot switch to a guest',async()=>{
  const s=await sdk();await s.joinRoom('mungtari','ABC123',events)
  active.isexpired=()=>true;active.isrefreshexpired=()=>true
  await assert.rejects(s.getTop('snake'),e=>e.code==='SESSION_EXPIRED')
  assert.equal(socket.disconnect.mock.callCount(),1)
  assert.equal(events.onClose.mock.callCount(),1)
})
test('disposing closes rooms once and unregistered games cannot open sockets',async()=>{
  const s=await sdk()
  await assert.rejects(s.joinRoom('unknown','ABC123',events),/Unknown game/)
  assert.equal(Client.prototype.createSocket.mock.callCount(),0)
  const room=await s.joinRoom('mungtari','ABC123',events)
  s.dispose();await room.leave()
  assert.equal(socket.disconnect.mock.callCount(),1)
  assert.equal(events.onClose.mock.callCount(),1)
})

test('friend invitation joins an existing match and never recreates a departed room',async()=>{
 socket.joinMatch=mock.fn(async id=>({match_id:id,self:{session_id:'self'},presences:[]}))
 const s=await sdk(),handle=await s.joinRoom('mungtari','ABC123',events,'existing-match')
 assert.equal(handle.matchId,'existing-match')
 assert.equal(socket.createMatch.mock.callCount(),0)
 assert.equal(socket.joinMatch.mock.calls[0].arguments[0],'existing-match')
 await handle.leave()
 socket.joinMatch=mock.fn(async()=>{throw Error('Match not found')})
 await assert.rejects(s.joinRoom('mungtari','ABC123',events,'departed-match'),/Match not found/)
 assert.equal(socket.createMatch.mock.callCount(),0)
})

test('authoritative yacht transport uses RPC match, buffers early server state and rejects peer frames',async()=>{
 mock.method(Client.prototype,'rpc',async(_session,name,payload)=>{assert.equal(name,'playhub_yacht_room');assert.deepEqual(payload,{code:'ABC234',create:true});return {payload:{matchId:'authoritative'}}})
 socket.joinMatch=mock.fn(async id=>{
  socket.onmatchdata({match_id:id,op_code:2,data:new TextEncoder().encode('{"type":"state","revision":1}')})
  return {match_id:id,presences:[]}
 })
 const s=await sdk(),handle=await s.joinRoom('yacht','ABC234',events,undefined,true)
 assert.equal(socket.createMatch.mock.callCount(),0)
 assert.equal(events.onData.mock.callCount(),1)
 assert.equal(events.onData.mock.calls[0].arguments[1].userId,'server')
 for(const event of [{presence:{user_id:'peer'}},{match_id:'other'},{op_code:1}])socket.onmatchdata({match_id:'authoritative',op_code:2,data:new TextEncoder().encode('{}'),...event})
 assert.equal(events.onData.mock.callCount(),1)
 await handle.send({action:'roll',revision:1})
 assert.equal(socket.sendMatchState.mock.calls[0].arguments[1],1)
 await s.logout();assert.equal(events.onClose.mock.callCount(),1)
 socket.onmatchdata({match_id:'authoritative',op_code:2,data:new TextEncoder().encode('{}')})
 assert.equal(events.onData.mock.callCount(),1)
 await assert.rejects(handle.send({action:'roll'}))
})

test('authoritative yacht logout during connect fences the late connection',async()=>{
 mock.method(Client.prototype,'rpc',async()=>({payload:{matchId:'authoritative'}}))
 let finish
 socket.connect=mock.fn(()=>new Promise(r=>{finish=r}))
 socket.joinMatch=mock.fn()
 const s=await sdk(),joining=s.joinRoom('yacht','ABC234',events)
 const rejected=assert.rejects(joining)
 await new Promise(r=>setImmediate(r));await s.logout();finish();await rejected
 assert.equal(socket.joinMatch.mock.callCount(),0)
 assert.equal(events.onClose.mock.callCount(),1)
 assert.ok(socket.disconnect.mock.callCount()>=2)
})

test('yacht invitation cannot join a reused code and client score submission is rejected',async()=>{
 mock.method(Client.prototype,'rpc',async()=>({payload:{matchId:'new-match'}}))
 const writes=mock.method(Client.prototype,'writeLeaderboardRecord',async()=>{})
 const s=await sdk()
 await assert.rejects(s.joinRoom('yacht','ABC234',events,'old-match'),/다른 방/)
 assert.equal(socket.connect.mock.callCount(),0)
 await assert.rejects(s.submitScore('yacht',375),/게임 서버/)
 assert.equal(writes.mock.callCount(),0)
})
