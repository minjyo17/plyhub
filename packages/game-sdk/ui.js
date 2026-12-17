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

  container.dataset.theme = options.theme === 'dark' ? 'dark' : 'light'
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

  container.dataset.theme = options.theme === 'dark' ? 'dark' : 'light'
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
      container.hidden = true
    },
  }
}
