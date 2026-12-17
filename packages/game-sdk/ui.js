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
