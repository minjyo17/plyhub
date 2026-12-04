import type { ChatHandle, ChatHandlers, GuestUser, Ranking, RoomHandle, RoomHandlers } from './playhub'

const channel = 'playhub.sdk.v1'
const methods = ['connect', 'submitScore', 'getTop', 'joinRoom', 'roomSend', 'leaveRoom', 'chatJoin', 'chatSend', 'chatLeave']
// playhub.ts의 ROOM_CODE·MAX_ROOM_MESSAGE와 같은 값. 테스트가 이 파일만 불러오도록 값은 따로 둔다.
const ROOM_CODE = /^[A-Z0-9]{4,12}$/
const MAX_ROOM_MESSAGE = 4096
// playhub.ts의 CHAT_KEY·MAX_CHAT_TEXT와 같은 값.
const CHAT_KEY = /^[A-Za-z0-9._-]{1,40}$/
const MAX_CHAT_TEXT = 200
// 도배 방지: 최근 CHAT_WINDOW_MS 동안 CHAT_BURST개까지만 보낸다.
const CHAT_BURST = 5
const CHAT_WINDOW_MS = 5000
function cleanChat(value: unknown) {
  if (typeof value !== 'string') return null
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  return text && text.length <= MAX_CHAT_TEXT ? text : null
}
type BridgeOptions = {
  host: Pick<Window, 'addEventListener' | 'removeEventListener'>
  frame: () => Window | null
  gameOrigin: string
  gameId: string
  user: GuestUser
  submitScore: (gameId: string, score: number) => Promise<void>
  getTop: (gameId: string, limit: number) => Promise<Ranking>
  // 실시간 방. 없으면 게임의 방 요청은 UNSUPPORTED로 거절한다.
  joinRoom?: (gameId: string, code: string, handlers: RoomHandlers) => Promise<RoomHandle>
  // 채팅. 없으면 게임의 채팅 요청은 UNSUPPORTED로 거절한다.
  joinChat?: (gameId: string, key: string, handlers: ChatHandlers) => Promise<ChatHandle>
  now?: () => number
  onConnect?: () => void
  onSaved?: (score: number) => void
}
type Reply = { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } }
const invalid = (message: string): Reply => ({ ok: false, error: { code: 'INVALID_ARGUMENT', message } })
const failure = (code: string, message: string): Reply => ({ ok: false, error: { code, message } })

function encodeRoomData(data: unknown) {
  if (!data || typeof data !== 'object') return null
  try {
    const text = JSON.stringify(data)
    return text && text.length <= MAX_ROOM_MESSAGE ? text : null
  } catch { return null }
}

// A bridge belongs to exactly one registered iframe and one signed-in user.
export function createGameBridge(options: BridgeOptions) {
  let activeClient: string | null = null
  let disposed = false
  const cache = new Map<string, { fingerprint: string; response: Promise<Reply>; done: boolean }>()
  // 게임 하나당 방은 하나. ticket으로 이미 닫은 방의 늦은 이벤트를 버린다.
  let room: RoomHandle | null = null
  let roomTicket: object | null = null
  // 채팅도 게임 하나당 하나.
  let chat: ChatHandle | null = null
  let chatTicket: object | null = null
  let chatSent: number[] = []
  const now = options.now ?? (() => Date.now())

  function closeRoom() {
    const current = room
    room = null; roomTicket = null
    void current?.leave().catch(() => {})
  }

  function closeChat() {
    const current = chat
    chat = null; chatTicket = null; chatSent = []
    void current?.leave().catch(() => {})
  }

  function emit(client: string, event: string, payload: unknown) {
    const target = options.frame()
    if (!disposed && target && client === activeClient) target.postMessage({ channel, type: 'event', clientId: client, event, payload }, options.gameOrigin)
  }

  async function openRoom(client: string, code: string): Promise<Reply> {
    if (!options.joinRoom) return failure('UNSUPPORTED', '이 플랫폼은 실시간 방을 지원하지 않습니다.')
    closeRoom()
    const ticket = {}
    roomTicket = ticket
    const live = () => roomTicket === ticket && client === activeClient && !disposed
    const handle = await options.joinRoom(options.gameId, code, {
      onData: (data, from) => { if (live()) emit(client, 'roomData', { data, from }) },
      onPresence: (joined, left) => { if (live()) emit(client, 'roomPresence', { joined, left }) },
      onClose: () => {
        if (!live()) return
        room = null; roomTicket = null
        emit(client, 'roomClosed', {})
      },
    })
    // 기다리는 사이 게임이 다시 연결됐거나 다른 방을 열었으면 이 방은 바로 닫는다.
    if (!live()) { void handle.leave().catch(() => {}); return failure('DISCONNECTED', '방 연결이 취소되었습니다.') }
    room = handle
    return { ok: true, result: { code, others: handle.others } }
  }

  async function openChat(client: string, key: string): Promise<Reply> {
    if (!options.joinChat) return failure('UNSUPPORTED', '이 플랫폼은 채팅을 지원하지 않습니다.')
    closeChat()
    const ticket = {}
    chatTicket = ticket
    const live = () => chatTicket === ticket && client === activeClient && !disposed
    const handle = await options.joinChat(options.gameId, key, {
      onMessage: message => { if (live()) emit(client, 'chatMessage', message) },
      onClose: () => {
        if (!live()) return
        chat = null; chatTicket = null
        emit(client, 'chatClosed', {})
      },
    })
    if (!live()) { void handle.leave().catch(() => {}); return failure('DISCONNECTED', '채팅 연결이 취소되었습니다.') }
    chat = handle
    return { ok: true, result: { key, history: handle.history } }
  }

  async function receive(event: MessageEvent) {
    const target = options.frame()
    if (disposed || !target || event.source !== target || event.origin !== options.gameOrigin) return
    const data = event.data
    if (!data || data.channel !== channel || data.type !== 'request' || typeof data.id !== 'string' || typeof data.clientId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(data.id) || !/^[a-zA-Z0-9-]{1,80}$/.test(data.clientId)) return
    if (!methods.includes(data.method)) return
    if (data.method === 'connect' && data.clientId !== activeClient) {
      activeClient = data.clientId
      cache.clear()
      closeRoom()
      closeChat()
    }
    if (data.clientId !== activeClient) return
    const client = activeClient
    const payload = data.payload
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return
    if ((data.method === 'submitScore' && typeof payload.score !== 'number') || (data.method === 'getTop' && typeof payload.limit !== 'number') || (data.method === 'joinRoom' && typeof payload.code !== 'string') || (data.method === 'chatJoin' && typeof payload.key !== 'string') || (data.method === 'chatSend' && typeof payload.text !== 'string')) return
    const roomText = data.method === 'roomSend' ? encodeRoomData(payload.data) : null
    const fingerprint = JSON.stringify([data.method, data.method === 'submitScore' ? payload.score : data.method === 'getTop' ? payload.limit : data.method === 'joinRoom' ? payload.code : data.method === 'chatJoin' ? payload.key : data.method === 'chatSend' ? payload.text : roomText])
    function send(reply: Reply) {
      if (!disposed && client === activeClient && options.frame() === target) target!.postMessage({ channel, type: 'response', clientId: client, id: data.id, ...reply }, options.gameOrigin)
    }
    const existing = cache.get(data.id)
    if (existing) {
      if (existing.fingerprint !== fingerprint) { send(invalid('같은 요청 ID의 내용이 변경되었습니다.')); return }
      send(await existing.response); return
    }
    // Bound memory and outstanding backend work from an embedded game.
    if (cache.size >= 128) {
      for (const [key, entry] of cache) if (entry.done) cache.delete(key)
    }
    if ([...cache.values()].filter(entry => !entry.done).length >= 16) {
      send({ ok: false, error: { code: 'BUSY', message: '진행 중인 요청이 많습니다.' } }); return
    }
    async function execute(): Promise<Reply> {
      try {
        if (data.method === 'connect') {
          options.onConnect?.()
          return { ok: true, result: { user: { userId: options.user.userId, displayName: options.user.displayName }, gameId: options.gameId } }
        }
        if (data.method === 'submitScore') {
          if (!Number.isSafeInteger(payload.score) || payload.score < 0 || payload.score > 1_000_000_000) return invalid('점수 범위가 올바르지 않습니다.')
          await options.submitScore(options.gameId, payload.score)
          if (!disposed && activeClient === client) options.onSaved?.(payload.score)
          return { ok: true, result: { saved: true } }
        }
        if (data.method === 'joinRoom') {
          if (!ROOM_CODE.test(payload.code)) return invalid('방 코드는 영문 대문자·숫자 4~12자입니다.')
          return await openRoom(client!, payload.code)
        }
        if (data.method === 'roomSend') {
          if (roomText === null) return invalid(`방 메시지는 ${MAX_ROOM_MESSAGE}자 이하의 JSON 객체여야 합니다.`)
          if (!room) return failure('NO_ROOM', '참여 중인 방이 없습니다.')
          await room.send(JSON.parse(roomText))
          return { ok: true, result: { sent: true } }
        }
        if (data.method === 'leaveRoom') {
          closeRoom()
          return { ok: true, result: { left: true } }
        }
        if (data.method === 'chatJoin') {
          if (!CHAT_KEY.test(payload.key)) return invalid('채팅 키는 영문·숫자·._- 1~40자입니다.')
          return await openChat(client!, payload.key)
        }
        if (data.method === 'chatSend') {
          const text = cleanChat(payload.text)
          if (text === null) return invalid(`채팅은 공백을 뺀 1~${MAX_CHAT_TEXT}자여야 합니다.`)
          if (!chat) return failure('NO_CHAT', '참여 중인 채팅이 없습니다.')
          const t = now()
          chatSent = chatSent.filter(at => t - at < CHAT_WINDOW_MS)
          if (chatSent.length >= CHAT_BURST) return failure('RATE_LIMITED', '채팅을 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.')
          chatSent.push(t)
          await chat.send(text)
          return { ok: true, result: { sent: true } }
        }
        if (data.method === 'chatLeave') {
          closeChat()
          return { ok: true, result: { left: true } }
        }
        if (!Number.isInteger(payload.limit) || payload.limit < 1 || payload.limit > 100) return invalid('랭킹 개수가 올바르지 않습니다.')
        return { ok: true, result: await options.getTop(options.gameId, payload.limit) }
      } catch {
        // Do not send internal SDK exceptions, server details, or tokens to games.
        return { ok: false, error: { code: 'BACKEND_UNAVAILABLE', message: '서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' } }
      }
    }
    const entry = { fingerprint, response: execute(), done: false }
    cache.set(data.id, entry)
    const reply = await entry.response
    entry.done = true
    send(reply)
  }
  options.host.addEventListener('message', receive)
  return () => {
    disposed = true; activeClient = null; cache.clear()
    closeRoom()
    closeChat()
    options.host.removeEventListener('message', receive)
  }
}
