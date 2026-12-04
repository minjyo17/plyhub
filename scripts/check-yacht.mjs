// Local-only integration check. Creates and removes its own disposable accounts.
import {Client} from '@heroiclabs/nakama-js'
import {openYachtRoom} from '../app/lib/yacht-room.ts'
import assert from 'node:assert/strict'
import {randomUUID, randomInt} from 'node:crypto'
const client=new Client('playhub-local-server-key','127.0.0.1','7350',false)
const peers=[],code='T'+Array.from({length:5},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
const keys=['ones','twos','threes','fours','fives','sixes','threeKind','fourKind','fullHouse','smallStraight','largeStraight','yacht','chance']
const wait=async predicate=>{const end=Date.now()+8000;while(!predicate()){if(Date.now()>end)throw Error('Timed out waiting for authoritative state');await new Promise(r=>setTimeout(r,20))}}
async function connect(peer,id){
 if(peer===peers[0]) {
  let connected=true
  const handle=await openYachtRoom({client,session:peer.session,secure:false,code,create:false,assertCurrent(){},registerClose:()=>()=>{},handlers:{onPresence(){},onClose(){connected=false},onData(data,from){assert.equal(from.userId,'server');if(data.type==='state')peer.state=data.state;else peer.errors.push(data.message)}}})
  assert.equal(handle.matchId,id)
  peer.socket={get isConnected(){return connected},sendMatchState:(_id,_op,data)=>handle.send(JSON.parse(data)),disconnect:()=>handle.leave()}
  await handle.send({action:'sync'});await wait(()=>peer.state);return
 }
 const socket=client.createSocket(false,false);peer.socket=socket
 socket.onmatchdata=e=>{const data=JSON.parse(new TextDecoder().decode(e.data));if(data.type==='state')peer.state=data.state;else peer.errors.push(data.message)}
 await socket.connect(peer.session,false);await socket.joinMatch(id);await socket.sendMatchState(id,1,JSON.stringify({action:'sync'}))
 await wait(()=>peer.state)
}
async function command(peer,action,extra={}){
 const revision=peer.state.revision,errors=peer.errors.length
 await peer.socket.sendMatchState(peer.matchId,1,JSON.stringify({action,revision,...extra}))
 await wait(()=>peer.state.revision>revision||peer.errors.length>errors)
 if(peer.errors.length>errors)throw Error(peer.errors.at(-1))
 await wait(()=>peers.slice(0,4).filter(p=>p.socket?.isConnected).every(p=>p.state?.revision>=peer.state.revision))
}
try {
 for(let i=0;i<5;i++)peers.push({session:await client.authenticateDevice(`yacht-test-${randomUUID()}`,true,`yacht_test_${randomUUID().slice(0,8)}`),errors:[],state:null,socket:null,matchId:''})
 const created=await client.rpc(peers[0].session,'playhub_yacht_room',{code,create:true})
 const id=created.payload.matchId
 peers[0].matchId=id;await connect(peers[0],id)
 const link=(await client.rpc(peers[0].session,'playhub_invites',{action:'share',matchId:id})).payload.token
 assert.equal((await client.rpc(peers[1].session,'playhub_invites',{action:'resolve',token:link})).payload.room.matchId,id)
 for(let i=1;i<4;i++){
  if(i===3)assert.equal((await client.rpc(peers[4].session,'playhub_invites',{action:'resolve',token:link})).payload.room.matchId,id)
  peers[i].matchId=id;await connect(peers[i],id)
 }
 await assert.rejects(client.rpc(peers[4].session,'playhub_invites',{action:'resolve',token:link}))
 console.log('PASS: server-owned invite link allows 3-player lobby and rejects full room')
 await wait(()=>peers.slice(0,4).every(p=>p.state?.players.length===4))
 let denied=false
 try{await connect(peers[4],id)}catch{denied=true}finally{peers[4].socket?.disconnect(false)}
 assert.equal(denied,true);console.log('PASS: 4 players join; fifth player rejected')
 for(let i=0;i<4;i++)await command(peers[i],'ready',{ready:true})
 await command(peers[0],'start');assert.equal(peers[0].state.phase,'playing')
 await assert.rejects(client.rpc(peers[4].session,'playhub_invites',{action:'resolve',token:link}))
 assert.equal((await client.rpc(peers[1].session,'playhub_invites',{action:'resolve',token:link})).payload.room.matchId,id)
 await assert.rejects(client.writeLeaderboardRecord(peers[0].session,'playhub-yacht',{score:'375'}))
 const errors=peers[1].errors.length
 await peers[1].socket.sendMatchState(id,1,JSON.stringify({action:'roll',revision:peers[1].state.revision}))
 await wait(()=>peers[1].errors.length>errors);assert.equal(peers[0].state.rolls,0)
 await command(peers[0],'roll');const dice=[...peers[0].state.dice]
 await command(peers[0],'hold',{index:0,held:true});await command(peers[0],'roll');assert.equal(peers[0].state.dice[0],dice[0])
 peers[0].socket.disconnect(false)
 await wait(()=>!peers[1].state.players[0].connected)
 peers[0].state=null;await connect(peers[0],id);assert.equal(peers[0].state.rolls,2);assert.equal(peers[0].state.held[0],true)
 console.log('PASS: ready/start, turn enforcement, held dice and reconnect restore')
 for(const category of keys)for(let i=0;i<4;i++){
  if(!(i===0&&category==='ones'))await command(peers[i],'roll')
  await command(peers[i],'score',{category,score:9999})
 }
 assert.ok(peers.slice(0,4).every(p=>p.state.phase==='finished'&&p.state.players.every(x=>Object.keys(x.scores).length===13&&x.total<=375)))
 await wait(()=>peers[0].state.rankingStatus==='saved')
 const ranking=await client.listLeaderboardRecords(peers[0].session,'playhub-yacht',peers.slice(0,4).map(p=>p.session.user_id),100)
 for(const p of peers.slice(0,4)){
  const record=ranking.owner_records.find(r=>r.owner_id===p.session.user_id)
  assert.ok(record);assert.equal(Number(record.score),p.state.players.find(x=>x.userId===p.session.user_id).total)
 }
 console.log('PASS: 52 turns completed; four server-saved rankings; client score writes rejected')
}finally{
 for(const peer of peers)peer.socket?.disconnect(false)
 const cleanup=await Promise.allSettled(peers.map(peer=>client.deleteAccount(peer.session)))
 if(cleanup.some(result=>result.status==='rejected'))throw Error('Disposable account cleanup failed')
 console.log(`Cleaned ${peers.length} disposable accounts`)
}
