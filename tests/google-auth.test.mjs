import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const source = ['google-auth.ts', 'profile.ts', 'friends.ts', 'profanity.ts', 'direct-chat.ts', 'invites.ts','yacht.ts', 'lobby.ts', 'main.ts'].map(name => readFileSync(new URL(`../infra/nakama/src/${name}`, import.meta.url), 'utf8')).join('\n')
const context = vm.createContext({ nkruntime: { SortOrder: { DESCENDING: 'desc' }, Operator: { BEST: 'best' } } })
vm.runInContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None } }).outputText, context)
const clientId = '123456-test.apps.googleusercontent.com'
const nk = { base64Decode: text => Buffer.from(text, 'base64'), binaryToString: bytes => bytes.toString('utf8'), leaderboardCreate() {} }
const hooks = {}
context.InitModule({}, { info() {} }, nk, {
  registerRtBefore() {}, registerRtAfter() {}, registerMatch() {},registerRpc() {},
  registerBeforeUpdateAccount() {},
  registerBeforeAuthenticateDevice() {}, registerBeforeGetAccount() {},
  registerBeforeListFriends() {}, registerBeforeAddFriends() {}, registerBeforeDeleteFriends() {},
  registerBeforeBlockFriends() {}, registerBeforeListFriendsOfFriends() {},
  registerBeforeImportFacebookFriends() {}, registerBeforeImportSteamFriends() {},
  registerBeforeAuthenticateGoogle(fn) { hooks.login = fn },
  registerBeforeLinkGoogle(fn) { hooks.link = fn },
})
const jwt = claims => `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.unsigned-test`
function check(token, id = clientId) {
  const ctx = { env: { GOOGLE_CLIENT_ID: id } }
  const login = { account: { token }, create: false }
  const link = { token }
  return [() => hooks.login(ctx, null, nk, login), () => hooks.link(ctx, null, nk, link)]
}
test('login and linking are disabled when Google Client ID is not configured', () => {
  for (const fn of check(jwt({ aud: clientId }), '')) assert.throws(fn, e => e.code === 9)
})
test('both endpoints reject another OAuth client audience or authorized party', () => {
  for (const claims of [{ aud: 'other' }, { aud: clientId, azp: 'other' }, { aud: [clientId] }, {}]) {
    for (const fn of check(jwt(claims))) assert.throws(fn, e => e.code === 16)
  }
})
test('both endpoints reject malformed and oversized credentials', () => {
  for (const token of [undefined, '', 'auth-code', 'a.%%%%.b', 'a.e30.', 'a.' + 'a'.repeat(17000) + '.b']) {
    for (const fn of check(token)) assert.throws(fn, e => e.code === 16)
  }
})
test('matching audience continues to built-in Google signature validation without changing the request', () => {
  for (const claims of [{ aud: clientId }, { aud: clientId, azp: clientId }]) {
    for (const fn of check(jwt(claims))) assert.ok(fn())
  }
  // These test strings are NOT valid signed credentials. Only the pre-hook is tested here.
})
