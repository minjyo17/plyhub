import type { Client, Session } from '@heroiclabs/nakama-js'
import type { GuestUser } from './playhub'

// infra/nakama/src/lobby.ts의 LOBBY_OP와 같은 값.
export const LOBBY_OP = { STATE: 1, READY: 2, TEAM: 3, START: 4, REOPEN: 5, GAME: 6, REPLACED: 7 } as const
export type LobbyPlayer = GuestUser & { team: number | null; ready: boolean }
export type LobbyState = { id: string; code: string; title: string; host: string; max: number; teams: number; teamsMustBeFilled: boolean; started: boolean; players: LobbyPlayer[] }
export type LobbySummary = { id: string; code: string; title: string; host: string; players: number; max: number; teams: number; open: boolean }
export type LobbyOptions = { title: string; max: number; teams: number; teamsMustBeFilled?: boolean }
export type LobbyTarget = { create: LobbyOptions } | { id: string } | { code: string }
export type StartInfo = { seed: number; order: string[] }
export type LobbyHandlers = {
  onState: (state: LobbyState) => void
  onStart: (info: StartInfo) => void
  onData: (data: unknown, from: GuestUser) => void
  onClose: () => void
}
export type LobbyHandle = {
  readonly state: LobbyState
  setReady: (ready: boolean) => Promise<void>
  setTeam: (team: number) => Promise<void>
  start: () => Promise<void>
  reopen: () => Promise<void>
  send: (data: unknown) => Promise<void>
  leave: () => Promise<void>
}
const MESSAGES: Record<string, string> = {
  NO_ROOM: '방을 찾지 못했어요. 이미 끝난 방일 수 있어요.',
  ROOM_FULL: '방이 꽉 찼어요.',
  ROOM_STARTED: '이미 시작한 방이에요.',
  NOT_HOST: '방장만 할 수 있어요.',
  NOT_READY: '아직 시작할 수 없어요.',
  RATE_LIMITED: '방을 너무 빨리 만들고 있어요. 잠시 후 다시 시도해 주세요.',
  INVALID_ARGUMENT: '방 정보를 확인해 주세요.',
}
// 게임에 그대로 넘겨도 되는 오류. code는 SDK 오류 code가 된다.
export class LobbyError extends Error {
  code: string
  constructor(code: string, message = MESSAGES[code] || '방 요청을 처리하지 못했어요.') { super(message); this.code = code; this.name = 'LobbyError' }
}

/** 서버(lobby.ts)와 같은 시작 조건. 서버가 다시 확인하므로 여기서는 빨리 알려 주는 용도. */
export function lobbyStartProblem(s: LobbyState): string | null {
  if (s.players.length < 2) return '2명 이상 모여야 시작할 수 있어요.'
  if (s.players.some(p => !p.ready)) return '모두 준비해야 시작할 수 있어요.'
  if (s.teamsMustBeFilled) for (let t = 0; t < s.teams; t++) if (!s.players.some(p => p.team === t)) return '팀마다 1명 이상 있어야 해요.'
  return null
}

async function rpc<T>(client: Client, session: Session, payload: Record<string, unknown>): Promise<T> {
  let response
  try { response = await client.rpc(session, 'playhub_lobby', payload) }
  catch (error) {
    // 서버는 message에 오류 code(NO_ROOM 등)를 넣는다. 그 밖의 서버 내용은 게임에 넘기지 않는다.
    if (error instanceof Response) { const data = await error.json().catch(() => null); if (typeof data?.message === 'string' && MESSAGES[data.message]) throw new LobbyError(data.message) }
    throw error
  }
  return (typeof response.payload === 'string' ? JSON.parse(response.payload) : response.payload) as T
}

export async function listLobbies(client: Client, session: Session, gameId: string): Promise<LobbySummary[]> {
  return (await rpc<{ rooms: LobbySummary[] }>(client, session, { action: 'list', gameId })).rooms
}

/** Portal-owned socket: the game never receives the Nakama session or server key. */
export async function openLobby(options: {
  client: Client; session: Session; secure: boolean; gameId: string; target: LobbyTarget; handlers: LobbyHandlers
  assertCurrent: () => void; registerClose: (close: () => void) => () => void
}): Promise<LobbyHandle> {
  const { client, session, gameId, target, handlers, assertCurrent } = options
  const me = session.user_id!
  const found = 'create' in target
    ? await rpc<{ id: string }>(client, session, { action: 'create', gameId, ...target.create })
    : await rpc<{ id: string }>(client, session, { action: 'find', gameId, ...target })
  assertCurrent()
  const socket = client.createSocket(options.secure, false)
  let closed = false, state: LobbyState | null = null, gotState = () => {}
  const close = () => { if (closed) return; closed = true; unregister(); socket.disconnect(false); handlers.onClose() }
  const unregister = options.registerClose(close)
  const live = () => { if (closed) return false; try { assertCurrent(); return true } catch { close(); return false } }
  socket.ondisconnect = close
  // 상태는 입장 응답보다 먼저 올 수 있어서 입장 전에 받는다.
  socket.onmatchdata = event => {
    if (!live() || event.match_id !== found.id) return
    let data: unknown
    try { data = JSON.parse(new TextDecoder().decode(event.data)) } catch { return }
    if (event.op_code === LOBBY_OP.GAME) {
      // 보낸 사람 userId는 서버가 소켓에서 붙인다(게임이 보낸 from은 쓰지 않는다).
      // 이름은 서버 상태에서 찾는다: Nakama 3.37은 중계한 presence의 username에 session ID를 넣는다.
      const sender = event.presence && state?.started && event.presence.user_id !== me ? state.players.find(p => p.userId === event.presence!.user_id) : undefined
      if (sender) handlers.onData(data, { userId: sender.userId, displayName: sender.displayName })
    } else if (event.presence) return // 상태·시작은 서버만 보낸다.
    else if (event.op_code === LOBBY_OP.STATE) {
      state = data as LobbyState
      handlers.onState(state); gotState()
    } else if (event.op_code === LOBBY_OP.START) handlers.onStart(data as StartInfo)
    // 같은 계정이 다른 탭에서 들어와 이 소켓을 대신했다.
    else if (event.op_code === LOBBY_OP.REPLACED) close()
  }
  const command = async (op: number, body: object = {}) => {
    if (!live()) throw new LobbyError('NO_ROOM', '방 연결이 종료되었습니다.')
    await socket.sendMatchState(found.id, op, new TextEncoder().encode(JSON.stringify(body)))
  }
  try {
    await socket.connect(session, false)
    assertCurrent(); if (closed) throw new LobbyError('NO_ROOM', '방 연결이 종료되었습니다.')
    try { await socket.joinMatch(found.id) }
    catch (error) {
      const message = (error as { message?: unknown })?.message
      throw new LobbyError(message === 'ROOM_FULL' || message === 'ROOM_STARTED' ? message : 'NO_ROOM')
    }
    assertCurrent()
    if (!state) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new LobbyError('NO_ROOM', '방 상태를 받지 못했어요.')), 5000)
      gotState = () => { clearTimeout(timer); resolve() }
    })
    gotState = () => {}
    return {
      get state() { return state! },
      setReady: async ready => { if (state!.started) throw new LobbyError('ROOM_STARTED'); await command(LOBBY_OP.READY, { ready }) },
      setTeam: async team => { if (state!.started) throw new LobbyError('ROOM_STARTED'); await command(LOBBY_OP.TEAM, { team }) },
      async start() {
        if (state!.host !== me) throw new LobbyError('NOT_HOST', '방장만 시작할 수 있어요.')
        if (state!.started) throw new LobbyError('ROOM_STARTED')
        const problem = lobbyStartProblem(state!)
        if (problem) throw new LobbyError('NOT_READY', problem)
        await command(LOBBY_OP.START)
      },
      async reopen() {
        if (state!.host !== me) throw new LobbyError('NOT_HOST', '방장만 대기실을 다시 열 수 있어요.')
        await command(LOBBY_OP.REOPEN)
      },
      async send(data) {
        if (!state!.started) throw new LobbyError('NOT_READY', '게임이 시작된 뒤에 보낼 수 있어요.')
        await command(LOBBY_OP.GAME, data as object)
      },
      async leave() { close() },
    }
  } catch (error) { close(); throw error }
}
