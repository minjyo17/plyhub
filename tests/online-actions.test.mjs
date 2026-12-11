import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onlineActions } from '../app/lib/online-actions.ts'
const me={userId:'me',googleLinked:true}
const player={userId:'peer',displayName:'친구',googleLinked:true,game:null}
const own={gameId:'yacht',code:'ABC123',matchId:'own',joinable:true,max:4,others:[]}
const friend={gameId:'yacht',code:'DEF456',matchId:'friend',hostId:'peer',hostName:'친구',sessionId:'s'}
const config={me,player,relationshipsReady:true,pending:false,inviteBusy:false,inviteLoadError:'',currentRoom:null}
const get=changes=>onlineActions({...config,...changes})
test('online menu hides self and blocked users, while guests can chat without friendship privileges',()=>{
 assert.deepEqual(get({me:null}),[])
 assert.deepEqual(get({player:{...player,userId:'me'}}),[])
 assert.deepEqual(get({relationship:3}),[])
 for(const googleLinked of [false,null]) assert.deepEqual(get({player:{...player,googleLinked}}).map(a=>a.id),['chat'])
 const guest=get({me:{...me,googleLinked:false}})
 assert.equal(guest[0].disabled,undefined);assert.equal(guest[1].id,'add');assert.equal(guest[1].disabled,true)
})
test('friend requests respect loading, pending, outgoing and incoming states',()=>{
 assert.deepEqual(get({}).map(a=>a.id),['chat','add'])
 assert.equal(get({relationshipsReady:false})[1].disabled,true)
 assert.equal(get({pending:true})[1].disabled,true)
 assert.deepEqual(get({relationship:1}).map(a=>a.id),['chat','cancel'])
 assert.deepEqual(get({relationship:2}).map(a=>a.id),['chat','requests'])
})
test('friends join a target lobby first, otherwise invite to their own available lobby',()=>{
 assert.deepEqual(get({relationship:0,friendRoom:friend}).map(a=>a.id),['join','chat'])
 assert.equal(get({relationship:0,currentRoom:own})[0].id,'invite')
 assert.equal(get({relationship:0,currentRoom:own})[0].disabled,undefined)
 const changing=get({relationship:0,currentRoom:own,friendRoom:friend})[0]
 assert.equal(changing.id,'join');assert.match(changing.hint,/현재 방에서 나와/)
})
test('together is disabled for missing, full, closed, already joined or unverifiable rooms',()=>{
 for(const data of [
  {},{currentRoom:{...own,joinable:false}},{currentRoom:{...own,max:2,others:[{userId:'third'}]}},
  {currentRoom:{...own,others:[{userId:'peer'}]}},{currentRoom:{...own,matchId:friend.matchId},friendRoom:friend},
  {currentRoom:own,inviteBusy:true},{friendRoom:friend,inviteLoadError:'unavailable'},
 ]) {
  const action=get({relationship:0,...data})[0]
  assert.equal(action.disabled,true);assert.ok(action.hint)
 }
})
