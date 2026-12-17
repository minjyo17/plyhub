// Browser-only public SDK. No Nakama dependency or authentication credentials.
const channel = 'playhub.sdk.v1'
const maxScore = 1_000_000_000
export class PlayHubError extends Error {
  constructor(code, message) { super(message); this.name = 'PlayHubError'; this.code = code }
}
const fail = (code, message) => new PlayHubError(code, message)
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value)
const validUser = value => isRecord(value) && typeof value.userId === 'string' && typeof value.displayName === 'string'
const roomCode = /^[A-Z0-9]{4,12}$/
const maxRoomMessage = 4096
const chatKey = /^[A-Za-z0-9._-]{1,40}$/
const maxChatText = 200
const cleanChat = value => {
  if (typeof value !== 'string') return null
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  return text && text.length <= maxChatText ? text : null
}
const validChat = value => isRecord(value) && typeof value.id === 'string' && cleanChat(value.text) === value.text && validUser(value.from) && Number.isFinite(value.at)
const copyChat = value => ({ id: value.id, text: value.text, from: { userId: value.from.userId, displayName: value.from.displayName }, at: value.at })
const lobbyCode = /^[A-Z0-9]{6}$/
const isInt = value => Number.isInteger(value)
const validLobbyPlayer = value => validUser(value) && (value.team === null || isInt(value.team)) && typeof value.ready === 'boolean'
const validLobby = value => isRecord(value) && typeof value.id === 'string' && typeof value.code === 'string' && typeof value.title === 'string' && typeof value.host === 'string' &&
  isInt(value.max) && isInt(value.teams) && typeof value.teamsMustBeFilled === 'boolean' && typeof value.started === 'boolean' && Array.isArray(value.players) && value.players.every(validLobbyPlayer)
const validSummary = value => isRecord(value) && typeof value.id === 'string' && typeof value.code === 'string' && typeof value.title === 'string' && typeof value.host === 'string' &&
  isInt(value.players) && isInt(value.max) && isInt(value.teams) && typeof value.open === 'boolean'
const copyLobby = value => ({ id: value.id, code: value.code, title: value.title, host: value.host, max: value.max, teams: value.teams, teamsMustBeFilled: value.teamsMustBeFilled, started: value.started,
  players: value.players.map(p => ({ userId: p.userId, displayName: p.displayName, team: p.team, ready: p.ready })) })
const validRank = value => validUser(value) && Number.isSafeInteger(value.rank) && value.rank > 0 && Number.isSafeInteger(value.score) && value.score >= 0 && value.score <= maxScore

// ── 욕설 가리기 ─────────────────────────────────────────
// 욕을 찾으면 그 부분을 음식 이름으로 바꾼다. 같은 글은 항상 같은 음식이 나온다(글로 정하는 랜덤).
// 띄어쓰기·숫자·기호를 끼워 넣어도("씨 1 발") 찾는다. 강아지 게임이라 "새끼", "시바"는 일부러 뺐다.
const BAD_WORDS = [
  '시발', '씨발', '씨바', '씨빨', '시빨', '씨팔', '시팔', '씌발', '씨벌', '시벌', '쓰벌', '십발', '씹새', '씹년', '씹할', '씹창',
  '좆', '좃같', '존나', '존내', '개새끼', '개새기', '개세끼', '개색', '개새', '병신', '븅신', '빙신', '병쉰',
  '미친놈', '미친년', '미치년', '미친새', '지랄', '염병', '엠창', '느금', '느개비', '니애미', '애미', '썅', '쌍년', '쌍놈', '창녀', '창년',
  'ㅅㅂ', 'ㅆㅂ', 'ㅄ', 'ㅂㅅ', 'ㅈㄴ', 'ㅈㄹ', 'ㅁㅊ',
  'fuck', 'fck', 'fuk', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'nigger', 'nigga',
].sort((a, b) => b.length - a.length)
// 욕과 글자가 겹치지만 괜찮은 말
const OK_WORDS = ['시발점', '시발역', '시발택시']
const FOODS = ['떡볶이', '김밥', '순대', '붕어빵', '호떡', '만두', '라면', '치킨', '피자', '비빔밥', '짜장면', '탕수육', '떡국', '호빵', '핫도그', '와플', '딸기', '바나나', '고구마', '계란말이', '군만두', '꿀떡', '약과', '식혜']
function hashText(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
const isLetter = c => !!c && /[a-zA-Z\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(c)
/** 욕설을 음식 이름으로 바꾼 글을 돌려준다. 욕이 없으면 그대로. */
export function filterProfanity(text) {
  if (typeof text !== 'string' || !text) return text
  // 한글·영문만 남긴 글과, 남긴 글자가 원래 몇 번째였는지
  let flat = ''
  const at = []
  for (let i = 0; i < text.length; i++) {
    if (isLetter(text[i])) { flat += text[i].toLowerCase(); at.push(i) }
  }
  const okSpans = []
  for (const word of OK_WORDS) for (let i = flat.indexOf(word); i >= 0; i = flat.indexOf(word, i + 1)) okSpans.push([i, i + word.length])
  const spans = []
  for (let i = 0; i < flat.length; i++) {
    const word = BAD_WORDS.find(w => flat.startsWith(w, i))
    if (!word) continue
    const end = i + word.length
    if (okSpans.some(([a, b]) => i < b && end > a)) continue
    const a = at[i], b = at[end - 1] + 1
    // 띄어쓰기를 넘는 욕("씨 발")은 앞뒤가 단어 경계일 때만. "다시 발사" 같은 정상 문장은 그대로 둔다.
    if (/\s/.test(text.slice(a, b)) && (isLetter(text[a - 1]) || isLetter(text[b]))) continue
    spans.push([a, b])
    i = end - 1
  }
  if (!spans.length) return text
  const seed = hashText(text)
  let out = ''
  let last = 0
  spans.forEach(([a, b], n) => {
    out += text.slice(last, a) + FOODS[(seed + n * 7) % FOODS.length]
    last = b
  })
  return out + text.slice(last)
}

export async function connectPlayHub({ platformOrigin, timeoutMs = 15000 } = {}) {
  let origin
  try { origin = new URL(platformOrigin) } catch { throw fail('INVALID_ORIGIN', 'platformOrigin에는 정확한 HTTP(S) 출처를 지정하세요.') }
  if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== platformOrigin) throw fail('INVALID_ORIGIN', 'platformOrigin에는 정확한 HTTP(S) 출처를 지정하세요.')
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60000) throw fail('INVALID_ARGUMENT', 'timeoutMs는 100~60000이어야 합니다.')
  if (window.parent === window) throw fail('NOT_EMBEDDED', 'PlayHub 안에서 게임을 실행해 주세요.')
  const host = window.parent
  const clientId = crypto.randomUUID()
  const pending = new Map()
  let disposed = false
  let room = null
  let early = null // joinRoom 응답보다 먼저 온 방 이벤트
  let chat = null
  let earlyChat = null // joinChat 응답보다 먼저 온 채팅 이벤트
  let lobby = null
  let earlyLobby = null // 로비 입장 응답보다 먼저 온 로비 이벤트
  function receive(event) {
    if (event.source !== host || event.origin !== platformOrigin) return
    const data = event.data
    if (isRecord(data) && data.channel === channel && data.type === 'event' && data.clientId === clientId) {
      if (typeof data.event === 'string' && data.event.startsWith('chat')) {
        if (chat) chat.handle(data.event, data.payload)
        else if (earlyChat && earlyChat.length < 64) earlyChat.push([data.event, data.payload])
        return
      }
      if (typeof data.event === 'string' && data.event.startsWith('lobby')) {
        if (lobby) lobby.handle(data.event, data.payload)
        else if (earlyLobby && earlyLobby.length < 64) earlyLobby.push([data.event, data.payload])
        return
      }
      if (room) room.handle(data.event, data.payload)
      else if (early && early.length < 64) early.push([data.event, data.payload])
      return
    }
    if (!isRecord(data) || data.channel !== channel || data.type !== 'response' || data.clientId !== clientId || typeof data.id !== 'string') return
    const item = pending.get(data.id)
    if (!item) return
    if (data.ok !== true && !(data.ok === false && isRecord(data.error) && typeof data.error.code === 'string' && typeof data.error.message === 'string')) return
    clearTimeout(item.timer); clearInterval(item.retry); pending.delete(data.id)
    if (data.ok) item.resolve(data.result)
    else item.reject(fail(data.error.code, data.error.message))
  }
  window.addEventListener('message', receive)
  function dispose() {
    if (disposed) return
    disposed = true
    room?.close()
    chat?.close()
    lobby?.close()
    window.removeEventListener('message', receive)
    for (const item of pending.values()) {
      clearTimeout(item.timer); clearInterval(item.retry)
      item.reject(fail('DISCONNECTED', 'SDK 연결이 종료되었습니다.'))
    }
    pending.clear()
  }
  function request(method, payload = {}) {
    if (disposed) return Promise.reject(fail('DISCONNECTED', 'SDK 연결이 종료되었습니다.'))
    if (pending.size >= 16) return Promise.reject(fail('BUSY', '진행 중인 요청이 많습니다.'))
    const id = crypto.randomUUID()
    const envelope = { channel, type: 'request', clientId, id, method, payload }
    return new Promise((resolve, reject) => {
      const item = { resolve, reject, timer: null, retry: null }
      item.timer = setTimeout(() => {
        clearInterval(item.retry); pending.delete(id)
        reject(fail('TIMEOUT', '응답을 확인하지 못했습니다. 연결을 확인한 뒤 재시도해 주세요.'))
      }, timeoutMs)
      pending.set(id, item)
      const send = () => {
        try { host.postMessage(envelope, platformOrigin) }
        catch { clearTimeout(item.timer); clearInterval(item.retry); pending.delete(id); reject(fail('DISCONNECTED', '플랫폼에 요청을 전달하지 못했습니다.')) }
      }
      // Retry only the read-only handshake if the parent listener isn't mounted yet.
      // Score writes are never retried automatically.
      if (method === 'connect') item.retry = setInterval(send, 500)
      send()
    })
  }
  let connection
  try {
    connection = await request('connect')
    if (!isRecord(connection) || !validUser(connection.user) || typeof connection.gameId !== 'string') throw fail('INVALID_RESPONSE', '잘못된 연결 응답입니다.')
  } catch (error) { dispose(); throw error }
  return {
    user: Object.freeze({ ...connection.user }),
    gameId: connection.gameId,
    async submitScore(score) {
      if (!Number.isSafeInteger(score) || score < 0 || score > maxScore) throw fail('INVALID_ARGUMENT', '점수는 0~1,000,000,000의 정수여야 합니다.')
      const result = await request('submitScore', { score })
      if (!isRecord(result) || result.saved !== true) throw fail('INVALID_RESPONSE', '점수 저장 응답을 확인하지 못했습니다.')
    },
    async getTop(limit = 10) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw fail('INVALID_ARGUMENT', 'limit은 1~100의 정수여야 합니다.')
      const result = await request('getTop', { limit })
      if (!isRecord(result) || !Array.isArray(result.records) || result.records.length > limit || !result.records.every(validRank) || (result.myRecord !== null && !validRank(result.myRecord))) throw fail('INVALID_RESPONSE', '잘못된 랭킹 응답입니다.')
      return result
    },
    // 실시간 방. 같은 게임에서 같은 코드로 들어온 사람끼리 메시지를 주고받는다.
    async joinRoom(code, options = {}) {
      if (!isRecord(options) || (options.create !== undefined && typeof options.create !== 'boolean') || (options.title !== undefined && typeof options.title !== 'string')) throw fail('INVALID_ARGUMENT', '방 생성 옵션이 올바르지 않습니다.')
      if (typeof code !== 'string' || !roomCode.test(code)) throw fail('INVALID_ARGUMENT', '방 코드는 영문 대문자·숫자 4~12자여야 합니다.')
      room?.close()
      room = null
      const buffered = early = []
      let result
      const payload = { code }
      if (options.create !== undefined) payload.create = options.create
      if (options.create && options.title !== undefined) payload.title = options.title
      try { result = await request('joinRoom', payload) } finally { if (early === buffered) early = null }
      if (!isRecord(result) || result.code !== code || !Array.isArray(result.others) || !result.others.every(validUser)) throw fail('INVALID_RESPONSE', '잘못된 방 응답입니다.')
      room = createRoom(code, result.others)
      for (const [event, payload] of buffered) room.handle(event, payload)
      return room.api
    },
    // 채팅. 같은 게임에서 같은 키로 들어온 사람끼리 같은 채널이 된다. 내가 보낸 메시지도 onMessage로 돌아온다.
    async joinChat(key) {
      if (typeof key !== 'string' || !chatKey.test(key)) throw fail('INVALID_ARGUMENT', '채팅 키는 영문·숫자·._- 1~40자여야 합니다.')
      chat?.close()
      chat = null
      const buffered = earlyChat = []
      let result
      try { result = await request('chatJoin', { key }) } finally { if (earlyChat === buffered) earlyChat = null }
      if (!isRecord(result) || result.key !== key || !Array.isArray(result.history) || !result.history.every(validChat)) throw fail('INVALID_RESPONSE', '잘못된 채팅 응답입니다.')
      chat = createChat(key, result.history.map(copyChat))
      for (const [event, payload] of buffered) chat.handle(event, payload)
      return chat.api
    },
    // 로비(서버가 관리하는 방). 방 목록·정원·방장·준비·팀·시작을 서버가 정한다.
    async listRooms() {
      const result = await request('lobbyList')
      if (!isRecord(result) || !Array.isArray(result.rooms) || !result.rooms.every(validSummary)) throw fail('INVALID_RESPONSE', '잘못된 방 목록 응답입니다.')
      return result.rooms.map(r => ({ id: r.id, code: r.code, title: r.title, host: r.host, players: r.players, max: r.max, teams: r.teams, open: r.open }))
    },
    async createRoom(options) {
      if (!isRecord(options) || typeof options.title !== 'string' || !isInt(options.max) || !isInt(options.teams ?? 0) || (options.teamsMustBeFilled !== undefined && typeof options.teamsMustBeFilled !== 'boolean')) throw fail('INVALID_ARGUMENT', '방 정보(title, max, teams)를 확인해 주세요.')
      const payload = { title: options.title, max: options.max, teams: options.teams ?? 0 }
      if (options.teamsMustBeFilled !== undefined) payload.teamsMustBeFilled = options.teamsMustBeFilled
      return enterLobby('lobbyCreate', payload)
    },
    async joinLobby(id) {
      if (typeof id !== 'string' || !id || id.length > 128) throw fail('INVALID_ARGUMENT', '방 ID를 확인해 주세요.')
      return enterLobby('lobbyJoin', { id })
    },
    async joinByCode(code) {
      if (typeof code !== 'string' || !lobbyCode.test(code.trim().toUpperCase())) throw fail('INVALID_ARGUMENT', '방 코드는 영문 대문자·숫자 6자여야 합니다.')
      return enterLobby('lobbyJoin', { code: code.trim().toUpperCase() })
    },
    dispose,
  }

  async function enterLobby(method, payload) {
    lobby?.close()
    lobby = null
    const buffered = earlyLobby = []
    let result
    try { result = await request(method, payload) } finally { if (earlyLobby === buffered) earlyLobby = null }
    if (!isRecord(result) || !validLobby(result.state)) throw fail('INVALID_RESPONSE', '잘못된 방 응답입니다.')
    lobby = createLobby(copyLobby(result.state))
    for (const [event, payload] of buffered) lobby.handle(event, payload)
    return lobby.api
  }

  function createLobby(initial) {
    let state = initial
    let closed = false
    const listeners = { lobby: new Set(), start: new Set(), message: new Set(), close: new Set() }
    // 리스너를 달기 전에 온 시작·게임 메시지는 모아 뒀다가 처음 리스너가 생기면 전달한다
    const backlog = { start: [], message: [] }
    const call = (type, ...args) => {
      if (!listeners[type].size && backlog[type]) { if (backlog[type].length < 64) backlog[type].push(args); return }
      for (const listener of listeners[type]) { try { listener(...args) } catch (error) { console.error(error) } }
    }
    const on = type => listener => {
      if (typeof listener !== 'function') throw fail('INVALID_ARGUMENT', '리스너는 함수여야 합니다.')
      listeners[type].add(listener)
      const waiting = backlog[type]?.splice(0)
      if (waiting?.length) queueMicrotask(() => { for (const args of waiting) if (!closed) call(type, ...args) })
      return () => listeners[type].delete(listener)
    }
    const action = async (method, body = {}) => {
      if (closed) throw fail('NO_ROOM', '이미 나간 방입니다.')
      await request(method, body)
    }
    const self = {
      close() {
        if (closed) return
        closed = true
        if (lobby === self) lobby = null
        call('close')
      },
      handle(event, payload) {
        if (closed) return
        if (event === 'lobbyState' && validLobby(payload)) { state = copyLobby(payload); call('lobby', copyLobby(state)) }
        else if (event === 'lobbyStart' && isRecord(payload) && isInt(payload.seed) && Array.isArray(payload.order) && payload.order.every(id => typeof id === 'string')) call('start', { seed: payload.seed, order: [...payload.order] })
        else if (event === 'lobbyData' && isRecord(payload) && validUser(payload.from)) call('message', payload.data, { userId: payload.from.userId, displayName: payload.from.displayName })
        else if (event === 'lobbyClosed') self.close()
      },
      api: Object.freeze({
        me: connection.user.userId,
        get state() { return copyLobby(state) },
        get closed() { return closed },
        async setReady(ready) {
          if (typeof ready !== 'boolean') throw fail('INVALID_ARGUMENT', '준비 여부는 boolean이어야 합니다.')
          await action('lobbyReady', { ready })
        },
        async setTeam(team) {
          if (!isInt(team) || team < 0 || team >= state.teams) throw fail('INVALID_ARGUMENT', `팀 번호는 0~${state.teams - 1}이어야 합니다.`)
          await action('lobbyTeam', { team })
        },
        start: () => action('lobbyStart'),
        reopen: () => action('lobbyReopen'),
        async send(data) {
          let text
          try { text = JSON.stringify(data) } catch { text = '' }
          if (!isRecord(data) || !text || text.length > maxRoomMessage) throw fail('INVALID_ARGUMENT', `방 메시지는 ${maxRoomMessage}자 이하의 JSON 객체여야 합니다.`)
          await action('lobbySend', { data })
        },
        async leave() {
          if (closed) return
          self.close()
          try { await request('lobbyLeave') } catch { /* 이미 끊긴 연결이면 포털이 정리한다 */ }
        },
        onLobby: on('lobby'),
        onStart: on('start'),
        onMessage: on('message'),
        onClose: on('close'),
      }),
    }
    return self
  }

  function createChat(key, history) {
    const listeners = { message: new Set(), close: new Set() }
    const backlog = []
    const seen = new Set(history.map(m => m.id))
    let closed = false
    const call = (type, ...args) => {
      if (type === 'message' && !listeners.message.size) { if (backlog.length < 64) backlog.push(args); return }
      for (const listener of listeners[type]) { try { listener(...args) } catch (error) { console.error(error) } }
    }
    const on = type => listener => {
      if (typeof listener !== 'function') throw fail('INVALID_ARGUMENT', '리스너는 함수여야 합니다.')
      listeners[type].add(listener)
      if (type === 'message' && backlog.length) {
        const waiting = backlog.splice(0)
        queueMicrotask(() => { for (const args of waiting) if (!closed) call('message', ...args) })
      }
      return () => listeners[type].delete(listener)
    }
    const self = {
      close() {
        if (closed) return
        closed = true
        if (chat === self) chat = null
        call('close')
      },
      handle(event, payload) {
        if (closed) return
        if (event === 'chatMessage' && validChat(payload) && !seen.has(payload.id)) {
          seen.add(payload.id)
          if (seen.size > 500) seen.delete(seen.values().next().value)
          call('message', copyChat(payload))
        } else if (event === 'chatClosed') self.close()
      },
      api: Object.freeze({
        key,
        get history() { return history.map(copyChat) },
        get closed() { return closed },
        async send(text) {
          if (closed) throw fail('NO_CHAT', '이미 나간 채팅입니다.')
          const clean = cleanChat(text)
          if (clean === null) throw fail('INVALID_ARGUMENT', `채팅은 공백을 뺀 1~${maxChatText}자여야 합니다.`)
          await request('chatSend', { text: clean })
        },
        async leave() {
          if (closed) return
          self.close()
          try { await request('chatLeave') } catch { /* 이미 끊긴 연결이면 포털이 정리한다 */ }
        },
        onMessage: on('message'),
        onClose: on('close'),
      }),
    }
    return self
  }

  function createRoom(code, initial) {
    const listeners = { message: new Set(), players: new Set(), close: new Set() }
    // 리스너를 달기 전에 온 메시지·입장 소식은 모아 뒀다가 처음 리스너가 생기면 전달한다
    const backlog = { message: [], players: [] }
    let others = initial.map(player => ({ userId: player.userId, displayName: player.displayName }))
    let closed = false
    const on = type => listener => {
      if (typeof listener !== 'function') throw fail('INVALID_ARGUMENT', '리스너는 함수여야 합니다.')
      listeners[type].add(listener)
      const waiting = backlog[type]?.splice(0)
      if (waiting?.length) queueMicrotask(() => { for (const args of waiting) if (!closed || type !== 'message') call(type, ...args) })
      return () => listeners[type].delete(listener)
    }
    const call = (type, ...args) => {
      if (!listeners[type].size && backlog[type]) { if (backlog[type].length < 64) backlog[type].push(args); return }
      for (const listener of listeners[type]) { try { listener(...args) } catch (error) { console.error(error) } }
    }
    const self = {
      close() {
        if (closed) return
        closed = true
        if (room === self) room = null
        call('close')
      },
      handle(event, payload) {
        if (closed || !isRecord(payload)) return
        if (event === 'roomData' && validUser(payload.from)) call('message', payload.data, { userId: payload.from.userId, displayName: payload.from.displayName })
        else if (event === 'roomPresence' && Array.isArray(payload.joined) && Array.isArray(payload.left) && [...payload.joined, ...payload.left].every(validUser)) {
          const gone = new Set(payload.left.map(player => player.userId))
          others = others.filter(player => !gone.has(player.userId))
          for (const player of payload.joined) if (!others.some(item => item.userId === player.userId)) others.push({ userId: player.userId, displayName: player.displayName })
          call('players', { joined: payload.joined, left: payload.left })
        } else if (event === 'roomClosed') self.close()
      },
      api: Object.freeze({
        code,
        get others() { return others.map(player => ({ ...player })) },
        get closed() { return closed },
        async getInviteLink() {
          if (closed) throw fail('DISCONNECTED', '방 연결이 종료되었습니다.')
          const result = await request('roomGetInviteLink', {})
          if (closed) throw fail('DISCONNECTED', '방 연결이 종료되었습니다.')
          return result.url
        },
        async setJoinable(joinable) {
          if (closed) throw fail('NO_ROOM', '이미 나간 방입니다.')
          if (typeof joinable !== 'boolean') throw fail('INVALID_ARGUMENT', '입장 가능 여부는 boolean이어야 합니다.')
          await request('roomSetJoinable', { joinable })
        },
        async send(data) {
          if (closed) throw fail('NO_ROOM', '이미 나간 방입니다.')
          let text
          try { text = JSON.stringify(data) } catch { text = '' }
          if (!isRecord(data) || !text || text.length > maxRoomMessage) throw fail('INVALID_ARGUMENT', `방 메시지는 ${maxRoomMessage}자 이하의 JSON 객체여야 합니다.`)
          await request('roomSend', { data })
        },
        async leave() {
          if (closed) return
          self.close()
          try { await request('leaveRoom') } catch { /* 이미 끊긴 연결이면 포털이 정리한다 */ }
        },
        onMessage: on('message'),
        onPlayers: on('players'),
        onClose: on('close'),
      }),
    }
    return self
  }
}
