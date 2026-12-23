import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const root = new URL('../', import.meta.url).pathname
const games = path.join(root, 'examples/games')

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist'].includes(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(full))
    else if (/\.(ts|js|mjs)$/.test(entry.name)) out.push(full)
  }
  return out
}

test('games never bundle the SDK: only type imports from @playhub/game-sdk', async () => {
  const offenders = []
  for (const file of await sources(games)) {
    const text = await readFile(file, 'utf8')
    for (const line of text.split('\n')) {
      if (/from\s+['"]@playhub\/game-sdk(\/ui)?['"]/.test(line) && !/^\s*import\s+type\b/.test(line)) offenders.push(`${path.relative(root, file)}: ${line.trim()}`)
    }
  }
  assert.deepEqual(offenders, [], '게임은 포털의 /sdk/v1/에서 SDK를 받아야 한다')
})

test('games load the SDK only from the portal /sdk/v1/ path', async () => {
  const loaders = []
  for (const file of await sources(games)) {
    const text = await readFile(file, 'utf8')
    if (text.includes('/sdk/v1/index.js')) loaders.push(path.relative(path.join(root, 'examples/games'), file).split(path.sep)[0])
  }
  assert.deepEqual([...new Set(loaders)].sort(), ['bath-dodge', 'block-drop', 'cosmic-merge', 'mungtari', 'sdk-demo', 'yacht'])
})

test('multiplayer games draw room chat with the portal UI SDK', async () => {
  const users = []
  for (const file of await sources(games)) {
    if (/\bmountChat\b/.test(await readFile(file, 'utf8'))) users.push(path.relative(games, file).split(path.sep)[0])
  }
  assert.deepEqual([...new Set(users)].sort(), ['bath-dodge', 'block-drop', 'mungtari', 'yacht'])
})

test('multiplayer games draw the room list with the portal UI SDK', async () => {
  const users = []
  for (const file of await sources(games)) {
    if (/\bmountRooms\b/.test(await readFile(file, 'utf8'))) users.push(path.relative(games, file).split(path.sep)[0])
  }
  assert.deepEqual([...new Set(users)].sort(), ['bath-dodge', 'block-drop', 'mungtari', 'yacht'])
})

test('multiplayer games draw the waiting room with the portal UI SDK', async () => {
  const users = []
  for (const file of await sources(games)) {
    if (/\bmountWaitingRoom\b/.test(await readFile(file, 'utf8'))) users.push(path.relative(games, file).split(path.sep)[0])
  }
  assert.deepEqual([...new Set(users)].sort(), ['bath-dodge', 'block-drop', 'mungtari', 'yacht'])
})

test('games with a score ranking draw it with the portal UI SDK', async () => {
  const users = []
  for (const file of await sources(games)) {
    if (/\bmountLeaderboard\b/.test(await readFile(file, 'utf8'))) users.push(path.relative(games, file).split(path.sep)[0])
  }
  assert.deepEqual([...new Set(users)].sort(), ['bath-dodge', 'block-drop', 'cosmic-merge', 'mungtari', 'sdk-demo', 'yacht'])
})

test('portal serves packages/game-sdk at /sdk/v1 with CORS', async () => {
  const config = await readFile(path.join(root, 'nuxt.config.ts'), 'utf8')
  assert.match(config, /new URL\('\.\/packages\/game-sdk', import\.meta\.url\)/)
  // fallthrough가 빠지면 Vercel이 1년 immutable 캐시를 붙여 게임이 새 SDK를 못 받는다
  assert.match(config, /baseURL: '\/sdk\/v1', fallthrough: true/)
  assert.match(config, /'\/sdk\/v1\/\*\*':[\s\S]*'access-control-allow-origin': '\*'/)
})
