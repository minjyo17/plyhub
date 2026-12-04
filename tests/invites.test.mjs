import {canInviteFromRoom} from '../app/lib/invites.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { randomUUID } from 'node:crypto'

const host = '11111111-1111-4111-8111-111111111111'
const guest = '22222222-2222-4222-8222-222222222222'
const matchId = '33333333-3333-4333-8333-333333333333.'
function setup() {
  let time = 1000000
  const context = vm.createContext({Date:{now:()=>time}})
  const source = ['friends.ts','invites.ts'].map(name=>readFileSync(new URL(`../infra/nakama/src/${name}`,import.meta.url),'utf8')).join('\n')
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.None}}).outputText,context)
  const rows = new Map(), notifications=[], google=new Set([host,guest]), edges=new Set([host+guest,guest+host])
  let members=[{userId:host,sessionId:'host-session'}], revision=0
  const key = r=>[r.collection,r.userId,r.key].join('/')
  const nk={
    uuidv4:randomUUID,
    accountGetId:id=>({user:{userId:id,username:id===host?'방장':'친구',googleId:google.has(id)?'google':''}}),
    friendsList:(id,_limit,_state,cursor)=>({friends:cursor?[]:[host,guest].filter(other=>edges.has(id+other)).map(other=>({state:0,user:nk.accountGetId(other).user}))}),
    streamUserList:stream=>stream.mode===5 && stream.subject===matchId.slice(0,-1)?members:[],
    storageRead:requests=>requests.map(r=>rows.get(key(r))).filter(Boolean).map(r=>structuredClone(r)),
    storageWrite:requests=>{for(const r of requests){const old=rows.get(key(r)); if(r.version==='*'&&old || r.version&&r.version!=='*'&&r.version!==old?.version) throw {code:10};rows.set(key(r),structuredClone({...r,version:String(++revision)}))}return[]},
    storageList:(id,collection)=>({objects:[...rows.values()].filter(r=>r.userId===id&&r.collection===collection)}),
    notificationSend:(...args)=>notifications.push(args),
  }
  const rpc=(id,data)=>JSON.parse(context.rpcPlayHubInvites({userId:id},null,nk,JSON.stringify(data)))
  const create=(name='mungtari:ABC123',sessionId='host-session')=>context.afterPlayHubRoomCreate({userId:host,sessionId,username:'방장'},null,nk,{match:{matchId}},{matchCreate:{name}})
  create()
  rpc(host,{action:'availability',matchId,joinable:true})
  return{rpc,create,rows,nk,google,edges,notifications,setMembers:value=>members=value,advance:ms=>time+=ms}
}
test('only verified live host rooms are discoverable by Google friends',()=>{
  const s=setup()
  assert.equal(s.rpc(guest,{action:'list'}).rooms[0].code,'ABC123')
  s.setMembers([{userId:host,sessionId:'different-tab'}])
  assert.equal(s.rpc(guest,{action:'list'}).rooms.length,0)
  s.google.delete(guest)
  assert.throws(()=>s.rpc(guest,{action:'list'}),e=>e.code===7)
})
test('single-player and invalid room names never register an invite room',()=>{
  const s=setup();s.rows.clear()
  for(const name of ['snake:ABC123','mungtari:bad','evil:ABC123']) s.create(name)
  assert.equal(s.rows.size,0)
})
test('invitations require mutual friendship, an actual host and a matching room',()=>{
  const s=setup()
  assert.throws(()=>s.rpc(guest,{action:'send',targetId:host,matchId}),e=>e.code===9)
  assert.throws(()=>s.rpc(host,{action:'send',targetId:guest,matchId:'wrong'}),e=>e.code===9)
  s.edges.delete(host+guest)
  assert.throws(()=>s.rpc(host,{action:'send',targetId:guest,matchId}),e=>e.code===7)
  assert.throws(()=>s.rpc(host,{action:'send',targetId:host,matchId}),e=>e.code===7)
})
test('send persists only server-owned invites; acceptance consumes exactly once',()=>{
  const s=setup();s.rpc(host,{action:'send',targetId:guest,matchId})
  const invite=s.rpc(guest,{action:'list'}).invites[0]
  assert.equal(invite.fromName,'방장');assert.equal(s.notifications.length,1)
  for(const row of s.rows.values()){assert.equal(row.permissionRead,0);assert.equal(row.permissionWrite,0)}
  assert.throws(()=>s.rpc(host,{action:'respond',targetId:host,id:invite.id,accept:true}))
  assert.equal(s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}).room.code,'ABC123')
  assert.equal(s.rpc(guest,{action:'list'}).invites.length,0)
  assert.throws(()=>s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}),e=>e.code===9)
})
test('full, departed and restarted rooms reject stale invitations; decline still works',()=>{
  const s=setup();s.rpc(host,{action:'send',targetId:guest,matchId})
  const invite=s.rpc(guest,{action:'list'}).invites[0]
  s.setMembers([{userId:host,sessionId:'host-session'},{userId:'third',sessionId:'third-session'}])
  assert.throws(()=>s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}),e=>e.code===9)
  s.setMembers([{userId:host,sessionId:'new-session'}]);s.create('mungtari:ABC123','new-session')
  assert.throws(()=>s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}),e=>e.code===9)
  assert.equal(s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:false}).room,null)
})
test('expiry, throttling and removed friendships are enforced at the server',()=>{
  const s=setup();s.rpc(host,{action:'send',targetId:guest,matchId})
  assert.throws(()=>s.rpc(host,{action:'send',targetId:guest,matchId}),e=>e.code===8)
  const invite=s.rpc(guest,{action:'list'}).invites[0]
  s.edges.delete(guest+host)
  assert.equal(s.rpc(guest,{action:'list'}).invites.length,1)
  assert.throws(()=>s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}),e=>e.code===7)
  s.edges.add(guest+host);s.advance(300001)
  assert.equal(s.rpc(guest,{action:'list'}).invites.length,1)
  assert.throws(()=>s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:true}),e=>e.code===9)
  s.rpc(guest,{action:'respond',targetId:host,id:invite.id,accept:false})
  assert.equal(s.rpc(guest,{action:'list'}).invites.length,0)
})

test('only host controls waiting-room availability; started games cannot be joined',()=>{
 const s=setup()
 assert.throws(()=>s.rpc(guest,{action:'availability',matchId,joinable:true}),e=>e.code===7)
 s.rpc(host,{action:'availability',matchId,joinable:false})
 assert.equal(s.rpc(guest,{action:'list'}).rooms.length,0)
 assert.throws(()=>s.rpc(guest,{action:'join',targetId:host,matchId}),e=>e.code===9)
 s.rpc(host,{action:'availability',matchId,joinable:true})
 assert.equal(s.rpc(guest,{action:'list'}).rooms.length,1)
})


test('share links are host-created, server-owned and resolve for a guest without friendship',()=>{
 const s=setup()
 assert.throws(()=>s.rpc(guest,{action:'share',matchId}), e=>e.code===9)
 const {token}=s.rpc(host,{action:'share',matchId})
 assert.match(token,/^[0-9a-f]{32}$/)
 assert.equal(s.rpc(host,{action:'share',matchId}).token,token)
 s.google.delete(guest);s.edges.clear()
 assert.equal(s.rpc(guest,{action:'resolve',token}).room.matchId,matchId)
 assert.throws(()=>s.rpc(host,{action:'resolve',token}),e=>e.code===9)
 assert.throws(()=>s.rpc(guest,{action:'resolve',token:'../bad'}),e=>e.code===3)
 assert.throws(()=>s.rpc(guest,{action:'resolve',token:'0'.repeat(32)}),e=>e.code===5)
 for(const row of s.rows.values()){assert.equal(row.permissionRead,0);assert.equal(row.permissionWrite,0)}
})
test('internal invite and external link identify the same room lifetime',()=>{
 const s=setup();s.rpc(host,{action:'send',targetId:guest,matchId})
 const invite=s.rpc(guest,{action:'list'}).invites[0]
 assert.equal(s.rpc(guest,{action:'resolve',token:invite.room.linkId}).room.matchId,invite.room.matchId)
 s.setMembers([{userId:host,sessionId:'host-session'},{userId:'another',sessionId:'other'}])
 assert.throws(()=>s.rpc(guest,{action:'resolve',token:invite.room.linkId}),e=>e.code===9)
 s.setMembers([{userId:host,sessionId:'new-session'}]);s.create('mungtari:ABC123','new-session');s.rpc(host,{action:'availability',matchId,joinable:true})
 assert.throws(()=>s.rpc(guest,{action:'resolve',token:invite.room.linkId}),e=>e.code===9)
})
test('short links reject expired, started and departed rooms instead of recreating them',()=>{
 const s=setup(),{token}=s.rpc(host,{action:'share',matchId})
 s.rpc(host,{action:'availability',matchId,joinable:false})
 assert.throws(()=>s.rpc(guest,{action:'resolve',token}),e=>e.code===9)
 s.rpc(host,{action:'availability',matchId,joinable:true});s.advance(30*60*1000+1)
 assert.throws(()=>s.rpc(guest,{action:'resolve',token}),e=>e.code===5)
 s.rpc(host,{action:'share',matchId});assert.equal(s.rpc(guest,{action:'resolve',token}).room.code,'ABC123')
 s.setMembers([])
 assert.throws(()=>s.rpc(guest,{action:'resolve',token}),e=>e.code===9)
})


test('join friend creates a usable short link even when the host never shared one',()=>{
 const s=setup()
 const {room}=s.rpc(guest,{action:'join',targetId:host,matchId})
 assert.equal(s.rpc(guest,{action:'resolve',token:room.linkId}).room.matchId,matchId)
})

test('authoritative yacht availability comes from match signal, not writable relay flags',()=>{
 const s=setup(),id='33333333-3333-4333-8333-333333333333.node'
 const room={gameId:'yacht',code:'ABC234',matchId:id,hostId:host,hostName:'방장',sessionId:'host-session',createdAt:1000000,joinable:true,linkId:'a'.repeat(32)}
 s.nk.storageWrite([{collection:'playhub_friend_rooms',key:'host',userId:host,value:room,permissionRead:0,permissionWrite:0}])
 let joinable=true,existing=false
 s.nk.matchSignal=(_id,raw)=>{const data=JSON.parse(raw);return JSON.stringify(data.action==='resume'?(existing?room:null):{...room,joinable})}
 assert.equal(s.rpc(guest,{action:'list'}).rooms[0].gameId,'yacht')
 assert.throws(()=>s.rpc(host,{action:'availability',matchId:id,joinable:true}),e=>e.code===7)
 const {token}=s.rpc(host,{action:'share',matchId:id})
 s.rpc(host,{action:'send',targetId:guest,matchId:id})
 assert.equal(s.rpc(guest,{action:'list'}).invites[0].room.linkId,token)
 joinable=false
 assert.equal(s.rpc(guest,{action:'list'}).rooms.length,0)
 assert.throws(()=>s.rpc(guest,{action:'resolve',token}))
 existing=true;s.advance(31*60*1000)
 assert.equal(s.rpc(guest,{action:'resolve',token}).room.matchId,id)
 existing=false;assert.throws(()=>s.rpc(guest,{action:'resolve',token}),e=>e.code===5)
 s.nk.matchSignal=()=>{throw Error('match gone')}
 assert.equal(s.rpc(guest,{action:'list'}).rooms.length,0)
})

test('portal invitation controls respect each registered game capacity',()=>{
 const room=(gameId,count)=>({gameId,joinable:true,others:Array.from({length:count},()=>({userId:'p',displayName:'P'}))})
 assert.equal(canInviteFromRoom(room('mungtari',0)),true)
 assert.equal(canInviteFromRoom(room('mungtari',1)),false)
 assert.equal(canInviteFromRoom(room('yacht',2)),true)
 assert.equal(canInviteFromRoom(room('yacht',3)),false)
 assert.equal(canInviteFromRoom(room('snake',0)),false)
 assert.equal(canInviteFromRoom({...room('yacht',0),joinable:false}),false)
})
