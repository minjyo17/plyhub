import { openDirectConnection, type DirectConversation } from './direct-chat.ts'
import { openYachtRoom } from './yacht-room.ts'
import { listLobbies, openLobby, type LobbyHandlers, type LobbyTarget } from './lobby.ts'
import { Client, type LeaderboardRecord, type Presence, Session } from '@heroiclabs/nakama-js'
import { openPortalPresence, type PresenceHandlers, type PublicPlayer } from './presence.ts'
import { createInvitesApi, InviteError } from './invites.ts'
import { createFriendsApi, FriendsError } from './friends.ts'
import type { SessionPersistence } from './session-store.ts'
// 욕설 목록은 게임 SDK와 한곳에서 관리한다(게임도 강아지 이름 등에 같은 함수를 쓴다).
import { filterProfanity } from '../../packages/game-sdk/index.js'

export type GuestUser = { userId: string; displayName: string }
export type PlayHubUser = GuestUser & { profileName: string; googleLinked: boolean; authMethod: 'device' | 'google' }
export type RankEntry = GuestUser & { rank: number; score: number }
export type Ranking = { records: RankEntry[]; myRecord: RankEntry | null }
export type ConnectionOptions = { url: string; serverKey: string }
// 실시간 방(relay match). 같은 게임에서 같은 코드로 들어오면 같은 방이 된다.
export type RoomHandlers = {
  onData: (data: unknown, from: GuestUser) => void
  onPresence: (joined: GuestUser[], left: GuestUser[]) => void
  onClose: () => void
}
export type RoomHandle = { matchId?: string; others: GuestUser[]; send: (data: unknown) => Promise<void>; leave: () => Promise<void> }
export const ROOM_CODE = /^[A-Z0-9]{4,12}$/
export const MAX_ROOM_MESSAGE = 4096
// 채팅. 같은 게임에서 같은 키로 들어온 사람끼리 같은 채널이 된다. 키는 보통 방 코드나 방 ID.
export type ChatMessage = { id: string; text: string; from: GuestUser; at: number }
export type ChatHandlers = { onMessage: (message: ChatMessage) => void; onClose: () => void }
export type ChatHandle = { history: ChatMessage[]; send: (text: string) => Promise<void>; leave: () => Promise<void> }
export const CHAT_KEY = /^[A-Za-z0-9._-]{1,40}$/
export const MAX_CHAT_TEXT = 200
export const CHAT_HISTORY = 30
// 앞뒤 공백을 뺀 1~200자. 줄바꿈·제어문자는 공백 하나로 바꾼다.
export function cleanChatText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  return text && text.length <= MAX_CHAT_TEXT ? text : null
}
// 보내고 보여 줄 채팅 글: 정리 → 욕설은 음식 이름으로 → 200자 안으로.
export function safeChatText(value: unknown): string | null {
  const text = cleanChatText(value)
  if (text === null) return null
  return Array.from(filterProfanity(text)).slice(0, MAX_CHAT_TEXT).join('').trim() || null
}
// 채팅에 보일 이름. 게스트 기본 이름(guest_7bfe306c…)은 "게스트 7bfe"로 줄이고, 욕설은 가린다.
export function chatName(username: string | undefined, userId: string): string {
  const guest = /^guest_([0-9a-f]{4})[0-9a-f]*$/i.exec(username || '')?.[1]
  if (guest) return `게스트 ${guest.toLowerCase()}`
  if (!username) return `게스트 ${userId.replace(/-/g, '').slice(0, 4)}`
  return filterProfanity(username)
}
type GuestStorage = Pick<Storage, 'getItem' | 'setItem'>

const LEADERBOARDS: Record<string, string> = {
  'test-game': 'playhub-test',
  snake: 'playhub-snake',
  'cosmic-merge': 'playhub-cosmic-merge',
  mungtari: 'playhub-mungtari',
  yacht: 'playhub-yacht',
  'bath-dodge': 'playhub-bath-dodge',
  'block-drop': 'playhub-block-drop',
}
export const MAX_SCORE = 1_000_000_000

export const MAX_NICKNAME_LENGTH = 12

export function validateNickname(value: string): string {
  const nickname = value.trim().normalize('NFC')
  if (!/^[a-zA-Z0-9_가-힣]{2,12}$/.test(nickname)) {
    throw new AuthError('INVALID_NICKNAME', '닉네임은 한글, 영문, 숫자, 밑줄(_)로 2~12자 입력해 주세요.')
  }
  // 욕설은 음식 이름으로 바꿔서 저장한다. 바꾼 뒤에도 12자 규칙을 지킨다.
  return Array.from(filterProfanity(nickname)).slice(0, MAX_NICKNAME_LENGTH).join('')
}

export function validateScore(score: number) {
  if (!Number.isSafeInteger(score) || score < 0 || score > MAX_SCORE) {
    throw new Error('0부터 1,000,000,000까지의 정수를 입력해 주세요.')
  }
}

export function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  if ('status' in error && typeof error.status === 'number') return error.status
  if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
}

export function describeError(error: unknown): string {
  if (error instanceof GuestStorageError || error instanceof AuthError || error instanceof FriendsError || error instanceof InviteError) return error.message
  const status = statusOf(error)
  if (status === 401) return '로그인이 만료됐습니다. 다시 로그인해 주세요.'
  if (status === 403) return '요청 권한이 없습니다. 계정과 서버 설정을 확인해 주세요.'
  if (status === 404) return '리더보드를 찾을 수 없습니다. 백엔드 초기화 상태를 확인해 주세요.'
  if (status === 429) return '요청이 많습니다. 잠시 후 다시 시도해 주세요.'
  return '서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.'
}

class GuestStorageError extends Error {}
export class AuthError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code; this.name = 'AuthError' }
}
export function describeGoogleError(error: unknown): string {
  if (error instanceof AuthError) return error.message
  if (statusOf(error) === 409) return '이미 다른 PlayHub 계정에 연결된 Google 계정입니다. 현재 게스트와 기록은 유지됩니다.'
  if (statusOf(error) === 401) return 'Google 인증을 확인하지 못했습니다. Google 버튼에서 다시 인증해 주세요.'
  if (statusOf(error) === 400) return 'Google 인증 설정을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.'
  return describeError(error)
}

function mapRecord(record: LeaderboardRecord): RankEntry {
  if (!record.owner_id || !Number.isSafeInteger(record.score) || !record.rank || record.rank < 1) {
    throw new Error('Invalid leaderboard record')
  }
  return {
    userId: record.owner_id,
    displayName: record.username || `guest_${record.owner_id.slice(0, 8)}`,
    rank: record.rank,
    score: record.score!,
  }
}

function toPlayer(presence: Presence): GuestUser {
  return { userId: presence.user_id, displayName: presence.username || `guest_${presence.user_id.slice(0, 8)}` }
}

// One SDK per portal identity, with optional persistence scoped to the current tab.
export function createPlayHubSdk(options: ConnectionOptions, storage: GuestStorage, onSessionExpired?: () => void, persistence?: SessionPersistence) {
  const url = new URL(options.url)
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('Nakama URL must be an HTTP(S) origin')
  }
  const client = new Client(options.serverKey, url.hostname, url.port || (url.protocol === 'https:' ? '443' : '80'), url.protocol === 'https:', 10000, false)
  const storageKey = `playhub.guest.v1:${url.origin}`
  let session: Session | null = null
  let deviceId: string | null = null
  let method: 'device' | 'google' = 'device'
  let revision = 0
  let disposed = false
  let renewing: Promise<Session> | null = null
  let restoring = false
  const rooms = new Set<() => void>()
  function closeRooms() {
    for (const close of [...rooms]) { try { close() } catch { /* Closing one room must not block logout. */ } }
    rooms.clear()
  }
  function clearSaved() { persistence?.clear() }
  function persist() {
    if (!session) return
    try { persistence?.write({ token: session.token, refreshToken: session.refresh_token || '', authMethod: method }) }
    catch { throw new AuthError('SESSION_STORAGE_FAILED', '로그인 정보를 저장하지 못했습니다. 브라우저 저장소를 허용한 뒤 다시 로그인해 주세요.') }
  }

  function current(expected: number) {
    if (disposed || expected !== revision || (persistence && !persistence.isCurrent())) throw new AuthError('STALE_SESSION', '로그인 상태가 변경됐습니다. 다시 시도해 주세요.')
  }
  function expired(): never {
    session = null; revision++; closeRooms()
    clearSaved()
    onSessionExpired?.()
    throw new AuthError('SESSION_EXPIRED', '로그인이 만료됐습니다. 다시 로그인해 주세요.')
  }
  function readDevice() {
    try {
      const id = storage.getItem(storageKey)
      if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid guest ID')
      return id
    } catch { throw new GuestStorageError('게스트 정보를 읽지 못했습니다. 브라우저의 사이트 저장소 설정을 확인해 주세요.') }
  }
  function getDevice() {
    if (deviceId) return deviceId
    deviceId = readDevice()
    if (!deviceId) {
      const id = crypto.randomUUID()
      try { storage.setItem(storageKey, id) } catch { throw new GuestStorageError('게스트 정보를 저장하지 못했습니다. 사이트 저장소를 허용한 뒤 다시 시도해 주세요.') }
      deviceId = id
    }
    return deviceId
  }
  async function profile(active: Session, authMethod: 'device' | 'google'): Promise<PlayHubUser> {
    const expected = revision
    const account = await client.getAccount(active)
    current(expected)
    if (!active.user_id || account.user?.id !== active.user_id) throw new AuthError('ACCOUNT_MISMATCH', '계정 정보를 확인하지 못했습니다. 다시 로그인해 주세요.')
    const displayName = account.user.username || active.username || '플레이어'
    // Legacy device accounts are renamed by GetAccount on the server. Refresh
    // the token once so subsequent sockets/chat also use the persisted name.
    if (/^guest_[0-9a-f]{16}$/i.test(active.username || '') && active.username !== displayName && active.refresh_token) {
      const refreshed = await client.sessionRefresh(active)
      current(expected)
      if (refreshed.user_id !== active.user_id) throw new AuthError('ACCOUNT_MISMATCH', '계정 정보를 확인하지 못했습니다.')
      Object.assign(active, refreshed, { username: displayName })
      if (session === active && !restoring) persist()
    }
    // Account name is for the portal header; games and rankings keep the public username.
    const profileName = account.user.display_name?.trim() || displayName
    return { userId: active.user_id, displayName, profileName, googleLinked: Boolean(account.user.google_id), authMethod }
  }
  async function authenticateDevice(create: boolean, expected: number) {
    current(expected)
    const hadSession = Boolean(session)
    const id = getDevice()
    const next = await client.authenticateDevice(id, create, `guest_${id.replaceAll('-', '').slice(0, 16)}`)
    try { current(expected) }
    catch (error) {
      try { await client.sessionLogout(next, next.token, next.refresh_token || '') } catch { /* No credential logging. */ }
      throw error
    }
    if (session?.user_id && next.user_id !== session.user_id) return expired()
    session = next
    if (hadSession && !restoring) persist()
    return next
  }
  async function renew(expected: number, rejected?: Session): Promise<Session> {
    current(expected)
    if (!session) return expired()
    // A concurrent request may already have refreshed this session.
    if (rejected && rejected !== session) return session
    if (renewing) return renewing
    renewing = (async () => {
      const old = session!
      const expectedUserId = old.user_id
      if (old.refresh_token && !old.isrefreshexpired(Date.now() / 1000 + 60)) {
        try {
          const next = await client.sessionRefresh(old)
          current(expected)
          if (next.user_id !== expectedUserId) return expired()
          session = next
          if (!restoring) persist()
          return next
        } catch (error) {
          current(expected)
          if (statusOf(error) !== 401) throw error
        }
      }
      // Never use a device belonging to a different guest after a Google session expires.
      if (method === 'google' || restoring) return expired()
      return authenticateDevice(false, expected)
    })()
    try { return await renewing } finally { renewing = null }
  }
  async function authenticated<T>(request: (active: Session) => Promise<T>): Promise<T> {
    const expected = revision
    current(expected)
    if (!session) throw new AuthError('LOGIN_REQUIRED', '먼저 로그인해 주세요.')
    const active = session.isexpired(Date.now() / 1000 + 60) ? await renew(expected) : session
    current(expected)
    try {
      const result = await request(active)
      current(expected)
      return result
    } catch (error) {
      current(expected)
      if (statusOf(error) !== 401) throw error
      // Retry exactly once for a rejected session, never for ambiguous network writes.
      const retrySession = method === 'device' && !restoring ? await authenticateDevice(false, expected) : await renew(expected, active)
      current(expected)
      try {
        const result = await request(retrySession)
        current(expected)
        return result
      } catch (retryError) {
        current(expected)
        if ((method === 'google' || restoring) && statusOf(retryError) === 401) return expired()
        throw retryError
      }
    }
  }
  function leaderboardFor(gameId: string) {
    const id = LEADERBOARDS[gameId]
    if (!id) throw new Error('Unknown game')
    return id
  }
  return {
    ...createFriendsApi(client, authenticated),
    async listDirectChats(): Promise<DirectConversation[]> {
      return authenticated(async active => {
        const result = await client.rpc(active, 'playhub_direct_chats', { action: 'list' })
        const data = result.payload as { conversations?: DirectConversation[] }
        return (data.conversations || []).map(item => ({ ...item, displayName: chatName(item.displayName, item.userId), last: { ...item.last, text: safeChatText(item.last.text) || '메시지' } }))
      })
    },
    async readDirectChat(peerId: string, messageId: string) {
      return authenticated(active => client.rpc(active, 'playhub_direct_chats', { action: 'read', peerId, messageId }))
    },
    async connectDirectChats(handlers: { onInbox: () => void; onClose: () => void }) {
      const expected = revision
      const active = await authenticated(async active => active)
      current(expected)
      return openDirectConnection({ client, active, secure: url.protocol === 'https:', guard: () => current(expected),
        register: close => { rooms.add(close); return () => { rooms.delete(close) } }, ...handlers })
    },
    ...createInvitesApi(client, authenticated),
    async connectPresence(handlers: PresenceHandlers) {
      const expected = revision
      const active = await authenticated(async active => active)
      current(expected)
      return openPortalPresence(client, url.protocol === 'https:', active, () => current(expected), close => {
        rooms.add(close)
        return () => { rooms.delete(close) }
      }, handlers)
    },
    async getPublicPlayers(ids: string[]): Promise<PublicPlayer[]> {
      const unique = [...new Set(ids)]
      if (unique.length > 100 || unique.some(id => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error('Invalid player IDs')
      if (!unique.length) return []
      return authenticated(async active => {
        const result = await client.getUsers(active, unique)
        return (result.users || []).flatMap(player => player.id ? [{
          userId: player.id, displayName: player.username || '플레이어', googleLinked: Boolean(player.google_id),
        }] : [])
      })
    },
    hasGuest: () => Boolean(readDevice()),
    async restoreSession(): Promise<PlayHubUser | null> {
      current(revision)
      if (session) throw new AuthError('ALREADY_SIGNED_IN', '이미 로그인되어 있습니다.')
      let saved
      try { saved = persistence?.read() }
      catch { throw new AuthError('SESSION_INVALID', '저장된 로그인 정보를 읽지 못했습니다. 다시 로그인해 주세요.') }
      if (!saved) return null
      try {
        session = Session.restore(saved.token, saved.refreshToken)
        if (!session.user_id || !Number.isFinite(session.expires_at) ||
          (saved.refreshToken && !Number.isFinite(session.refresh_expires_at))) throw new Error('Invalid session')
      } catch {
        session = null; clearSaved()
        throw new AuthError('SESSION_INVALID', '저장된 로그인 정보가 유효하지 않습니다. 다시 로그인해 주세요.')
      }
      const expected = revision
      method = saved.authMethod; restoring = true
      try {
        // Decoding a JWT is not verification: confirm the account with Nakama before displaying it.
        const player = await authenticated(active => profile(active, method))
        current(expected)
        if (method === 'google' && !player.googleLinked) throw new AuthError('ACCOUNT_MISMATCH', 'Google 계정 연결을 확인하지 못했습니다. 다시 로그인해 주세요.')
        persist()
        return player
      } catch (error) {
        session = null
        // Preserve the saved session on temporary network/server failure so reload can retry.
        if (error instanceof AuthError || statusOf(error) === 401 || statusOf(error) === 403) clearSaved()
        throw error
      } finally { restoring = false }
    },
    async loginGuest(): Promise<PlayHubUser> {
      current(revision)
      if (session) throw new AuthError('ALREADY_SIGNED_IN', '다른 계정으로 시작하려면 먼저 로그아웃해 주세요.')
      const expected = revision
      const active = await authenticateDevice(true, expected)
      try {
        const player = await profile(active, 'device')
        current(expected); method = 'device'; persist()
        return player
      } catch (error) {
        if (expected === revision) { session = null; clearSaved() }
        try { await client.sessionLogout(active, active.token, active.refresh_token || '') } catch { /* No credential logging. */ }
        throw error
      }
    },
    async loginGoogle(credential: string): Promise<PlayHubUser> {
      current(revision)
      if (session) throw new AuthError('LINK_REQUIRED', '현재 게스트의 기록을 유지하려면 Google 계정 연결을 사용해 주세요.')
      const expected = revision
      const candidate = await client.authenticateGoogle(credential, true)
      try {
        current(expected)
        const player = await profile(candidate, 'google')
        current(expected)
        if (!player.googleLinked) throw new AuthError('GOOGLE_NOT_LINKED', 'Google 계정 연결을 확인하지 못했습니다.')
        session = candidate; method = 'google'; persist()
        return player
      } catch (error) {
        if (expected === revision) { session = null; clearSaved() }
        // Authentication may have succeeded before the view was disposed. Close that session too.
        try { await client.sessionLogout(candidate, candidate.token, candidate.refresh_token || '') } catch { /* No credential logging. */ }
        throw error
      }
    },
    async linkGoogle(credential: string): Promise<PlayHubUser> {
      // A link is a write: resolve/refresh the session first, then send it exactly once.
      const expected = revision
      const { active, before } = await authenticated(async active => ({ active, before: await profile(active, method) }))
      current(expected)
      if (before.googleLinked) throw new AuthError('ALREADY_LINKED', '이 PlayHub 계정에는 이미 Google 계정이 연결되어 있습니다.')
      try { await client.linkGoogle(active, { token: credential }) }
      catch (error) {
        current(expected)
        if (statusOf(error) === 409) throw new AuthError('GOOGLE_CONFLICT', describeGoogleError(error))
        throw new AuthError('GOOGLE_LINK_FAILED', 'Google 연결을 완료했는지 확인하지 못했습니다. 현재 계정은 유지됩니다. 다시 로그인해 연결 상태를 확인해 주세요.')
      }
      current(expected)
      // Reading profile may refresh authentication, but must never resend linkGoogle.
      const after = await authenticated(active => profile(active, method))
      if (!after.googleLinked || after.userId !== before.userId) throw new AuthError('GOOGLE_LINK_UNCONFIRMED', '계정 연결 결과를 확인하지 못했습니다. 다시 로그인해 확인해 주세요.')
      return after
    },
    async getProfile(): Promise<PlayHubUser> {
      return authenticated(active => profile(active, method))
    },
    async updateNickname(value: string): Promise<PlayHubUser> {
      const nickname = validateNickname(value)
      try { await authenticated(active => client.updateAccount(active, { username: nickname })) }
      catch (error) {
        let taken = statusOf(error) === 409
        // Nakama 3.37 wraps the username uniqueness error in HTTP 400 / code 3.
        if (statusOf(error) === 400 && error instanceof Response) {
          try {
            const body = await error.clone().json()
            taken = typeof body.message === 'string' && body.message.includes('Username is already in use.')
          } catch { /* Fall through to the generic validation message. */ }
        }
        if (taken) throw new AuthError('NICKNAME_TAKEN', '이미 사용 중인 닉네임입니다. 다른 이름을 입력해 주세요.')
        if (statusOf(error) === 400) throw new AuthError('INVALID_NICKNAME', '닉네임은 한글, 영문, 숫자, 밑줄(_)로 2~12자 입력해 주세요.')
        throw error
      }
      // Only a confirmed account response updates the portal. Never rewrite scores on rename.
      try {
        const player = await authenticated(active => profile(active, method))
        if (player.displayName !== nickname) throw new Error('Nickname mismatch')
        return player
      } catch (error) {
        if (error instanceof AuthError) throw error
        throw new AuthError('PROFILE_UNCONFIRMED', '저장 결과를 확인하지 못했습니다. 프로필을 다시 불러와 확인해 주세요.')
      }
    },
    async logout(): Promise<void> {
      const old = session
      disposed = true; revision++; session = null; closeRooms()
      try { clearSaved() }
      finally { if (old) await client.sessionLogout(old, old.token, old.refresh_token || '') }
    },
    dispose() { disposed = true; revision++; session = null; closeRooms() },
    async submitScore(gameId: string, score: number): Promise<void> {
      if (gameId === 'yacht') throw new Error('행운의 주사위 기록은 게임 서버가 저장합니다.')
      validateScore(score)
      const leaderboardId = leaderboardFor(gameId)
      await authenticated(active => client.writeLeaderboardRecord(active, leaderboardId, { score: String(score) }))
    },
    // Each room socket belongs to this exact portal identity and closes with it.
    async joinRoom(gameId: string, code: string, handlers: RoomHandlers, existingMatchId?: string, create = false, title?: string): Promise<RoomHandle> {
      if (gameId === 'yacht') {
        const expected = revision
        const active = await authenticated(async active => active)
        current(expected)
        return openYachtRoom({client,session:active,secure:url.protocol === 'https:',code,create,title,expectedMatchId:existingMatchId,handlers,assertCurrent:()=>current(expected),registerClose:(close)=>{rooms.add(close);return()=>rooms.delete(close)}})
      }
      leaderboardFor(gameId)
      if (!ROOM_CODE.test(code)) throw new Error('Invalid room code')
      const expected = revision
      const active = await authenticated(async active => active)
      current(expected)
      const socket = client.createSocket(url.protocol === 'https:', false)
      let closed = false
      const close = () => {
        if (closed) return
        closed = true; rooms.delete(close)
        try { socket.disconnect(false) } finally { handlers.onClose() }
      }
      const live = () => {
        if (closed) return false
        try { current(expected); return true } catch { close(); return false }
      }
      rooms.add(close)
      socket.ondisconnect = close
      try {
        await socket.connect(active, false)
        // Disconnect again if a pending connect completed after logout.
        current(expected)
        if (closed) throw new Error('Room closed')
        const match = existingMatchId ? await socket.joinMatch(existingMatchId) : await socket.createMatch(`${gameId}:${code}`)
        current(expected)
        if (closed) throw new Error('Room closed')
        const self = match.self.session_id
        const others = (list?: Presence[]) => (list || []).filter(p => p.session_id !== self).map(toPlayer)
        socket.onmatchdata = event => {
          if (!live() || event.match_id !== match.match_id || !event.presence || event.presence.session_id === self) return
          let data: unknown
          try { data = JSON.parse(new TextDecoder().decode(event.data)) } catch { return }
          handlers.onData(data, toPlayer(event.presence))
        }
        socket.onmatchpresence = event => {
          if (!live() || event.match_id !== match.match_id) return
          const joined = others(event.joins), left = others(event.leaves)
          if (joined.length || left.length) handlers.onPresence(joined, left)
        }
        return {
          matchId: match.match_id,
          others: others(match.presences),
          async send(data: unknown) {
            current(expected)
            if (closed) throw new Error('Room closed')
            const text = JSON.stringify(data)
            if (!data || typeof data !== 'object' || !text || text.length > MAX_ROOM_MESSAGE) throw new Error('Invalid room message')
            await socket.sendMatchState(match.match_id, 1, new TextEncoder().encode(text))
            current(expected)
          },
          async leave() { close() },
        }
      } catch (error) {
        // A socket may become connected after close() ran while connect/createMatch was pending.
        try { close() } finally { socket.disconnect(false) }
        throw error
      }
    },
    // 로비(authoritative match). 방처럼 이 포털 사용자에게 묶인 소켓 하나를 쓰고, 로그아웃하면 같이 닫힌다.
    async listLobbies(gameId: string) {
      leaderboardFor(gameId)
      return authenticated(active => listLobbies(client, active, gameId))
    },
    async joinLobby(gameId: string, target: LobbyTarget, handlers: LobbyHandlers) {
      leaderboardFor(gameId)
      // 방 제목은 다른 사람 목록에 보이므로 욕설을 가린다.
      if ('create' in target) target = { create: { ...target.create, title: Array.from(filterProfanity(target.create.title)).slice(0, 40).join('') } }
      const expected = revision
      const active = await authenticated(async active => active)
      current(expected)
      return openLobby({ client, session: active, secure: url.protocol === 'https:', gameId, target, handlers, assertCurrent: () => current(expected), registerClose: close => { rooms.add(close); return () => rooms.delete(close) } })
    },
    // 채팅도 방처럼 이 포털 사용자에게 묶인 소켓 하나를 쓰고, 로그아웃하면 같이 닫힌다.
    async joinChat(gameId: string, key: string, handlers: ChatHandlers): Promise<ChatHandle> {
      leaderboardFor(gameId)
      if (!CHAT_KEY.test(key)) throw new Error('Invalid chat key')
      const expected = revision
      const active = await authenticated(async active => active)
      current(expected)
      const socket = client.createSocket(url.protocol === 'https:', false)
      let closed = false
      const close = () => {
        if (closed) return
        closed = true; rooms.delete(close)
        try { socket.disconnect(false) } finally { handlers.onClose() }
      }
      const live = () => {
        if (closed) return false
        try { current(expected); return true } catch { close(); return false }
      }
      const toMessage = (m: { message_id?: string; sender_id?: string; username?: string; content?: unknown; create_time?: string }): ChatMessage | null => {
        const content = m.content as { text?: unknown } | undefined
        const text = safeChatText(content?.text)
        if (!m.message_id || !m.sender_id || text === null) return null
        const at = Date.parse(m.create_time || '')
        return { id: m.message_id, text, from: { userId: m.sender_id, displayName: chatName(m.username, m.sender_id) }, at: Number.isFinite(at) ? at : Date.now() }
      }
      rooms.add(close)
      socket.ondisconnect = close
      try {
        await socket.connect(active, false)
        current(expected)
        if (closed) throw new Error('Chat closed')
        // type 1 = 이름으로 모이는 채팅방. persistence로 최근 기록을 남긴다.
        const channel = await socket.joinChat(`${gameId}:${key}`, 1, true, false)
        current(expected)
        if (closed) throw new Error('Chat closed')
        socket.onchannelmessage = event => {
          if (!live() || event.channel_id !== channel.id) return
          const message = toMessage(event)
          if (message) handlers.onMessage(message)
        }
        const list = await client.listChannelMessages(active, channel.id, CHAT_HISTORY, false)
        current(expected)
        const history = (list.messages || []).map(toMessage).filter((m): m is ChatMessage => m !== null).reverse()
        return {
          history,
          async send(text: string) {
            current(expected)
            if (closed) throw new Error('Chat closed')
            const clean = safeChatText(text)
            if (clean === null) throw new Error('Invalid chat text')
            await socket.writeChatMessage(channel.id, { text: clean })
            current(expected)
          },
          async leave() { close() },
        }
      } catch (error) {
        try { close() } finally { socket.disconnect(false) }
        throw error
      }
    },
    async getTop(gameId: string, limit = 10): Promise<Ranking> {
      const leaderboardId = leaderboardFor(gameId)
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid ranking limit')
      return authenticated(async active => {
        const result = await client.listLeaderboardRecords(active, leaderboardId, [active.user_id!], limit)
        const own = result.owner_records?.find(record => record.owner_id === active.user_id)
        const records = (result.records || []).map(mapRecord)
        const myRecord = own ? mapRecord(own) : null
        const all = myRecord ? [...records, myRecord] : records
        const ids = [...new Set(all.map(record => record.userId))]
        const names = new Map<string, string>()
        // Scores may carry an old username, including one from an older session token.
        // Resolve current public names for both the top list and an owner outside the top.
        for (let i = 0; i < ids.length; i += 100) {
          const users = await client.getUsers(active, ids.slice(i, i + 100))
          for (const player of users.users || []) if (player.id && player.username) names.set(player.id, player.username)
        }
        for (const record of all) record.displayName = names.get(record.userId) || `guest_${record.userId.slice(0, 8)}`
        return { records, myRecord }
      })
    },
  }
}
