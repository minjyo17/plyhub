import { test, mock, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { Client } from '@heroiclabs/nakama-js'
import { createPlayHubSdk } from '../app/lib/playhub.ts'
import { mergeDirectMessages } from '../app/lib/direct-chat.ts'
const me='11111111-1111-4111-8111-111111111111', peer='22222222-2222-4222-8222-222222222222', other='33333333-3333-4333-8333-333333333333'
const channel=`4.${me}.${peer}.`
const source=ts.transpileModule(readFileSync(new URL('../infra/nakama/src/direct-chat.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.None}}).outputText
function runtime() {
 const ctx=vm.createContext({});vm.runInContext(source,ctx)
 const rows=new Map(), messages=new Map(), notifications=[]
 const key=r=>`${r.collection}:${r.userId}:${r.key}`
 const nk={
  friendsList:()=>({friends:[]}),
  storageRead:refs=>refs.map(r=>rows.get(key(r))).filter(Boolean),
  storageWrite:refs=>{for(const r of refs) rows.set(key(r),{...r,version:'v1'});return refs},
  storageList:(id,col)=>({objects:[...rows.values()].filter(r=>r.userId===id&&r.collection===col)}),
  usersGetId:ids=>ids.map(userId=>({userId,username:'졸린토끼_123456'})),
  channelIdBuild:(a,b)=>`4.${[a,b].sort().join('.')}.`,
  channelMessagesList:id=>({messages:messages.get(id)||[]}),
  notificationSend:(...args)=>notifications.push(args),
 }
 return {ctx,nk,rows,messages,notifications}
}
const input=text=>({channelMessageSend:{channelId:channel,content:JSON.stringify({text})}})
test('DM send enforces text, both-sided blocks and rate limits; room chats are unchanged',()=>{
 const {ctx,nk}=runtime(), send=(text)=>ctx.beforePlayHubDirectSend({userId:me},null,nk,input(text))
 assert.throws(()=>send(' '),e=>e.code===3);assert.throws(()=>send('x'.repeat(201)),e=>e.code===3)
 for(let i=0;i<5;i++) assert.equal(JSON.parse(send(' hi\nthere ').channelMessageSend.content).text,'hi there')
 assert.throws(()=>send('sixth'),e=>e.code===8)
 nk.friendsList=id=>({friends:id===peer?[{user:{userId:me}}]:[]})
 assert.throws(()=>send('blocked'),e=>e.code===7)
 const room={channelMessageSend:{channelId:'2...room',content:'anything'}}
 assert.equal(ctx.beforePlayHubDirectSend({userId:me},null,nk,room),room)
})
test('successful native DM sends index both participants only, with server-only permissions',()=>{
 const {ctx,nk,rows,notifications}=runtime()
 ctx.afterPlayHubDirectSend({userId:me},null,nk,null,input('failed'));assert.equal(rows.size,0)
 ctx.afterPlayHubDirectSend({userId:me},null,nk,{},input('hello'))
 assert.equal(rows.size,2)
 for(const r of rows.values()) {assert.equal(r.permissionRead,0);assert.equal(r.permissionWrite,0)}
 assert.deepEqual(notifications.map(n=>n[0]).sort(),[me,peer]);assert.ok(notifications.every(n=>n[3]===130))
})
test('inbox is scoped to caller and stale read acknowledgements never mark a newer message read',()=>{
 const {ctx,nk,messages}=runtime()
 const rpc=(id,data)=>JSON.parse(ctx.rpcPlayHubDirectChats({userId:id},null,nk,JSON.stringify(data)))
 ctx.afterPlayHubDirectSend({userId:me},null,nk,{},input('hello'))
 messages.set(channel,[{messageId:'new',senderId:me,content:'{"text":"hello"}',createTime:100}])
 assert.equal(rpc(other,{action:'list',userId:peer}).conversations.length,0)
 assert.equal(rpc(peer,{action:'list'}).conversations[0].unread,true)
 rpc(peer,{action:'read',peerId:me,messageId:'old'})
 assert.equal(rpc(peer,{action:'list'}).conversations[0].unread,true)
 rpc(peer,{action:'read',peerId:me,messageId:'new'})
 assert.equal(rpc(peer,{action:'list'}).conversations[0].unread,false)
 assert.throws(()=>rpc(undefined,{action:'list'}),e=>e.code===16)
})
afterEach(()=>mock.restoreAll())
async function sdkHarness() {
 const session={user_id:me,username:'내이름',token:'token',refresh_token:'refresh',isexpired:()=>false,isrefreshexpired:()=>false}
 const socket={connect:mock.fn(async()=>{}),joinChat:mock.fn(async()=>({id:channel})),leaveChat:mock.fn(async()=>{}),disconnect:mock.fn(),writeChatMessage:mock.fn(async()=>({message_id:'sent',code:0,create_time:'2026-12-11T00:00:02Z'}))}
 mock.method(Client.prototype,'authenticateGoogle',async()=>session)
 mock.method(Client.prototype,'getAccount',async()=>({user:{id:me,username:'내이름',google_id:'google'}}))
 mock.method(Client.prototype,'createSocket',()=>socket)
 mock.method(Client.prototype,'listChannelMessages',async()=>({messages:[{message_id:'history',sender_id:peer,username:'상대',content:{text:'이전 대화'},create_time:'2026-12-11T00:00:00Z'}]}))
 const sdk=createPlayHubSdk({url:'http://localhost:7350',serverKey:'test'},{getItem:()=>null,setItem(){}})
 await sdk.loginGoogle('test');return {sdk,socket}
}
test('DM uses native private channels, deduplicates history/echo/ack and rejects foreign messages',async()=>{
 const {sdk,socket}=await sdkHarness(), received=[], inbox=mock.fn()
 const connection=await sdk.connectDirectChats({onInbox:inbox,onClose(){}})
 const thread=await connection.open({userId:peer,displayName:'상대'},m=>received.push(m))
 assert.deepEqual(socket.joinChat.mock.calls[0].arguments,[peer,2,true,true])
 assert.equal(thread.history[0].text,'이전 대화')
 const raw={channel_id:channel,message_id:'sent',sender_id:me,user_id_one:me,user_id_two:peer,content:{text:'hello'},code:0,create_time:'2026-12-11T00:00:02Z'}
 socket.onchannelmessage(raw);await thread.send('hello')
 assert.equal(received.length,2);assert.equal(mergeDirectMessages(thread.history,received).length,2)
 socket.onchannelmessage({...raw,message_id:'foreign',sender_id:other,user_id_one:other,user_id_two:peer})
 socket.onchannelmessage({...raw,message_id:'system',code:3})
 assert.equal(received.length,2)
 socket.onnotification({code:130});assert.ok(inbox.mock.callCount()>0)
 await assert.rejects(connection.open({userId:me},()=>{}),/Invalid chat user/)
 await assert.rejects(thread.send(' '),e=>e.code===3)
 sdk.dispose();await assert.rejects(thread.send('late'),e=>e.code==='STALE_SESSION')
 assert.equal(socket.disconnect.mock.callCount(),1)
})
test('pending history is discarded and socket closes when identity is disposed',async()=>{
 const {sdk,socket}=await sdkHarness()
 const connection=await sdk.connectDirectChats({onInbox(){},onClose(){}})
 let finish
 mock.method(Client.prototype,'listChannelMessages',()=>new Promise(resolve=>{finish=resolve}))
 const pending=connection.open({userId:peer},()=>{})
 await Promise.resolve();await Promise.resolve()
 sdk.dispose();finish({messages:[]})
 await assert.rejects(pending,e=>e.code==='STALE_SESSION')
 assert.equal(socket.disconnect.mock.callCount(),1)
})
