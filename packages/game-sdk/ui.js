// PlayHub UI SDK. 포털이 /sdk/v1/ui.js 로 내려주고, 게임은 실행할 때 받아 쓴다.
// 두 층으로 나눈다.
//  - 골조(headless) createChat: 화면 없이 상태와 동작만. 직접 그리고 싶은 게임이 쓴다.
//  - 완성품 mountChat: 골조 위에 PlayHub 디자인을 입힌 채팅 칸. 기본은 이걸 쓴다.
// 완성품은 Shadow DOM 안에 그려서 게임 CSS가 섞이지 않는다 → 어느 게임에서나 같은 모양.
// 받은 글은 다른 사람이 쓴 것이라 항상 textContent로만 넣는다(innerHTML 금지).

/** 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 (포털 채팅과 같은 규칙) */
export function niceName(name) {
  const text = typeof name === 'string' ? name.trim() : ''
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(text)?.[1]
  return guest ? `게스트 ${guest.toLowerCase()}` : text || '친구'
}

// ── 색 맞추기 ─────────────────────────────────────────
// 게임은 색 두 개(accent: 강조색, background: 칸 바탕)만 넘긴다. 나머지(버튼 글자, 내 줄 바탕,
// 글자·테두리 색)는 여기서 계산해 칸의 CSS 변수로 넣는다. 칸 4개가 같은 규칙을 쓴다.

const THEME_BG = { light: '#ffffff', dark: '#1b241d' }
const DEFAULT_ACCENT = '#6b923d' // 테마 기본 '내 줄' 색의 바탕이 되는 PlayHub 연두
const STYLE_VARS = ['--accent', '--accent-text', '--mine', '--mine-text', '--button', '--live', '--me', '--me-line',
  '--bg', '--text', '--muted', '--border', '--soft', '--bubble', '--input-bg', '--input-border', '--row-hover']

function parseHex(value, who) {
  const m = typeof value === 'string' ? /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim()) : null
  if (!m) throw new TypeError(`${who}: '#2a9d8f' 같은 색 코드가 필요해요.`)
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]
  const n = Number.parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const isLight = rgb => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 170
/** a를 pct% 섞은 b */
const mix = (a, pct, b) => toHex(a.map((v, i) => v * pct / 100 + b[i] * (100 - pct) / 100))

/**
 * 색 옵션을 칸의 CSS 변수로 바꾼다 (화면 없음). 넘긴 색에 맞는 변수만 돌려준다.
 * @param {{ theme?: 'light'|'dark', accent?: string, background?: string }} [style]
 * @returns {{ theme: 'light'|'dark', vars: Record<string, string> }}
 */
export function styleVars(style = {}) {
  const vars = {}
  const bg = style.background ? parseHex(style.background, 'background') : null
  const accent = style.accent ? parseHex(style.accent, 'accent') : null
  // 바탕을 정하면 바탕 밝기로 테마를 고른다 (밝은 바탕에 어두운 테마 글자가 나오지 않게)
  const theme = bg ? (isLight(bg) ? 'light' : 'dark') : style.theme === 'dark' ? 'dark' : 'light'
  const dark = theme === 'dark'
  const base = bg ?? parseHex(THEME_BG[theme], 'theme')
  if (bg) {
    const text = parseHex(dark ? '#eef0f4' : '#243044', 'text')
    Object.assign(vars, {
      '--bg': toHex(bg), '--text': toHex(text), '--muted': mix(text, 60, bg), '--border': mix(text, 16, bg),
      '--soft': mix(text, 9, bg), '--bubble': mix(text, 9, bg), '--input-bg': mix(text, 4, bg),
      '--input-border': mix(text, 20, bg), '--row-hover': mix(text, 6, bg),
    })
  }
  if (accent) {
    const on = isLight(accent) ? '#1d2420' : '#ffffff'
    Object.assign(vars, { '--accent': toHex(accent), '--accent-text': on, '--mine': toHex(accent), '--mine-text': on, '--button': toHex(accent), '--live': toHex(accent) })
  }
  if (accent || bg) {
    const tint = accent ?? parseHex(DEFAULT_ACCENT, 'accent')
    Object.assign(vars, { '--me': mix(tint, dark ? 22 : 12, base), '--me-line': mix(tint, dark ? 55 : 40, base) })
  }
  return { theme, vars }
}

let pageStyle = {}
const styled = new Map() // 지금 붙어 있는 칸 → 그 칸만의 색 옵션

const pick = o => Object.fromEntries(['theme', 'accent', 'background'].filter(k => o?.[k] != null && o[k] !== '').map(k => [k, o[k]]))

function paintStyle(container) {
  const { theme, vars } = styleVars({ ...pageStyle, ...styled.get(container) })
  container.dataset.theme = theme
  for (const k of STYLE_VARS) container.style.removeProperty(k)
  for (const [k, v] of Object.entries(vars)) container.style.setProperty(k, v)
}

/** mount…가 부른다: 칸을 등록하고 색을 입힌다. 잘못된 색이면 바로 알려 준다. */
function trackStyle(container, options) {
  const own = pick(options)
  styleVars({ ...pageStyle, ...own }) // 검사만
  styled.set(container, own)
  paintStyle(container)
  return () => styled.delete(container)
}

/**
 * 게임 전체 칸의 색을 한 번에 정한다. 이미 붙은 칸도 바로 다시 칠한다.
 * 칸마다 mount 옵션으로 넘긴 값이 이것보다 우선한다. 인자 없이 부르면 PlayHub 기본으로.
 * @param {{ theme?: 'light'|'dark', accent?: string, background?: string }} [style]
 */
export function setStyle(style = {}) {
  const next = pick(style)
  styleVars(next) // 잘못된 색이면 여기서 TypeError
  pageStyle = next
  for (const c of styled.keys()) paintStyle(c)
}

const needSdk = (sdk, who) => {
  if (!sdk || typeof sdk.joinChat !== 'function' || !sdk.user) throw new TypeError(`${who}: connectPlayHub()로 받은 sdk가 필요해요.`)
}

// ── 골조 ─────────────────────────────────────────────

/**
 * 방 채팅의 상태와 동작. 화면은 그리지 않는다.
 * @param {import('./index.js').PlayHub} sdk
 * @param {{ keep?: number }} [options]
 */
export function createChat(sdk, options = {}) {
  needSdk(sdk, 'createChat')
  const keep = Math.max(10, Math.min(200, Number(options.keep) || 60))
  const listeners = new Set()
  let state = Object.freeze({ key: '', status: 'closed', messages: [], notice: null, sending: false })
  let chat = null
  let joining = '' // 지금 열려 있거나 여는 중인 키
  let ticket = 0
  let destroyed = false

  const set = patch => {
    state = Object.freeze({ ...state, ...patch })
    for (const fn of listeners) {
      try { fn(state) } catch (e) { console.error(e) }
    }
  }
  const toMessage = m => {
    const mine = m.from.userId === sdk.user.userId
    return Object.freeze({ id: m.id, text: m.text, at: m.at, mine, from: Object.freeze({ userId: m.from.userId, displayName: m.from.displayName, name: niceName(m.from.displayName) }) })
  }

  async function open(key) {
    if (destroyed) return
    if (typeof key !== 'string' || !key) throw new TypeError('open: 채팅 키(보통 방 코드)가 필요해요.')
    if (key === joining) return // 같은 방이면 그대로 둔다 (대기실 ↔ 대전 ↔ 다시 하기)
    close()
    const my = ++ticket
    joining = key
    set({ key, status: 'connecting', messages: [], notice: null })
    try {
      const c = await sdk.joinChat(key)
      if (my !== ticket) return void c.leave().catch(() => {})
      chat = c
      set({ status: 'open', messages: c.history.map(toMessage).slice(-keep) })
      c.onMessage(m => {
        if (chat === c) set({ messages: [...state.messages, toMessage(m)].slice(-keep) })
      })
      c.onClose(() => {
        if (chat !== c) return
        chat = null
        joining = '' // 방에 다시 연결되면 open()이 채팅도 다시 연다
        set({ status: 'disconnected', sending: false })
      })
    } catch {
      if (my !== ticket) return
      joining = ''
      set({ status: 'failed' })
    }
  }

  function close() {
    ticket++
    joining = ''
    const c = chat
    chat = null
    void c?.leave().catch(() => {})
    if (state.status !== 'closed') set({ key: '', status: 'closed', messages: [], notice: null, sending: false })
  }

  /** @returns {Promise<'sent'|'empty'|'closed'|'busy'|'rate_limited'|'send_failed'>} */
  async function send(text) {
    const body = typeof text === 'string' ? text.trim() : ''
    if (!body) return 'empty'
    if (!chat) return 'closed'
    if (state.sending) return 'busy'
    const c = chat
    set({ sending: true })
    try {
      await c.send(body)
      if (chat === c) set({ notice: null })
      return 'sent'
    } catch (e) {
      const notice = e?.code === 'RATE_LIMITED' ? 'rate_limited' : 'send_failed'
      if (chat === c) set({ notice })
      return notice
    } finally {
      if (state.sending) set({ sending: false })
    }
  }

  return {
    open,
    close,
    send,
    get state() { return state },
    /** 상태가 바뀔 때마다 불린다. 등록하자마자 지금 상태로 한 번 불린다. 해제 함수를 돌려준다. */
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('subscribe: 함수가 필요해요.')
      listeners.add(fn)
      fn(state)
      return () => listeners.delete(fn)
    },
    destroy() {
      if (destroyed) return
      close()
      destroyed = true
      listeners.clear()
    },
  }
}

// ── 완성품: PlayHub 디자인 ─────────────────────────────

/** 포털 오른쪽 1:1 채팅과 같은 디자인. 게임 CSS는 Shadow DOM 밖이라 닿지 않는다. */
const CSS = `
:host{all:initial;display:block;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --bg:#fff;--border:#e2e8d8;--text:#243729;--muted:#7b876f;--bubble:#f0f3eb;--mine:#294630;--mine-text:#fff;
  --input-bg:#fafbf7;--input-border:#dbe3d0;--button:#294630;--live:#6b923d;--idle:#a0aa95}
:host([hidden]){display:none}
:host([data-theme=dark]){--bg:#1b241d;--border:#304033;--text:#e8eee0;--muted:#9aa88c;--bubble:#2a372c;--mine:#6b923d;
  --input-bg:#141b15;--input-border:#3a4a3d;--button:#6b923d;--idle:#5f6b58}
*{box-sizing:border-box}
.box{background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:12px 12px 10px;color:var(--text);font-size:12px;line-height:1.5;-webkit-font-smoothing:antialiased}
header{display:flex;align-items:center;gap:7px;margin:0 2px 6px}
header strong{font-size:12px;font-weight:700;letter-spacing:-.2px}
header small{margin-left:auto;font-size:10px;color:var(--muted)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--idle);flex-shrink:0}
.dot.live{background:var(--live)}
.log{list-style:none;margin:0;padding:4px 2px;height:var(--ph-chat-height,140px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.msg{display:flex;flex-direction:column;align-items:flex-start;margin:0 0 8px}
.msg.mine{align-items:flex-end}
.sender{font-size:10px;color:var(--muted);margin:0 2px 3px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bubble{margin:0;padding:7px 11px;max-width:85%;border-radius:3px 13px 13px;background:var(--bubble);overflow-wrap:anywhere;white-space:pre-wrap;-webkit-user-select:text;user-select:text}
.mine .bubble{background:var(--mine);color:var(--mine-text);border-radius:13px 3px 13px 13px}
time{font-size:9px;color:var(--muted);margin:2px 3px 0}
.note{text-align:center;color:var(--muted);font-size:11px;padding:6px 0}
.composer{display:flex;gap:6px;border-top:1px solid var(--border);padding-top:10px;margin-top:4px}
input{flex:1;min-width:0;padding:9px 10px;border:1px solid var(--input-border);border-radius:10px;background:var(--input-bg);color:var(--text);font:inherit;font-size:12px;outline:none;-webkit-user-select:text;user-select:text}
input::placeholder{color:var(--muted)}
input:focus-visible{border-color:var(--live);box-shadow:0 0 0 3px rgba(107,146,61,.22)}
button{flex:0 0 auto;border:0;border-radius:8px;padding:9px 14px;background:var(--button);color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
button:disabled{opacity:.45;cursor:default}
button:focus-visible{outline:3px solid rgba(107,146,61,.45);outline-offset:2px}
`

const TEMPLATE = `<style>${CSS}</style><section class="box"><header><span class="dot"></span><strong>방 채팅</strong><small></small></header><ol class="log" role="log" aria-live="polite" aria-label="방 채팅 메시지"></ol><div class="composer"><input maxlength="200" autocomplete="off" placeholder="방 친구에게 한마디 (Enter)" aria-label="채팅 입력"><button type="button">보내기</button></div></section>`

const NOTE = {
  connecting: '채팅에 연결하는 중…',
  failed: '채팅에 연결하지 못했어요. 게임은 계속할 수 있어요.',
  disconnected: '채팅 연결이 끊겼어요.',
  empty: '방 친구들과 이야기해 보세요.',
  rate_limited: '너무 빨리 보내고 있어요. 잠깐 쉬었다 보내 주세요.',
  send_failed: '보내지 못했어요. 다시 시도해 주세요.',
}

const clock = at => {
  const d = new Date(at)
  return Number.isFinite(d.getTime()) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''
}

/**
 * PlayHub 디자인의 방 채팅 칸을 container에 그린다. 처음엔 숨겨져 있고 open(코드)를 부르면 보인다.
 * @param {HTMLElement} container 채팅 칸이 들어갈 빈 자리 (안은 Shadow DOM으로 채워진다)
 * @param {import('./index.js').PlayHub} sdk
 * @param {import('./ui.js').MountChatOptions} [options]
 */
export function mountChat(container, sdk, options = {}) {
  if (!container || typeof container.attachShadow !== 'function') throw new TypeError('mountChat: container(HTML 요소)가 필요해요.')
  needSdk(sdk, 'mountChat')
  const doc = container.ownerDocument
  const chat = createChat(sdk, options)
  const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' })
  root.innerHTML = TEMPLATE // 고정 템플릿뿐. 사용자 글은 아래에서 textContent로만 넣는다.
  const $ = sel => root.querySelector(sel)
  const dot = $('.dot')
  const status = $('header small')
  const log = $('.log')
  const input = $('input')
  const button = $('button')

  const untrackStyle = trackStyle(container, options)
  if (options.height) container.style.setProperty('--ph-chat-height', typeof options.height === 'number' ? `${options.height}px` : String(options.height))
  container.hidden = true

  const el = (tag, cls, text) => {
    const node = doc.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }

  function render(s) {
    container.hidden = s.status === 'closed'
    dot.classList.toggle('live', s.status === 'open')
    status.textContent = s.status === 'open' ? '' : s.status === 'connecting' ? '연결 중' : s.status === 'closed' ? '' : '연결 끊김'
    input.disabled = s.status !== 'open'
    button.disabled = s.status !== 'open' || s.sending
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 24
    const items = s.messages.map(m => {
      const li = el('li', m.mine ? 'msg mine' : 'msg')
      if (!m.mine) li.append(el('span', 'sender', m.from.name))
      li.append(el('p', 'bubble', m.text))
      const t = clock(m.at)
      if (t) li.append(el('time', '', t))
      return li
    })
    const note = s.status === 'open' ? (s.notice ? NOTE[s.notice] : s.messages.length ? '' : NOTE.empty) : NOTE[s.status] ?? ''
    if (note) items.push(el('li', 'note', note))
    log.replaceChildren(...items)
    if (atBottom || s.messages.at(-1)?.mine || s.notice) log.scrollTop = log.scrollHeight
  }
  const unsubscribe = chat.subscribe(render)

  async function submit() {
    if ((await chat.send(input.value)) === 'sent') input.value = ''
  }
  const onClick = () => void submit()
  const onKey = e => {
    e.stopPropagation() // 글자 입력이 게임 조작(방향키·스페이스)으로 가지 않게
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      void submit()
    } else if (e.key === 'Escape') {
      input.blur()
      options.onEscape?.()
    }
  }
  const stop = e => e.stopPropagation()
  button.addEventListener('click', onClick)
  input.addEventListener('keydown', onKey)
  input.addEventListener('keyup', stop)
  input.addEventListener('keypress', stop)

  return {
    open: key => chat.open(key),
    close: () => {
      chat.close()
      input.value = ''
    },
    get key() { return chat.state.key },
    get state() { return chat.state },
    destroy() {
      unsubscribe()
      chat.destroy()
      button.removeEventListener('click', onClick)
      input.removeEventListener('keydown', onKey)
      input.removeEventListener('keyup', stop)
      input.removeEventListener('keypress', stop)
      root.replaceChildren()
      untrackStyle()
      container.hidden = true
    },
  }
}

// ── 방 목록·방 만들기 ─────────────────────────────────
// 방 만들기·들어가기의 "실제 동작"은 게임마다 달라서(로비 방 / 야추 서버 방) 게임이 onCreate·onJoin으로 넘긴다.
// UI SDK는 목록 새로고침, 방 이름 기본값, 코드 정리, 버튼 잠금, 오류 문구, 화면을 맡는다.

export const CODE_LENGTH = 6

/** 입력한 초대코드를 대문자·숫자 6자리로 정리 */
export function normalizeCode(raw) {
  return (typeof raw === 'string' ? raw : '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
}

/** 방 이름: 적은 이름(공백 정리, 20자까지). 비우면 "내 이름의 방" */
export function roomTitle(typed, myName) {
  // 글자 단위로 자른다 (이모지가 반으로 잘리지 않게)
  const t = Array.from((typeof typed === 'string' ? typed : '').replace(/\s+/g, ' ').trim()).slice(0, 20).join('')
  return t || Array.from(`${niceName(myName)}의 방`).slice(0, 40).join('')
}

/** 목록에 보일 게임 타입: 2팀이면 "2:2"처럼, 아니면 "4명" */
export function roomType(room) {
  const max = Number(room?.max) || 0
  const teams = Number(room?.teams) || 0
  if (teams >= 2 && max % teams === 0) return Array(teams).fill(max / teams).join(':')
  return `${max}명`
}

const ROOM_ERRORS = {
  NO_ROOM: '그 코드의 방을 찾지 못했어요.',
  ROOM_FULL: '방이 꽉 찼어요.',
  ROOM_STARTED: '이미 시작한 방이에요.',
  NOT_HOST: '방장만 할 수 있어요.',
  NOT_READY: '아직 시작할 수 없어요.',
  RATE_LIMITED: '조금 뒤에 다시 해 주세요.',
  BUSY: '이미 다른 방에 들어가 있어요.',
  TIMEOUT: '응답이 늦어요. 연결을 확인해 주세요.',
  BAD_CODE: `초대코드 ${CODE_LENGTH}자리를 입력해 주세요.`,
}
/** SDK 오류(code)를 화면 문구로 */
export function roomErrorText(e) {
  const code = e?.code
  return (code && ROOM_ERRORS[code]) || '연결을 확인해 주세요.'
}

const needRoomSdk = (sdk, who) => {
  if (!sdk || typeof sdk.listRooms !== 'function' || !sdk.user) throw new TypeError(`${who}: connectPlayHub()로 받은 sdk가 필요해요.`)
}

/**
 * 열린 방 목록과 방 만들기·들어가기 상태. 화면은 그리지 않는다.
 * @param {import('./index.js').PlayHub} sdk
 * @param {import('./ui.js').RoomsOptions} options
 */
export function createRooms(sdk, options = {}) {
  needRoomSdk(sdk, 'createRooms')
  const { onCreate, onJoin } = options
  if (typeof onCreate !== 'function' || typeof onJoin !== 'function') throw new TypeError('createRooms: onCreate와 onJoin 함수가 필요해요.')
  const interval = Math.max(1000, Number(options.interval) || 3000)
  const listeners = new Set()
  let state = Object.freeze({ running: false, status: 'idle', rooms: [], busy: null, error: null })
  let timer = 0
  let loading = false
  let ticket = 0
  let destroyed = false

  const set = patch => {
    state = Object.freeze({ ...state, ...patch })
    for (const fn of listeners) {
      try { fn(state) } catch (e) { console.error(e) }
    }
  }
  const toRoom = r => Object.freeze({
    id: String(r.id), code: String(r.code), title: String(r.title ?? ''), host: String(r.host ?? ''), hostName: niceName(r.host),
    players: Number(r.players) || 0, max: Number(r.max) || 0, teams: Number(r.teams) || 0, type: roomType(r),
    full: (Number(r.players) || 0) >= (Number(r.max) || 0), open: r.open !== false,
  })

  async function refresh() {
    clearTimeout(timer)
    timer = 0
    if (destroyed || !state.running || loading) return
    loading = true
    const my = ticket
    if (state.status === 'idle') set({ status: 'loading' })
    try {
      const rooms = await sdk.listRooms()
      if (my === ticket && state.running) set({ status: 'ready', rooms: Object.freeze(rooms.filter(r => r && r.open !== false).map(toRoom)) })
    } catch {
      if (my === ticket && state.running && state.status !== 'ready') set({ status: 'failed' }) // 한 번 받은 목록은 그대로 두고 다음에 다시
    } finally {
      loading = false
    }
    if (my === ticket && state.running) timer = setTimeout(() => void refresh(), interval)
  }

  function start() {
    if (destroyed || state.running) return
    set({ running: true, error: null })
    void refresh()
  }
  function stop() {
    ticket++
    clearTimeout(timer)
    timer = 0
    loading = false
    if (state.running) set({ running: false })
  }

  async function run(kind, action) {
    if (destroyed || state.busy) return false
    set({ busy: kind, error: null })
    try {
      await action()
      if (!destroyed) set({ busy: null })
      return true
    } catch (e) {
      if (!destroyed) set({ busy: null, error: typeof e === 'string' ? e : roomErrorText(e) })
      return false
    }
  }

  return {
    start,
    stop,
    refresh: () => { if (state.running) { ticket++; loading = false; void refresh() } },
    /** 방 만들기. 이름을 비우면 "내 이름의 방" */
    create: (title, choice) => run('create', () => onCreate({ title: roomTitle(title, sdk.user.displayName), choice })),
    /** 목록의 방으로 들어가기 */
    join: room => run('join', () => {
      if (room?.full) throw { code: 'ROOM_FULL' }
      return onJoin({ id: room?.id ?? null, code: room?.code ?? '' })
    }),
    /** 초대코드로 들어가기 */
    joinCode: raw => run('join', () => {
      const code = normalizeCode(raw)
      if (code.length !== CODE_LENGTH) throw { code: 'BAD_CODE' }
      return onJoin({ id: null, code })
    }),
    /** 게임이 직접 알려 줄 문구 (null이면 지움) */
    setError: text => set({ error: text ? String(text) : null }),
    get state() { return state },
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('subscribe: 함수가 필요해요.')
      listeners.add(fn)
      fn(state)
      return () => listeners.delete(fn)
    },
    destroy() {
      if (destroyed) return
      stop()
      destroyed = true
      listeners.clear()
    },
  }
}

const ROOMS_CSS = `
:host{all:initial;display:block;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --bg:#fff;--border:#e2e8d8;--text:#243729;--muted:#7b876f;--soft:#f0f3eb;--accent:#294630;--accent-text:#fff;
  --input-bg:#fafbf7;--input-border:#dbe3d0;--live:#6b923d;--error:#b4472f;--row-hover:#f6f8f1}
:host([hidden]){display:none}
:host([data-theme=dark]){--bg:#1b241d;--border:#304033;--text:#e8eee0;--muted:#9aa88c;--soft:#2a372c;--accent:#6b923d;
  --input-bg:#141b15;--input-border:#3a4a3d;--error:#f08a6c;--row-hover:#223024}
*{box-sizing:border-box}
.box{background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:12px;color:var(--text);font-size:12px;line-height:1.45;-webkit-font-smoothing:antialiased;text-align:left}
h3[hidden]{display:none}
h3{margin:0 2px 8px;font-size:12px;font-weight:700;letter-spacing:-.2px;display:flex;align-items:center;gap:6px}
h3 small{font-weight:400;color:var(--muted);font-size:10px}
.row{display:flex;gap:6px;margin-bottom:6px}
input{flex:1;min-width:0;padding:8px 10px;border:1px solid var(--input-border);border-radius:10px;background:var(--input-bg);color:var(--text);font:inherit;font-size:12px;outline:none;-webkit-user-select:text;user-select:text}
input::placeholder{color:var(--muted)}
input:focus-visible{border-color:var(--live);box-shadow:0 0 0 3px rgba(107,146,61,.22)}
input.code{letter-spacing:2px;text-transform:uppercase}
input.code::placeholder{letter-spacing:0}
button{flex:0 0 auto;border:0;border-radius:8px;padding:8px 12px;background:var(--accent);color:var(--accent-text);font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
button.ghost{background:var(--soft);color:var(--text);font-weight:600}
button:disabled{opacity:.45;cursor:default}
button:focus-visible{outline:3px solid rgba(107,146,61,.45);outline-offset:2px}
.choices{display:flex;gap:4px;flex:1;min-width:0}
.choices[hidden]{display:none}
.choices button{flex:1;background:var(--soft);color:var(--text);font-weight:600;padding:8px 6px}
.choices button[aria-pressed=true]{background:var(--text);color:var(--bg)}
.note{min-height:16px;margin:2px 2px 4px;font-size:11px;color:var(--muted)}
.note.error{color:var(--error)}
.list-head{display:flex;align-items:center;gap:6px;border-top:1px solid var(--border);padding-top:9px;margin:4px 2px 6px}
.list-head strong{font-size:12px}
.list-head small{color:var(--muted);font-size:10px}
.list-head button{margin-left:auto;padding:4px 9px;font-size:11px}
ul{list-style:none;margin:0;padding:0;max-height:var(--ph-rooms-height,168px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
li.room{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px}
li.room:hover{background:var(--row-hover)}
.info{flex:1;min-width:0;display:flex;flex-direction:column}
.title{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meta{font-size:10px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tag{flex:0 0 auto;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:var(--soft)}
.count{flex:0 0 auto;font-size:11px;color:var(--muted);min-width:30px;text-align:right}
li.room button{padding:6px 11px}
li.empty{color:var(--muted);text-align:center;padding:14px 4px;font-size:11px}
`

const ROOMS_TEMPLATE = `<style>${ROOMS_CSS}</style><section class="box"><h3><span class="heading"></span><small class="hint"></small></h3><div class="row"><input class="title-input" maxlength="20" autocomplete="off" spellcheck="false" placeholder="방 이름 (비우면 '내 이름의 방')" aria-label="방 이름"></div><div class="row"><div class="choices" role="group" aria-label="게임 타입"></div><button type="button" class="create">방 만들기</button></div><div class="row"><input class="code" maxlength="6" autocomplete="off" spellcheck="false" placeholder="초대코드 6자리" aria-label="초대코드 6자리"><button type="button" class="ghost join-code">들어가기</button></div><p class="note" role="status"></p><div class="list-head"><strong>열린 방</strong><small></small><button type="button" class="ghost refresh">새로고침</button></div><ul aria-label="열린 방 목록"></ul></section>`

/**
 * PlayHub 디자인의 방 목록·방 만들기 칸을 container에 그린다. 처음엔 숨겨져 있고 show()로 보이며 목록을 새로 받기 시작한다.
 * @param {HTMLElement} container
 * @param {import('./index.js').PlayHub} sdk
 * @param {import('./ui.js').MountRoomsOptions} options
 */
export function mountRooms(container, sdk, options = {}) {
  if (!container || typeof container.attachShadow !== 'function') throw new TypeError('mountRooms: container(HTML 요소)가 필요해요.')
  needRoomSdk(sdk, 'mountRooms')
  const doc = container.ownerDocument
  const rooms = createRooms(sdk, options)
  const choices = Array.isArray(options.choices) ? options.choices.filter(c => c && typeof c.label === 'string') : []
  let choice = choices.length ? (choices.find(c => c.value === options.choice) ?? choices[0]).value : undefined
  const typeOf = typeof options.roomType === 'function' ? options.roomType : r => r.type
  const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' })
  root.innerHTML = ROOMS_TEMPLATE // 고정 템플릿뿐. 방 이름 등은 아래에서 textContent로만 넣는다.
  const $ = sel => root.querySelector(sel)
  const titleInput = $('.title-input')
  const codeInput = $('.code')
  const createBtn = $('.create')
  const joinBtn = $('.join-code')
  const refreshBtn = $('.refresh')
  const choiceBox = $('.choices')
  const note = $('.note')
  const count = $('.list-head small')
  const list = $('ul')
  $('.heading').textContent = typeof options.title === 'string' ? options.title : '친구와 하기'
  $('.hint').textContent = typeof options.hint === 'string' ? options.hint : ''
  $('h3').hidden = !$('.heading').textContent

  const untrackStyle = trackStyle(container, options)
  if (options.height) container.style.setProperty('--ph-rooms-height', typeof options.height === 'number' ? `${options.height}px` : String(options.height))
  container.hidden = true

  const el = (tag, cls, text) => {
    const node = doc.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const choiceButtons = choices.map(c => {
    const b = el('button', '', c.label)
    b.type = 'button'
    b.addEventListener('click', () => {
      choice = c.value
      for (const [i, other] of choiceButtons.entries()) other.setAttribute('aria-pressed', String(choices[i].value === choice))
    })
    b.setAttribute('aria-pressed', String(c.value === choice))
    return b
  })
  choiceBox.append(...choiceButtons)
  choiceBox.hidden = choices.length < 2
  if (choices.length < 2) createBtn.style.flex = '1'

  function render(s) {
    const busy = !!s.busy
    for (const b of [createBtn, joinBtn, ...choiceButtons]) b.disabled = busy
    createBtn.textContent = s.busy === 'create' ? '만드는 중…' : '방 만들기'
    joinBtn.textContent = s.busy === 'join' ? '들어가는 중…' : '들어가기'
    note.textContent = s.error ?? (s.busy === 'create' ? '방을 만드는 중…' : s.busy === 'join' ? '방에 들어가는 중…' : '')
    note.classList.toggle('error', !!s.error)
    count.textContent = s.status === 'ready' ? `${s.rooms.length}개` : ''
    const items = s.rooms.map(r => {
      const li = el('li', 'room')
      const info = el('div', 'info')
      info.append(el('span', 'title', r.title), el('span', 'meta', `👑 ${r.hostName}`))
      const join = el('button', '', r.full ? '꽉 참' : '입장')
      join.type = 'button'
      join.disabled = busy || r.full
      join.title = `${r.title} — ${typeOf(r)}, ${r.players}/${r.max}명`
      join.addEventListener('click', () => void rooms.join(r))
      li.append(info, el('span', 'tag', typeOf(r)), el('span', 'count', `${r.players}/${r.max}`), join)
      return li
    })
    if (!items.length) {
      const text = s.status === 'failed' ? '목록을 불러오지 못했어요. 잠시 뒤 다시 시도해요.' : s.status === 'ready' ? '열린 방이 없어요. 방을 만들어 친구를 불러 보세요!' : '불러오는 중…'
      items.push(el('li', 'empty', text))
    }
    list.replaceChildren(...items)
  }
  const unsubscribe = rooms.subscribe(render)

  const create = () => void rooms.create(titleInput.value, choice)
  const joinCode = () => void rooms.joinCode(codeInput.value)
  const onCodeInput = () => { codeInput.value = normalizeCode(codeInput.value) }
  // 글자 입력이 게임 조작으로 가지 않게 막고, Enter는 버튼처럼 (포털 iframe은 form 제출이 막혀 있다)
  const keyFor = action => e => {
    e.stopPropagation()
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      action()
    } else if (e.key === 'Escape') {
      e.target.blur()
      options.onEscape?.()
    }
  }
  const onTitleKey = keyFor(create)
  const onCodeKey = keyFor(joinCode)
  const stop = e => e.stopPropagation()
  const onRefresh = () => rooms.refresh()
  createBtn.addEventListener('click', create)
  joinBtn.addEventListener('click', joinCode)
  refreshBtn.addEventListener('click', onRefresh)
  codeInput.addEventListener('input', onCodeInput)
  titleInput.addEventListener('keydown', onTitleKey)
  codeInput.addEventListener('keydown', onCodeKey)
  for (const input of [titleInput, codeInput]) {
    input.addEventListener('keyup', stop)
    input.addEventListener('keypress', stop)
  }

  return {
    /** 보이고 목록을 새로 받기 시작 (3초마다) */
    show() {
      container.hidden = false
      rooms.start()
    },
    /** 숨기고 새로고침을 멈춤 (방에 들어갔을 때) */
    hide() {
      container.hidden = true
      rooms.stop()
    },
    refresh: () => rooms.refresh(),
    setError: text => rooms.setError(text),
    get state() { return rooms.state },
    destroy() {
      unsubscribe()
      rooms.destroy()
      createBtn.removeEventListener('click', create)
      joinBtn.removeEventListener('click', joinCode)
      refreshBtn.removeEventListener('click', onRefresh)
      codeInput.removeEventListener('input', onCodeInput)
      titleInput.removeEventListener('keydown', onTitleKey)
      codeInput.removeEventListener('keydown', onCodeKey)
      root.replaceChildren()
      untrackStyle()
      container.hidden = true
    },
  }
}

// ── 대기실 ───────────────────────────────────────────
// 공통: 방 이름, 초대코드(링크·코드 복사), 사람 목록(팀별·빈자리), 안내 문구, 준비·시작·팀 바꾸기·나가기.
// 게임마다 다른 것(멍타리 강아지 고르기 등)은 container 안에 자식으로 넣으면 대기실 칸 가운데(<slot>)에 보인다.

/**
 * 로비 상태를 화면용 모델로 바꾼다 (화면 없음). 서버와 같은 시작 조건으로 미리 버튼을 끄고 이유를 보여 준다.
 * @param {import('./index.js').LobbyState} state
 * @param {string} me 내 userId
 */
export function lobbyModel(state, me) {
  const players = (state?.players ?? []).map(p => Object.freeze({
    userId: p.userId, name: niceName(p.displayName), host: p.userId === state.host, me: p.userId === me, ready: !!p.ready,
    team: typeof p.team === 'number' ? p.team : null,
  }))
  const teams = Number(state?.teams) || 0
  const max = Number(state?.max) || players.length
  const size = teams >= 2 ? Math.floor(max / teams) : max
  const groups = teams >= 2
    ? Array.from({ length: teams }, (_, t) => {
      const members = players.filter(p => p.team === t)
      return Object.freeze({ team: t, players: Object.freeze(members), open: Math.max(0, size - members.length) })
    })
    : [Object.freeze({ team: null, players: Object.freeze(players), open: Math.max(0, max - players.length) })]
  const mine = players.find(p => p.me) ?? null
  let problem = null
  if (players.length < 2) problem = '친구가 1명 이상 들어와야 시작할 수 있어요.'
  else if (teams >= 2 && groups.some(g => g.players.length > size)) problem = '한 팀에 자리가 모자라요. 팀을 바꿔 주세요.'
  else if (players.some(p => !p.ready)) problem = '모두 준비해야 시작할 수 있어요.'
  else if (state.teamsMustBeFilled && teams >= 2 && groups.some(g => !g.players.length)) problem = '팀마다 1명 이상 있어야 해요.'
  // 팀 바꾸기: 다음 팀 중 자리가 남은 곳 (2팀이면 상대 팀)
  let nextTeam = null
  if (teams >= 2 && mine && mine.team !== null) {
    for (let i = 1; i < teams; i++) {
      const t = (mine.team + i) % teams
      if (groups[t].players.length < size) { nextTeam = t; break }
    }
  }
  return Object.freeze({
    title: String(state?.title ?? ''), code: String(state?.code ?? ''), max, teams, size,
    players: Object.freeze(players), groups: Object.freeze(groups), mine, isHost: !!mine?.host, ready: !!mine?.ready, problem, nextTeam,
  })
}

const WAIT_CSS = `
:host{all:initial;display:block;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --bg:#fff;--border:#e2e8d8;--text:#243729;--muted:#7b876f;--soft:#f0f3eb;--accent:#294630;--accent-text:#fff;--live:#6b923d;--error:#b4472f;--me:#f6f8f1}
:host([hidden]){display:none}
:host([data-theme=dark]){--bg:#1b241d;--border:#304033;--text:#e8eee0;--muted:#9aa88c;--soft:#2a372c;--accent:#6b923d;--error:#f08a6c;--me:#223024}
*{box-sizing:border-box}
.box{background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:14px;color:var(--text);font-size:12px;line-height:1.45;-webkit-font-smoothing:antialiased;text-align:left}
.head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.head .titles{flex:1;min-width:140px}
.eyebrow{display:block;font-size:10px;font-weight:700;letter-spacing:.6px;color:var(--muted)}
h3{margin:2px 0 0;font-size:16px;font-weight:800;letter-spacing:-.3px;overflow-wrap:anywhere}
.invite{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.code{font:800 14px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:3px;padding:5px 9px;border-radius:8px;background:var(--soft)}
button{border:0;border-radius:8px;padding:8px 12px;background:var(--accent);color:var(--accent-text);font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
button.ghost{background:var(--soft);color:var(--text);font-weight:600}
button.small{padding:5px 9px;font-size:11px}
button:disabled{opacity:.45;cursor:default}
button:focus-visible{outline:3px solid rgba(107,146,61,.45);outline-offset:2px}
.extra{display:block}
.groups{display:grid;gap:8px;margin:10px 0 8px}
.groups.cols{grid-template-columns:repeat(var(--cols,2),minmax(0,1fr))}
.group{border:1px solid var(--border);border-radius:12px;padding:8px}
.group h4{display:flex;align-items:center;gap:6px;margin:0 2px 6px;font-size:11px;font-weight:700}
.group h4 i{width:8px;height:8px;border-radius:50%;background:var(--team,var(--live))}
.group h4 small{margin-left:auto;font-weight:400;color:var(--muted)}
ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
li{display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;min-height:30px}
li.me{background:var(--me);box-shadow:inset 0 0 0 1px var(--border)}
li .name{flex:1;min-width:0;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
li.open .name{font-weight:400;color:var(--muted)}
.state{flex:0 0 auto;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:var(--soft);color:var(--muted)}
.state.ready{background:var(--live);color:#fff}
.note{margin:2px 2px 10px;min-height:16px;font-size:11px;color:var(--muted)}
.note.error{color:var(--error)}
.actions{display:flex;gap:6px;flex-wrap:wrap}
.actions .grow{flex:1}
@media (max-width:420px){.groups.cols{grid-template-columns:1fr}}
`

const WAIT_TEMPLATE = `<style>${WAIT_CSS}</style><section class="box"><div class="head"><div class="titles"><span class="eyebrow">대기실</span><h3></h3></div><div class="invite"><span class="code" aria-label="초대코드"></span><button type="button" class="small link">링크 복사</button><button type="button" class="small ghost copy-code">코드 복사</button></div></div><slot class="extra"></slot><div class="groups"></div><p class="note" role="status"></p><div class="actions"><button type="button" class="ghost team">팀 바꾸기</button><button type="button" class="grow ready">준비</button><button type="button" class="grow start">시작</button><button type="button" class="ghost leave">나가기</button></div></section>`

/** 클립보드에 넣는다. iframe에서 클립보드 API가 막히면 숨긴 입력칸을 선택해서 복사한다. */
async function copyText(doc, text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = doc.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
    doc.body.append(box)
    box.select()
    let ok = false
    try { ok = doc.execCommand('copy') } catch { ok = false }
    box.remove()
    return ok
  }
}

const DEFAULT_TEAM_COLORS = ['#e46a5a', '#4f8fe0', '#e3b341', '#6b923d']

/**
 * PlayHub 디자인의 대기실 칸. 로비 SDK의 Lobby는 attach(lobby)로, 다른 방식의 방은 update(model)로 그린다.
 * @param {HTMLElement} container 대기실 칸 자리. 안에 넣어 둔 자식 요소(게임만의 고르기 등)는 칸 가운데에 보인다.
 * @param {import('./ui.js').MountWaitingRoomOptions} [options]
 */
export function mountWaitingRoom(container, options = {}) {
  if (!container || typeof container.attachShadow !== 'function') throw new TypeError('mountWaitingRoom: container(HTML 요소)가 필요해요.')
  const doc = container.ownerDocument
  const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' })
  root.innerHTML = WAIT_TEMPLATE // 고정 템플릿뿐. 이름 등은 아래에서 textContent로만 넣는다.
  const $ = sel => root.querySelector(sel)
  const titleEl = $('h3')
  const codeEl = $('.code')
  const linkBtn = $('.link')
  const codeBtn = $('.copy-code')
  const groupsEl = $('.groups')
  const noteEl = $('.note')
  const teamBtn = $('.team')
  const readyBtn = $('.ready')
  const startBtn = $('.start')
  const leaveBtn = $('.leave')
  const teamInfo = Array.isArray(options.teams) ? options.teams : []
  const teamName = t => teamInfo[t]?.name ?? `${t + 1}팀`
  const teamColor = t => teamInfo[t]?.color ?? DEFAULT_TEAM_COLORS[t % DEFAULT_TEAM_COLORS.length]
  const emptySlot = typeof options.emptySlot === 'function' ? options.emptySlot : () => '빈자리'

  const untrackStyle = trackStyle(container, options)
  container.hidden = true

  let model = null
  let lobby = null
  let unsubscribe = null
  let busy = false
  let notice = null // { text, error }

  const el = (tag, cls, text) => {
    const node = doc.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const row = (p, label) => {
    const li = el('li', p.me ? 'me' : '')
    li.append(el('span', 'name', `${p.host ? '👑 ' : ''}${p.name}${p.me ? ' (나)' : ''}${label ? ` ${label}` : ''}`))
    li.append(el('span', p.ready ? 'state ready' : 'state', p.ready ? '준비 완료' : '준비 중'))
    return li
  }

  function defaultNote(m) {
    if (m.isHost) return m.problem ?? '모두 준비됐어요. 시작을 눌러 주세요!'
    if (!m.ready) return '준비를 눌러 주세요.'
    return '방장이 시작하기를 기다리는 중…'
  }

  function render() {
    if (!model) return
    const m = model
    titleEl.textContent = m.title || '대기실'
    codeEl.textContent = m.code
    linkBtn.hidden = typeof options.inviteLink !== 'function'
    const cols = m.teams >= 2
    groupsEl.className = cols ? 'groups cols' : 'groups'
    groupsEl.style.setProperty('--cols', String(Math.min(m.teams || 1, 4)))
    groupsEl.replaceChildren(...m.groups.map(g => {
      const box = el('div', 'group')
      if (cols) {
        box.style.setProperty('--team', teamColor(g.team))
        const h = el('h4')
        h.append(el('i'), el('span', '', teamName(g.team)), el('small', '', `${Math.min(g.players.length, m.size)}/${m.size}`))
        box.append(h)
      }
      const ul = el('ul')
      g.players.forEach((p, i) => ul.append(row(p, cols && i >= m.size ? '(자리 없음)' : '')))
      for (let i = 0; i < g.open; i++) {
        const li = el('li', 'open')
        li.append(el('span', 'name', emptySlot(g.team, g.players.length + i)))
        ul.append(li)
      }
      box.append(ul)
      return box
    }))
    const custom = typeof options.note === 'function' ? options.note(m) : null
    noteEl.textContent = notice?.text ?? custom ?? defaultNote(m)
    noteEl.classList.toggle('error', !!notice?.error)
    teamBtn.hidden = !(m.teams >= 2 && options.teamSwitch !== false && m.mine)
    teamBtn.disabled = busy || m.nextTeam === null // 팀을 바꾸면 서버가 준비를 푼다
    teamBtn.textContent = m.nextTeam !== null && m.teams === 2 ? `${teamName(m.nextTeam)}으로` : '팀 바꾸기'
    readyBtn.hidden = !m.mine
    readyBtn.disabled = busy
    readyBtn.textContent = m.ready ? '준비 취소' : '준비'
    readyBtn.className = m.ready ? 'grow ready ghost' : 'grow ready'
    startBtn.hidden = !m.isHost
    startBtn.disabled = busy || !!m.problem
    leaveBtn.disabled = false
  }

  /** 버튼 동작: 잠그고 실행, 실패하면 문구 */
  async function act(fn) {
    if (busy) return
    busy = true
    notice = null
    render()
    try {
      await fn()
    } catch (e) {
      notice = { text: typeof e === 'string' ? e : roomErrorText(e), error: true }
    } finally {
      busy = false
      render()
    }
  }
  const flash = text => {
    notice = { text, error: false }
    render()
    setTimeout(() => { if (notice?.text === text) { notice = null; render() } }, 2500)
  }
  async function copy(text, ok) {
    if (await copyText(doc, text)) flash(ok)
    else flash(text) // 복사가 막히면 글자로 보여 준다 (직접 복사하게)
  }

  const onTeam = () => {
    if (!model || model.nextTeam === null) return
    const t = model.nextTeam
    void act(() => lobby ? lobby.setTeam(t) : options.onTeam?.(t))
  }
  const onReady = () => {
    if (!model) return
    const next = !model.ready
    void act(() => lobby ? lobby.setReady(next) : options.onReady?.(next))
  }
  const onStart = () => void act(() => lobby ? lobby.start() : options.onStart?.())
  const onLeave = () => void options.onLeave?.()
  const onLink = () => { if (model && options.inviteLink) void copy(options.inviteLink(model.code), '링크를 복사했어요! 친구가 누르면 바로 이 방으로 들어와요.') }
  const onCode = () => { if (model) void copy(model.code, '코드를 복사했어요.') }
  teamBtn.addEventListener('click', onTeam)
  readyBtn.addEventListener('click', onReady)
  startBtn.addEventListener('click', onStart)
  leaveBtn.addEventListener('click', onLeave)
  linkBtn.addEventListener('click', onLink)
  codeBtn.addEventListener('click', onCode)

  function detach() {
    unsubscribe?.()
    unsubscribe = null
    lobby = null
  }

  return {
    /** 로비 SDK의 Lobby를 붙인다. 상태가 바뀔 때마다 다시 그린다. */
    attach(l, me = l?.me) {
      detach()
      if (!l || typeof l.onLobby !== 'function') throw new TypeError('attach: Lobby가 필요해요.')
      lobby = l
      notice = null
      const draw = s => { if (lobby === l) { model = lobbyModel(s, me); render() } }
      unsubscribe = l.onLobby(draw)
      draw(l.state)
    },
    detach,
    /** 로비 SDK가 아닌 방(예: 서버 진행 방)은 lobbyModel 모양의 모델을 직접 넘긴다. */
    update(next) {
      model = next
      render()
    },
    /** 게임이 직접 알려 줄 문구 (null이면 기본 안내로) */
    setNote(text, error = false) {
      notice = text ? { text: String(text), error } : null
      render()
    },
    show() { container.hidden = false },
    hide() { container.hidden = true },
    get model() { return model },
    destroy() {
      detach()
      for (const [b, f] of [[teamBtn, onTeam], [readyBtn, onReady], [startBtn, onStart], [leaveBtn, onLeave], [linkBtn, onLink], [codeBtn, onCode]]) b.removeEventListener('click', f)
      root.replaceChildren()
      untrackStyle()
      container.hidden = true
    },
  }
}

// ── 리더보드(랭킹) ─────────────────────────────────────
// 점수 저장(submitScore)은 게임이 하고, UI SDK는 TOP N 목록을 받아 PlayHub 모양으로 보여 준다.
// 내가 TOP N 밖이면 목록 아래에 내 순위를 한 줄 더 붙인다.

/**
 * getTop() 결과를 화면용 모델로. 이름은 niceName으로 정리한다.
 * @param {import('./index.js').Ranking | null | undefined} ranking
 * @param {string} [myUserId]
 * @param {number} [limit]
 */
export function rankingModel(ranking, myUserId = '', limit = 5) {
  const max = Math.max(1, Math.min(50, Math.floor(Number(limit)) || 5))
  const row = (r, mine) => Object.freeze({
    userId: String(r?.userId ?? ''),
    name: niceName(r?.displayName),
    rank: Math.max(0, Math.floor(Number(r?.rank)) || 0),
    score: Number.isFinite(Number(r?.score)) ? Number(r.score) : 0,
    me: mine,
  })
  const records = Array.isArray(ranking?.records) ? ranking.records : []
  const rows = records.slice(0, max).map(r => row(r, !!myUserId && r?.userId === myUserId))
  const inList = rows.find(r => r.me) ?? null
  const mine = inList ?? (ranking?.myRecord ? row(ranking.myRecord, true) : null)
  return Object.freeze({ rows: Object.freeze(rows), mine, mineOutside: !inList && !!mine, empty: rows.length === 0 })
}

const RANK_CSS = `
:host{all:initial;display:block;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Apple SD Gothic Neo','Malgun Gothic',sans-serif;
  --bg:#fff;--border:#e2e8d8;--text:#243729;--muted:#7b876f;--soft:#f0f3eb;--me:#eef4e3;--me-line:#c9d9b2;--live:#6b923d;--error:#b4472f;
  --gold:#e3b341;--silver:#a7b0a0;--bronze:#c98a5b}
:host([hidden]){display:none}
:host([data-theme=dark]){--bg:#1b241d;--border:#304033;--text:#e8eee0;--muted:#9aa88c;--soft:#2a372c;--me:#2c3d2e;--me-line:#4b6340;--error:#f08a6c}
*{box-sizing:border-box}
.box{background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:12px;color:var(--text);font-size:12px;line-height:1.45;-webkit-font-smoothing:antialiased;text-align:left}
header{display:flex;align-items:center;gap:7px;margin:0 2px 8px}
header strong{font-size:12px;font-weight:700;letter-spacing:-.2px}
header small{margin-left:auto;font-size:10px;color:var(--muted)}
header small.error{color:var(--error)}
button{border:0;border-radius:8px;padding:4px 9px;background:var(--soft);color:var(--text);font:inherit;font-size:11px;font-weight:600;cursor:pointer}
button:focus-visible{outline:3px solid rgba(107,146,61,.45);outline-offset:2px}
.icon{width:16px;height:16px;flex-shrink:0}
ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
li{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;min-height:32px}
li.me{background:var(--me);box-shadow:inset 0 0 0 1px var(--me-line);font-weight:700}
.rank{flex:0 0 22px;height:22px;display:grid;place-items:center;border-radius:50%;font-size:11px;font-weight:800;background:var(--soft);color:var(--muted)}
.rank.r1{background:var(--gold);color:#3b2a00}
.rank.r2{background:var(--silver);color:#1f251c}
.rank.r3{background:var(--bronze);color:#2e1a0b}
.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.name small{margin-left:4px;font-size:10px;font-weight:700;color:var(--live)}
.score{flex:0 0 auto;font-weight:800;font-variant-numeric:tabular-nums}
.score small{margin-left:1px;font-size:10px;font-weight:600;color:var(--muted)}
.gap{justify-content:center;min-height:14px;padding:0;color:var(--muted);letter-spacing:3px}
.empty{justify-content:center;color:var(--muted);padding:14px 8px;text-align:center}
`

const RANK_TEMPLATE = `<style>${RANK_CSS}</style><section class="box"><header><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 6h3v1a3 3 0 0 1-3 3M7 6H4v1a3 3 0 0 0 3 3"/></svg><strong class="title"></strong><small class="status" role="status"></small><button type="button" class="retry" hidden>다시</button></header><ol></ol></section>`

/**
 * PlayHub 디자인의 랭킹 칸. load()를 부르면 sdk.getTop(limit)으로 받아 그린다.
 * @param {HTMLElement} container
 * @param {import('./index.js').PlayHub} sdk
 * @param {import('./ui.js').MountLeaderboardOptions} [options]
 */
export function mountLeaderboard(container, sdk, options = {}) {
  if (!container || typeof container.attachShadow !== 'function') throw new TypeError('mountLeaderboard: container(HTML 요소)가 필요해요.')
  if (!sdk || typeof sdk.getTop !== 'function' || !sdk.user) throw new TypeError('mountLeaderboard: connectPlayHub()로 받은 sdk가 필요해요.')
  const doc = container.ownerDocument
  const limit = Math.max(1, Math.min(50, Math.floor(Number(options.limit)) || 5))
  const unit = typeof options.unit === 'string' ? options.unit : '점'
  const format = typeof options.format === 'function' ? options.format : n => n.toLocaleString('ko-KR')
  const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' })
  root.innerHTML = RANK_TEMPLATE // 고정 템플릿뿐. 이름은 아래에서 textContent로만 넣는다.
  const $ = sel => root.querySelector(sel)
  const list = $('ol')
  const status = $('.status')
  const retry = $('.retry')
  $('.title').textContent = typeof options.title === 'string' && options.title ? options.title : `랭킹 TOP ${limit}`
  list.setAttribute('aria-label', $('.title').textContent)

  const untrackStyle = trackStyle(container, options)

  const el = (tag, cls, text) => {
    const node = doc.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const line = r => {
    const li = el('li', r.me ? 'me' : '')
    li.append(el('span', r.rank >= 1 && r.rank <= 3 ? `rank r${r.rank}` : 'rank', r.rank ? String(r.rank) : '-'))
    const name = el('span', 'name', r.name)
    if (r.me) name.append(el('small', '', '나'))
    const score = el('span', 'score', String(format(r.score)))
    if (unit) score.append(el('small', '', unit))
    li.append(name, score)
    return li
  }

  let state = Object.freeze({ status: 'idle', model: null })
  let ticket = 0

  function render() {
    const { status: s, model } = state
    status.textContent = s === 'loading' ? '불러오는 중…' : s === 'error' ? '불러오지 못했어요' : ''
    status.classList.toggle('error', s === 'error')
    retry.hidden = s !== 'error'
    if (!model) {
      list.replaceChildren(...(s === 'loading' || s === 'error' ? [] : [el('li', 'empty', options.emptyText ?? '아직 기록이 없어요.')]))
      return
    }
    if (model.empty) {
      list.replaceChildren(el('li', 'empty', options.emptyText ?? '아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!'))
      return
    }
    const items = model.rows.map(line)
    if (model.mineOutside) items.push(el('li', 'gap', '···'), line(model.mine))
    list.replaceChildren(...items)
  }

  /** TOP N을 다시 받는다. 겹쳐 부르면 마지막 결과만 그린다. */
  async function load() {
    const mine = ++ticket
    state = Object.freeze({ status: 'loading', model: state.model })
    render()
    try {
      const ranking = await sdk.getTop(limit)
      if (mine !== ticket) return state
      state = Object.freeze({ status: 'ready', model: rankingModel(ranking, sdk.user.userId, limit) })
    } catch {
      if (mine !== ticket) return state
      state = Object.freeze({ status: 'error', model: state.model })
    }
    render()
    return state
  }
  const onRetry = () => void load()
  retry.addEventListener('click', onRetry)
  render()

  return {
    load,
    /** 이미 받은 랭킹을 그린다 (getTop을 직접 부른 경우) */
    set(ranking) {
      ticket++
      state = Object.freeze({ status: 'ready', model: rankingModel(ranking, sdk.user.userId, limit) })
      render()
    },
    show() { container.hidden = false },
    hide() { container.hidden = true },
    get state() { return state },
    destroy() {
      ticket++
      retry.removeEventListener('click', onRetry)
      root.replaceChildren()
      untrackStyle()
      container.hidden = true
    },
  }
}
