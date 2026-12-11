import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const source = ts.transpileModule(readFileSync(new URL('../infra/nakama/src/profile.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None } }).outputText
const device = '0182f8ac-83ff-4225-aabb-012345678901'
const legacy = 'guest_0182f8ac83ff4225'
function setup(username = legacy) {
  const runtime = vm.createContext({}); vm.runInContext(source, runtime)
  const account = {user: {id:'u1',username,googleId:'linked-google'}, devices:[{id:device}]}
  const writes = [], occupied = new Set()
  const nk = {
    accountGetId: () => account,
    usersGetUsername: ([name]) => occupied.has(name) ? [{username:name}] : [],
    sqlExec: (sql, args) => { writes.push({sql,args}); if (account.user.username !== args[2]) return {rowsAffected:0}; account.user.username=args[0]; return {rowsAffected:1} },
  }
  return {runtime,account,nk,writes,occupied}
}
test('new device names are readable, deterministic, valid and at most 12 characters', () => {
  const {runtime,nk}=setup()
  for(let i=0;i<1000;i++) {
    const request={account:{id:device+i},username:legacy,create:true}
    runtime.beforePlayHubDeviceLogin({},null,nk,request)
    assert.match(request.username,/^[가-힣]+_[0-9]{6}$/)
    assert.ok(request.username.length<=12)
    assert.equal(request.username,runtime.playHubAnimalName(device+i,0))
  }
})
test('occupied guest names are skipped and allocation exhaustion fails explicitly',()=>{
  const {runtime,nk,occupied}=setup()
  occupied.add(runtime.playHubAnimalName(device,0))
  const request={account:{id:device},username:legacy}
  runtime.beforePlayHubDeviceLogin({},null,nk,request)
  assert.equal(request.username,runtime.playHubAnimalName(device,1))
  nk.usersGetUsername=()=>[{username:'taken'}]
  assert.throws(()=>runtime.beforePlayHubDeviceLogin({},null,nk,{account:{id:device}}),e=>e.code===8)
})
test('legacy defaults migrate once, retaining identity and Google link',()=>{
  const {runtime,nk,account,writes}=setup()
  runtime.beforePlayHubGetAccount({userId:'u1'},null,nk)
  assert.match(account.user.username,/^[가-힣]+_[0-9]{6}$/)
  assert.equal(account.user.id,'u1');assert.equal(account.user.googleId,'linked-google')
  runtime.beforePlayHubGetAccount({userId:'u1'},null,nk)
  assert.equal(writes.length,1)
  assert.deepEqual(Array.from(writes[0].args).slice(1),['u1',legacy])
  assert.match(writes[0].sql,/WHERE id = \$2 AND username = \$3/)
})
test('custom and non-device-derived names are never truncated or migrated',()=>{
  for(const name of ['내가직접정한아주긴닉네임입니다','guest_aaaaaaaaaaaaaaaa','토끼친구']) {
    const {runtime,nk,writes}=setup(name)
    runtime.beforePlayHubGetAccount({userId:'u1'},null,nk)
    assert.equal(writes.length,0)
  }
})
test('a concurrent explicit rename wins over automatic migration',()=>{
  const {runtime,nk,account}=setup()
  const execute=nk.sqlExec
  nk.sqlExec=(sql,args)=>{account.user.username='직접지은이름';return execute(sql,args)}
  runtime.beforePlayHubGetAccount({userId:'u1'},null,nk)
  assert.equal(account.user.username,'직접지은이름')
})
test('migration retries a unique-name race but never swallows database failures',()=>{
  const {runtime,nk,account,occupied}=setup()
  const execute=nk.sqlExec;let calls=0
  nk.sqlExec=(sql,args)=>{if(!calls++){occupied.add(args[0]);throw Error('unique')}return execute(sql,args)}
  runtime.beforePlayHubGetAccount({userId:'u1'},null,nk)
  assert.equal(account.user.username,runtime.playHubAnimalName('u1',1))
  const other=setup();other.nk.sqlExec=()=>{throw Error('db offline')}
  assert.throws(()=>other.runtime.beforePlayHubGetAccount({userId:'u1'},null,other.nk),/db offline/)
})
