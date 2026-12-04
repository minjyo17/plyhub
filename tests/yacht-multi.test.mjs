import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {scoreDice,CATEGORIES} from '../examples/games/yacht/src/rules.ts'
function fixture(count=2) {
 let now=1000000
 const ctx=vm.createContext({Date:{now:()=>now}})
 vm.runInContext(ts.transpileModule(readFileSync(new URL('../infra/nakama/src/yacht.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.None}}).outputText,ctx)
 const messages=[],nk={accountGetId:id=>({user:{username:`Player ${id}`}}),uuidv4:()=> '00000005-0000-4000-8000-000000000000',binaryToString:data=>new TextDecoder().decode(data)}
 const dispatcher={broadcastMessage:(code,text,to)=>messages.push({code,...JSON.parse(text),to})}
 const handler=ctx.yachtMatch
 let state=handler.matchInit({},null,nk,{code:'ABC234',host:'p0'}).state
 const presence=(id,session=id)=>({userId:id,sessionId:session,username:id,node:'test'})
 const join=(id,session=id)=>{const p=presence(id,session);const result=handler.matchJoinAttempt({},null,nk,dispatcher,0,state,p,{});if(result.accept)handler.matchJoin({},null,nk,dispatcher,0,state,[p]);return result}
 const send=(id,action,extra={},session=id)=>{const before=messages.length;handler.matchLoop({},null,nk,dispatcher,0,state,[{sender:presence(id,session),opCode:1,data:new TextEncoder().encode(JSON.stringify({action,revision:state.revision,...extra}))}]);return messages.slice(before)}
 const leave=(id,session=id)=>handler.matchLeave({},null,nk,dispatcher,0,state,[presence(id,session)])
 const tick=(ms)=>{now+=ms;return handler.matchLoop({},null,nk,dispatcher,0,state,[])}
 for(let i=0;i<count;i++)assert.equal(join(`p${i}`).accept,true)
 const start=()=>{for(const p of state.players)send(p.userId,'ready',{ready:true});send('p0','start')}
 return {ctx,handler,nk,state,messages,join,send,leave,tick,start}
}
test('authoritative yacht: solo and server scoring agree for every dice combination',()=>{
 const f=fixture(0)
 for(let n=0;n<6**5;n++) {
  let rem=n;const dice=Array.from({length:5},()=>{const d=rem%6+1;rem=Math.floor(rem/6);return d})
  for(const {id} of CATEGORIES)assert.equal(f.ctx.yachtScore(dice,id),scoreDice(dice,id))
 }
})
test('authoritative yacht: reserves four seats and rejects duplicate sessions and fifth players',()=>{
 const f=fixture(4)
 assert.equal(f.join('p4').accept,false)
 assert.equal(f.join('p0','another-window').accept,false)
 assert.equal(f.state.players.length,4)
})
test('authoritative yacht: requires host, two players and all-ready before starting',()=>{
 const f=fixture(1)
 assert.equal(f.send('p0','start').at(-1).type,'error')
 f.join('p1');f.send('p0','ready',{ready:true})
 assert.equal(f.send('p0','start').at(-1).type,'error')
 f.send('p1','ready',{ready:true})
 assert.equal(f.send('p1','start').at(-1).type,'error')
 f.send('p0','start');assert.equal(f.state.phase,'playing')
 assert.equal(f.join('late-player').accept,false)
})
test('authoritative yacht: forbids off-turn, stale duplicate and client-forged rolls/scores',()=>{
 const f=fixture();f.start()
 assert.equal(f.send('p1','roll').at(-1).type,'error')
 assert.equal(f.send('p0','score',{category:'yacht',score:5000}).at(-1).type,'error')
 const revision=f.state.revision
 f.send('p0','roll',{dice:[1,1,1,1,1],score:5000})
 assert.deepEqual(Array.from(f.state.dice),[6,6,6,6,6])
 assert.equal(f.send('p0','roll',{revision}).at(-1).type,'error')
 assert.equal(f.state.rolls,1)
 f.send('p0','score',{category:'yacht',score:5000})
 assert.equal(f.state.players[0].scores.yacht,50)
 assert.equal(f.state.turn,1)
})
test('authoritative yacht: holds, three-roll cap and consumed zero-score slots',()=>{
 const f=fixture();f.start();f.send('p0','roll');f.send('p0','hold',{index:0,held:true})
 assert.equal(f.state.held[0],true)
 assert.equal(f.send('p0','hold',{index:-1,held:true}).at(-1).type,'error')
 f.send('p0','roll');f.send('p0','roll')
 assert.equal(f.send('p0','roll').at(-1).type,'error')
 f.send('p0','score',{category:'ones'});assert.equal(f.state.players[0].scores.ones,0)
 assert.equal(f.state.rolls,0);assert.ok(f.state.held.every(v=>!v))
 f.send('p1','roll');f.send('p1','score',{category:'chance'})
 f.send('p0','roll');assert.equal(f.send('p0','score',{category:'ones'}).at(-1).type,'error')
})
test('authoritative yacht: completes all 52 turns and stops accepting moves',()=>{
 const f=fixture(4);f.start()
 for(const {id} of CATEGORIES)for(let i=0;i<4;i++){assert.equal(f.state.turn,i);f.send(`p${i}`,'roll');f.send(`p${i}`,'score',{category:id})}
 assert.equal(f.state.phase,'finished');assert.ok(f.state.players.every(p=>Object.keys(p.scores).length===13))
 const revision=f.state.revision
 assert.equal(f.send('p0','roll').at(-1).type,'error');assert.equal(f.state.revision,revision)
})
test('authoritative yacht: reconnect restores scores/dice and old sessions cannot act',()=>{
 const f=fixture();f.start();f.send('p0','roll');f.send('p0','hold',{index:0,held:true});f.leave('p0');f.tick(30000)
 assert.equal(f.join('p0','resumed').accept,true)
 assert.equal(f.state.rolls,1);assert.equal(f.state.held[0],true)
 assert.equal(f.send('p0','roll').length,0)
 f.send('p0','roll',{},'resumed');assert.equal(f.state.rolls,2)
})
test('authoritative yacht: disconnect expires in 60 seconds and explicit forfeit advances play',()=>{
 const f=fixture(3);f.start();f.leave('p0');f.tick(60000)
 assert.equal(f.state.players[0].forfeited,true);assert.equal(f.state.turn,1)
 assert.equal(f.join('p0','late').accept,false)
 f.send('p1','abandon');assert.equal(f.state.phase,'finished');assert.equal(f.state.players[2].forfeited,false)
})
test('authoritative yacht: timeouts record zero and two consecutive misses forfeit',()=>{
 const f=fixture(3);f.start();f.tick(90000)
 assert.equal(f.state.players[0].scores.ones,0);assert.equal(f.state.turn,1)
 for(let i=1;i<3;i++){f.send(`p${i}`,'roll');f.send(`p${i}`,'score',{category:'chance'})}
 f.tick(90000);assert.equal(f.state.players[0].forfeited,true);assert.equal(f.state.turn,1)
})
test('authoritative yacht: transfers lobby host and expires empty rooms',()=>{
 const f=fixture();f.leave('p0');assert.equal(f.state.host,'p1');assert.equal(f.state.players.length,1)
 f.leave('p1');assert.equal(f.tick(90001),null)
})
