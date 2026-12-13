import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { filterProfanity } from '../packages/game-sdk/index.js'
import { chatName, safeChatText, validateNickname } from '../app/lib/playhub.ts'

const FOODS = ['떡볶이', '김밥', '순대', '붕어빵', '호떡', '만두', '라면', '치킨', '피자', '비빔밥', '짜장면', '탕수육', '떡국', '호빵', '핫도그', '와플', '딸기', '바나나', '고구마', '계란말이', '군만두', '꿀떡', '약과', '식혜']
const isFood = text => FOODS.includes(text)

test('profanity becomes a food name, including spaced, numbered and jamo forms', () => {
  for (const word of ['씨발', '씨 발', '씨1발', 'ㅅㅂ', '개 새 끼', 'FUCK', 'f.u.c.k', '미친년']) assert.ok(isFood(filterProfanity(word)), word)
  assert.match(filterProfanity('너 씨 발 뭐야'), /^너 \S+ 뭐야$/)
  assert.match(filterProfanity('병신같이 던지네'), /^\S+같이 던지네$/)
})

test('same text always gets the same food', () => {
  assert.equal(filterProfanity('ㅅㅂ 졌다'), filterProfanity('ㅅㅂ 졌다'))
})

test('normal words that look similar are kept', () => {
  for (const text of ['다시 발사!', '시발점에서 출발', '시바견 귀엽다', '새끼 강아지', '보지 마', '껌 씹어', '안녕하세요', 'class pass']) assert.equal(filterProfanity(text), text)
})

test('chat text is filtered and still at most 200 characters', () => {
  assert.ok(isFood(safeChatText('  씨발  ')))
  const long = safeChatText('ㅅㅂ'.repeat(100))
  assert.ok(Array.from(long).length <= 200)
  assert.equal(safeChatText('ㅋㅋ 빗나감'), 'ㅋㅋ 빗나감')
  assert.equal(safeChatText('   '), null)
})

test('chat names shorten guest names and hide profanity', () => {
  assert.equal(chatName('guest_7bfe306c815e4d7c', 'user-1'), '게스트 7bfe')
  assert.equal(chatName('콩에', 'user-1'), '콩에')
  assert.ok(isFood(chatName('씨발', 'user-1')))
  assert.equal(chatName('', 'abcd-1234'), '게스트 abcd')
})

test('nicknames with profanity are saved with a food name instead', () => {
  assert.ok(isFood(validateNickname('씨발')))
  assert.match(validateNickname('씨발왕자'), /^\S+왕자$/)
  assert.equal(validateNickname('콩이아빠'), '콩이아빠')
  assert.ok(Array.from(validateNickname('병신병신병신병신병신병신')).length <= 12)
})

test('server copy (infra/nakama/src/profanity.ts) matches the SDK word lists and results', () => {
  const ctx = vm.createContext({})
  vm.runInContext(ts.transpileModule(readFileSync(new URL('../infra/nakama/src/profanity.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None } }).outputText, ctx)
  const sdk = readFileSync(new URL('../packages/game-sdk/index.js', import.meta.url), 'utf8')
  const list = name => [...vm.runInNewContext(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\])`).exec(sdk)[1])]
  assert.deepEqual([...ctx.PLAYHUB_BAD_WORDS], list('BAD_WORDS').sort((a, b) => b.length - a.length))
  assert.deepEqual([...ctx.PLAYHUB_OK_WORDS], list('OK_WORDS'))
  assert.deepEqual([...ctx.PLAYHUB_FOODS], list('FOODS'))
  const samples = [...list('BAD_WORDS'), ...list('OK_WORDS'), '씨 1 발', '너 씨 발 뭐야', '다시 발사!', 'f.u.c.k you', 'ㅅㅂ 졌다 ㅈㄴ 아깝', '시발점 시발', '😀ㅅㅂ😀', '', 'class pass', 'ㅅㅂ'.repeat(100)]
  for (const text of samples) assert.equal(ctx.playHubFilterProfanity(text), filterProfanity(text), text)
})
