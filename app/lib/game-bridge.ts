import type { ActiveGameRoom } from './invites'
import type { ChatHandle, ChatHandlers, GuestUser, Ranking, RoomHandle, RoomHandlers } from './playhub'
import { LobbyError, type LobbyHandle, type LobbyHandlers, type LobbyState, type LobbySummary, type LobbyTarget } from './lobby.ts'

const channel = 'playhub.sdk.v1'
const methods = ['connect', 'submitScore', 'getTop', 'joinRoom', 'roomSend', 'leaveRoom', 'roomSetJoinable', 'roomGetInviteLink', 'chatJoin', 'chatSend', 'chatLeave', 'lobbyList', 'lobbyCreate', 'lobbyJoin', 'lobbyReady', 'lobbyTeam', 'lobbyStart', 'lobbyReopen', 'lobbySend', 'lobbyLeave']
// playhub.ts의 ROOM_CODE·MAX_ROOM_MESSAGE와 같은 값. 테스트가 이 파일만 불러오도록 값은 따로 둔다.
const ROOM_CODE = /^[A-Z0-9]{4,12}$/
const MAX_ROOM_MESSAGE = 4096
const LOBBY_CODE = /^[A-Z0-9]{6}$/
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
  joinRoom?: (gameId: string, code: string, handlers: RoomHandlers, options?: {create?: boolean; title?: string}) => Promise<RoomHandle>
  // 채팅. 없으면 게임의 채팅 요청은 UNSUPPORTED로 거절한다.
  joinChat?: (gameId: string, key: string, handlers: ChatHandlers) => Promise<ChatHandle>
  // 로비. 없으면 게임의 로비 요청은 UNSUPPORTED로 거절한다.
  listLobbies?: (gameId: string) => Promise<LobbySummary[]>
  joinLobby?: (gameId: string, target: LobbyTarget, handlers: LobbyHandlers) => Promise<LobbyHandle>
  getRoomInviteLink?: (matchId: string) => Promise<string>
  setRoomJoinable?: (matchId: string, joinable: boolean) => Promise<unknown>
  onRoomChange?: (room: ActiveGameRoom | null) => void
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
  let roomJoinable = false
  let reportRoom = () => {}
  let availabilityQueue: Promise<void> = Promise.resolve()
  // 채팅도 게임 하나당 하나.
  let chat: ChatHandle | null = null
  let chatTicket: object | null = null
  let chatSent: number[] = []
  // 로비도 게임 하나당 하나. 실시간 방(joinRoom)과 같이 열지 않는다(포털의 "참여 중인 방"이 하나라서).
  let lobby: LobbyHandle | null = null
  let lobbyTicket: object | null = null
  const now = options.now ?? (() => Date.now())

  function closeRoom() {
    const current = room
    room = null; roomTicket = null; roomJoinable = false
    reportRoom = () => {}
    options.onRoomChange?.(null)
    void current?.leave().catch(() => {})
  }

  function closeLobby() {
    const current = lobby, wasOpen = lobbyTicket !== null
    lobby = null; lobbyTicket = null
    if (wasOpen) options.onRoomChange?.(null)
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

  async function openRoom(client: string, code: string, create = false, title?: string): Promise<Reply> {
    if (!options.joinRoom) return failure('UNSUPPORTED', '이 플랫폼은 실시간 방을 지원하지 않습니다.')
    closeRoom()
    closeLobby()
    const ticket = {}
    roomTicket = ticket
    const live = () => roomTicket === ticket && client === activeClient && !disposed
    const participants = new Map<string, GuestUser>()
    const report = () => { if (live() && room?.matchId) options.onRoomChange?.({ gameId: options.gameId, code, matchId: room.matchId, joinable: roomJoinable, others: [...participants.values()] }) }
    let ready = false, authoritativeState = false, savedResult = false, lastRoomSignature = ''
    const earlyPresence: { joined: GuestUser[]; left: GuestUser[] }[] = []
    const apply = (joined: GuestUser[], left: GuestUser[]) => { for (const p of left) participants.delete(p.userId); for (const p of joined) participants.set(p.userId, p); report() }
    const handle = await options.joinRoom(options.gameId, code, {
      onData: (data, from) => {
        if (!live()) return
        if (options.gameId === 'yacht' && from.userId === 'server' && data && typeof data === 'object') {
          const packet = data as {type?: string;state?: {code:string;host:string;phase:string;rankingStatus:string;players:{userId:string;displayName:string;connected:boolean;forfeited:boolean;total:number;scores:Record<string,number>}[]}}
          const state = packet.state
          if (packet.type === 'state' && state?.code === code && Array.isArray(state.players) && state.players.length <= 4) {
            authoritativeState = true
            participants.clear()
            for (const p of state.players) if (p.userId !== options.user.userId && p.connected) participants.set(p.userId, {userId:p.userId,displayName:p.displayName})
            roomJoinable = state.phase === 'lobby' && state.host === options.user.userId && state.players.length < 4
            const signature = JSON.stringify([roomJoinable,[...participants.values()]])
            if (signature !== lastRoomSignature) {lastRoomSignature=signature;report()}
            const me = state.players.find(p => p.userId === options.user.userId)
            if (!savedResult && state.phase === 'finished' && state.rankingStatus === 'saved' && me && !me.forfeited && Object.keys(me.scores).length === 13 && Number.isInteger(me.total) && me.total >= 0 && me.total <= 375) {
              savedResult=true;options.onSaved?.(me.total)
            }
          }
        }
        emit(client, 'roomData', { data, from })
      },
      onPresence: (joined, left) => { if (live()) { if (ready) apply(joined, left); else earlyPresence.push({ joined, left }); emit(client, 'roomPresence', { joined, left }) } },
      onClose: () => {
        if (!live()) return
        room = null; roomTicket = null
        options.onRoomChange?.(null)
        emit(client, 'roomClosed', {})
      },
    }, title === undefined ? {create} : {create, title})
    // 기다리는 사이 게임이 다시 연결됐거나 다른 방을 열었으면 이 방은 바로 닫는다.
    if (!live()) { void handle.leave().catch(() => {}); return failure('DISCONNECTED', '방 연결이 취소되었습니다.') }
    room = handle
    reportRoom = report
    for (const p of authoritativeState ? [] : handle.others) participants.set(p.userId, p)
    ready = true
    for (const event of earlyPresence) apply(event.joined, event.left)
    report()
    return { ok: true, result: { code, others: handle.others } }
  }

  async function openLobby(client: string, target: LobbyTarget): Promise<Reply> {
    if (!options.joinLobby) return failure('UNSUPPORTED', '이 플랫폼은 로비를 지원하지 않습니다.')
    closeLobby()
    closeRoom()
    const ticket = {}
    lobbyTicket = ticket
    const live = () => lobbyTicket === ticket && client === activeClient && !disposed
    const report = (s: LobbyState) => {
      if (!live()) return
      const me = options.user.userId
      options.onRoomChange?.({ gameId: options.gameId, code: s.code, matchId: s.id, max: s.max, joinable: s.host === me && !s.started && s.players.length < s.max,
        others: s.players.filter(p => p.userId !== me).map(p => ({ userId: p.userId, displayName: p.displayName })) })
    }
    const handle = await options.joinLobby(options.gameId, target, {
      onState: s => { if (live()) { report(s); emit(client, 'lobbyState', s) } },
      onStart: info => { if (live()) emit(client, 'lobbyStart', info) },
      onData: (data, from) => { if (live()) emit(client, 'lobbyData', { data, from }) },
      onClose: () => {
        if (!live()) return
        lobby = null; lobbyTicket = null
        options.onRoomChange?.(null)
        emit(client, 'lobbyClosed', {})
      },
    })
    if (!live()) { void handle.leave().catch(() => {}); return failure('DISCONNECTED', '방 연결이 취소되었습니다.') }
    lobby = handle
    report(handle.state)
    return { ok: true, result: { state: handle.state } }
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
      closeLobby()
      closeChat()
    }
    if (data.clientId !== activeClient) return
    const client = activeClient
    const payload = data.payload
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return
    if ((data.method === 'submitScore' && typeof payload.score !== 'number') || (data.method === 'getTop' && typeof payload.limit !== 'number') || (data.method === 'joinRoom' && typeof payload.code !== 'string') || (data.method === 'chatJoin' && typeof payload.key !== 'string') || (data.method === 'chatSend' && typeof payload.text !== 'string')) return
    const roomText = data.method === 'roomSend' || data.method === 'lobbySend' ? encodeRoomData(payload.data) : null
    const fingerprint = JSON.stringify([data.method, data.method === 'lobbySend' ? roomText : data.method.startsWith('lobby') ? payload : data.method === 'submitScore' ? payload.score : data.method === 'getTop' ? payload.limit : data.method === 'joinRoom' ? [payload.code, payload.create] : data.method === 'chatJoin' ? payload.key : data.method === 'chatSend' ? payload.text : data.method === 'roomSetJoinable' ? payload.joinable : roomText])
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
          if (payload.create !== undefined && typeof payload.create !== 'boolean') return invalid('방 생성 옵션이 올바르지 않습니다.')
          if (payload.create && options.gameId !== 'yacht') return failure('UNSUPPORTED', '이 게임은 명시적인 방 생성을 지원하지 않습니다.')
          let title: string | undefined
          if (payload.title !== undefined) {
            if (typeof payload.title !== 'string' || payload.create !== true) return invalid('방 제목은 방을 만들 때만 정할 수 있습니다.')
            const name = payload.title.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
            if (name.length > 40) return invalid('방 제목은 40자 이하입니다.')
            title = name || undefined
          }
          return await openRoom(client!, payload.code, payload.create === true, title)
        }
        if (data.method === 'roomGetInviteLink') {
          if (!room?.matchId || !options.getRoomInviteLink) return failure('NO_ROOM', '초대할 수 있는 방이 없습니다.')
          const ticket = roomTicket
          const url = await options.getRoomInviteLink(room.matchId)
          if (disposed || roomTicket !== ticket) return failure('DISCONNECTED', '방 연결이 종료되었습니다.')
          return { ok: true, result: { url } }
        }
        if (data.method === 'roomSetJoinable') {
          if (options.gameId === 'yacht') return failure('UNSUPPORTED', '입장 가능 상태는 게임 서버가 관리합니다.')
          if (typeof payload.joinable !== 'boolean') return invalid('방 입장 가능 여부를 확인해 주세요.')
          if (!room?.matchId || !options.setRoomJoinable) return failure('NO_ROOM', '참여 중인 방이 없습니다.')
          const ticket = roomTicket, matchId = room.matchId
          const operation = availabilityQueue.catch(() => {}).then(async () => {
            if (roomTicket !== ticket || disposed) return
            await options.setRoomJoinable!(matchId, payload.joinable)
            if (roomTicket === ticket && !disposed) { roomJoinable = payload.joinable; reportRoom() }
          })
          availabilityQueue = operation
          await operation
          return { ok: true, result: { updated: true } }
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
        if (data.method === 'lobbyList') {
          if (!options.listLobbies) return failure('UNSUPPORTED', '이 플랫폼은 로비를 지원하지 않습니다.')
          return { ok: true, result: { rooms: await options.listLobbies(options.gameId) } }
        }
        if (data.method === 'lobbyCreate') {
          const { title, max, teams, teamsMustBeFilled } = payload
          const name = typeof title === 'string' ? cleanChat(title) : null
          if (name === null || name.length > 40) return invalid('방 제목은 공백을 뺀 1~40자입니다.')
          if (!Number.isInteger(max) || max < 2 || max > 8) return invalid('정원은 2~8명입니다.')
          if (teams !== 0 && (!Number.isInteger(teams) || teams < 2 || teams > 4 || teams > max)) return invalid('팀 수는 0(팀 없음) 또는 2~4이고 정원보다 많을 수 없습니다.')
          if (teamsMustBeFilled !== undefined && typeof teamsMustBeFilled !== 'boolean') return invalid('teamsMustBeFilled는 boolean이어야 합니다.')
          return await openLobby(client!, { create: { title: name, max, teams, teamsMustBeFilled: teamsMustBeFilled !== false } })
        }
        if (data.method === 'lobbyJoin') {
          if (typeof payload.code === 'string') {
            if (!LOBBY_CODE.test(payload.code)) return invalid('방 코드는 영문 대문자·숫자 6자입니다.')
            return await openLobby(client!, { code: payload.code })
          }
          if (typeof payload.id !== 'string' || !payload.id || payload.id.length > 128) return invalid('방 ID를 확인해 주세요.')
          return await openLobby(client!, { id: payload.id })
        }
        if (data.method === 'lobbyLeave') {
          closeLobby()
          return { ok: true, result: { left: true } }
        }
        if (data.method.startsWith('lobby')) {
          if (!lobby) return failure('NO_ROOM', '참여 중인 방이 없습니다.')
          if (data.method === 'lobbyReady') {
            if (typeof payload.ready !== 'boolean') return invalid('준비 여부는 boolean이어야 합니다.')
            await lobby.setReady(payload.ready)
          } else if (data.method === 'lobbyTeam') {
            if (!Number.isInteger(payload.team) || payload.team < 0 || payload.team >= lobby.state.teams) return invalid('팀 번호를 확인해 주세요.')
            await lobby.setTeam(payload.team)
          } else if (data.method === 'lobbyStart') await lobby.start()
          else if (data.method === 'lobbyReopen') await lobby.reopen()
          else {
            if (roomText === null) return invalid(`방 메시지는 ${MAX_ROOM_MESSAGE}자 이하의 JSON 객체여야 합니다.`)
            await lobby.send(JSON.parse(roomText))
          }
          return { ok: true, result: { sent: true } }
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
      } catch (error) {
        if (error instanceof LobbyError) return failure(error.code, error.message)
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
    closeLobby()
    closeChat()
    options.host.removeEventListener('message', receive)
  }
}
