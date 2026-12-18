import test from 'node:test'
import assert from 'node:assert/strict'
import { setStyle, styleVars } from '../packages/game-sdk/ui.js'

test('styleVars: no colors keeps PlayHub defaults (only the theme)', () => {
  assert.deepEqual(styleVars(), { theme: 'light', vars: {} })
  assert.deepEqual(styleVars({ theme: 'dark' }), { theme: 'dark', vars: {} })
})

test('styleVars: accent fills every widget’s accent names and picks readable text on it', () => {
  const { vars } = styleVars({ accent: '#2a9d8f' })
  for (const k of ['--accent', '--mine', '--button', '--live']) assert.equal(vars[k], '#2a9d8f')
  assert.equal(vars['--accent-text'], '#ffffff')
  assert.equal(vars['--mine-text'], '#ffffff')
  assert.equal(styleVars({ accent: '#f0c02a' }).vars['--accent-text'], '#1d2420') // 노랑 위엔 어두운 글자
  assert.equal(styleVars({ accent: '#abc' }).vars['--accent'], '#aabbcc') // 3자리도 됨
  assert.ok(vars['--me'] !== vars['--accent'] && /^#[0-9a-f]{6}$/.test(vars['--me']))
  assert.equal(vars['--bg'], undefined) // 바탕은 안 건드림
})

test('styleVars: background sets theme by brightness and derives text/border colors', () => {
  const navy = styleVars({ theme: 'light', background: '#1d2540' })
  assert.equal(navy.theme, 'dark')
  assert.equal(navy.vars['--bg'], '#1d2540')
  assert.equal(navy.vars['--text'], '#eef0f4')
  for (const k of ['--muted', '--border', '--soft', '--bubble', '--input-bg', '--input-border', '--row-hover', '--me', '--me-line']) {
    assert.match(navy.vars[k], /^#[0-9a-f]{6}$/, k)
  }
  const cream = styleVars({ theme: 'dark', background: '#fbf6e9' })
  assert.equal(cream.theme, 'light')
  assert.equal(cream.vars['--text'], '#243044')
})

test('bad colors are rejected with a friendly message', () => {
  assert.throws(() => styleVars({ accent: 'purple' }), /accent: '#2a9d8f' 같은 색 코드/)
  assert.throws(() => setStyle({ background: '#12345' }), /background/)
  setStyle() // 되돌리기
})
