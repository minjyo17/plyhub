import type { ActiveGameRoom } from '~/lib/invites'
import { findGame } from '~/lib/games'
import { describeError, statusOf } from '~/lib/playhub'
import type { Activity, OnlineIdentity, PortalPresence, PublicPlayer } from '~/lib/presence'
import { usePresenceState } from '~/composables/usePresence'

export default defineNuxtPlugin({ name: 'presence', dependsOn: ['playhub'], setup(app) {
  const auth = app.$playhub
  const route = useRoute()
  const state = usePresenceState()
  const currentRoom = useState<ActiveGameRoom | null>('playhub-active-room', () => null)
  const inviteActionError = useState('playhub-invite-action-error', () => '')
  const inviteNotice = useState('playhub-invite-notice', () => '')
  const inviteBusy = useState('playhub-invite-busy', () => false)
  let connection: PortalPresence | null = null
  let members: OnlineIdentity[] = []
  let profiles = new Map<string, PublicPlayer>()
  let generation = 0, readVersion = 0, retries = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  let connecting = false, disposed = false
  const current = (ticket: number) => !disposed && ticket === generation && !!auth.user.value
  function activity(): Activity {
    const id = /^\/play\/([^/]+)\/?$/.exec(route.path)?.[1]
    return { game: findGame(id)?.id || null, room: currentRoom.value?.gameId === id ? currentRoom.value?.code || null : null }
  }
  function renderPlayers() {
    const friends = new Set(state.relationships.value.filter(entry => entry.state === 0).map(entry => entry.userId))
    state.players.value = members.map(member => ({
      ...member,
      displayName: profiles.get(member.userId)?.displayName || member.displayName,
      googleLinked: profiles.get(member.userId)?.googleLinked ?? null,
      game: state.statuses.value[member.userId]?.game || null,
    })).sort((a, b) => Number(b.userId === auth.user.value?.userId) - Number(a.userId === auth.user.value?.userId)
      || Number(friends.has(b.userId)) - Number(friends.has(a.userId)) || a.displayName.localeCompare(b.displayName, 'ko'))
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => { void refresh() }, 100)
  }
  async function refresh() {
    const handle = connection, ticket = generation, request = ++readVersion
    if (!handle || !auth.user.value) return
    let sdk: ReturnType<typeof auth.client>
    try { sdk = auth.client() }
    catch { return }
    state.loading.value = true
    const ids = members.map(member => member.userId)
    const profileRequest = async () => {
      const entries: PublicPlayer[] = []
      for (let i = 0; i < ids.length; i += 100) {
        if (!current(ticket) || request !== readVersion) return []
        entries.push(...await sdk.getPublicPlayers(ids.slice(i, i + 100)))
      }
      return entries
    }
    const results = await Promise.allSettled([profileRequest(), auth.user.value.googleLinked ? sdk.listFriendships() : Promise.resolve([]), auth.user.value.googleLinked ? sdk.listGameInvites() : Promise.resolve({ invites: [], rooms: [] })])
    if (!current(ticket) || request !== readVersion || connection !== handle) return
    if (results[0].status === 'fulfilled') {
      profiles = new Map(results[0].value.map(player => [player.userId, player]))
      state.presenceError.value = ''
    } else state.presenceError.value = '접속자의 계정 정보를 확인하지 못했습니다. 다시 불러와 주세요.'
    if (results[1].status === 'fulfilled') {
      state.relationships.value = results[1].value
      state.relationshipsReady.value = true; state.relationshipError.value = ''
    } else {
      state.relationshipsReady.value = false
      state.relationshipError.value = '친구 관계를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요.'
    }
    if (results[2].status === 'fulfilled') {
      state.gameInvites.value = results[2].value.invites
      state.friendRooms.value = results[2].value.rooms
      state.inviteLoadError.value = ''
    } else {
      state.friendRooms.value = []
      state.inviteLoadError.value = '게임 초대를 확인하지 못했습니다. 새로고침해 주세요.'
    }
    renderPlayers()
    try {
      const friendIds = state.relationships.value.filter(entry => entry.state === 0).map(entry => entry.userId)
      await handle.follow([...new Set([...ids, ...friendIds])])
    } catch { if (current(ticket)) state.presenceError.value = '접속 상태를 갱신하지 못했습니다. 다시 불러와 주세요.' }
    finally { if (current(ticket) && request === readVersion) state.loading.value = false }
  }
  function scheduleRetry(ticket: number) {
    if (!current(ticket)) return
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => { void connect() }, Math.min(1000 * 2 ** retries++, 30000))
  }
  async function connect() {
    if (!auth.user.value || !auth.ready.value || connection || connecting || disposed) return
    clearTimeout(retryTimer)
    const ticket = generation
    connecting = true; state.loading.value = true
    try {
      const handle = await auth.client().connectPresence({
        onPlayers(players) { if (current(ticket)) { members = players; renderPlayers(); scheduleRefresh() } },
        onStatus(statuses) { if (current(ticket)) { state.statuses.value = statuses; renderPlayers() } },
        onRelationships() { if (current(ticket)) scheduleRefresh() },
        onClose() {
          if (!current(ticket)) return
          connection = null; readVersion++; members = []; state.players.value = []; state.statuses.value = {}
          state.connected.value = false; state.loading.value = false
          state.presenceError.value = '연결이 끊겼습니다. 접속자 목록을 다시 연결하고 있어요.'
          scheduleRetry(ticket)
        },
      })
      if (!current(ticket)) { handle.close(); return }
      connection = handle
      await handle.publish(activity())
      if (!current(ticket) || connection !== handle) return
      retries = 0; state.connected.value = true; state.presenceError.value = ''
      await refresh()
    } catch {
      if (current(ticket)) {
        const previous = connection; connection = null; previous?.close()
        state.connected.value = false; state.loading.value = false
        state.presenceError.value = '접속자 목록에 연결하지 못했습니다. 자동으로 다시 시도합니다.'
        scheduleRetry(ticket)
      }
    } finally { if (ticket === generation) connecting = false }
  }
  function reset() {
    generation++; readVersion++; connecting = false; retries = 0
    clearTimeout(retryTimer); clearTimeout(refreshTimer)
    const previous = connection; connection = null; previous?.close()
    members = []; profiles.clear()
    currentRoom.value = null; state.gameInvites.value = []; state.friendRooms.value = []; state.inviteLoadError.value = ''
    inviteActionError.value = ''
    inviteNotice.value = ''
    inviteBusy.value = false
    state.players.value = []; state.statuses.value = {}; state.relationships.value = []
    state.connected.value = false; state.loading.value = false; state.relationshipsReady.value = false
    state.presenceError.value = ''; state.relationshipError.value = ''; state.actionError.value = ''; state.actionNotice.value = ''; state.pendingUser.value = ''
  }
  const stopAuth = watch([auth.ready, () => auth.user.value?.userId, () => auth.user.value?.googleLinked, () => auth.user.value?.displayName], () => {
    reset(); void connect()
  }, { immediate: true })
  const stopRoute = watch([() => route.path, currentRoom], () => {
    const ticket = generation
    void connection?.publish(activity()).catch(() => {
      if (current(ticket)) { connection?.close() }
    })
  })
  // Friend cancellation/rejection has no guaranteed notification. Reconcile while visible.
  const interval = setInterval(() => { if (document.visibilityState === 'visible' && !state.loading.value) void refresh() }, 15000)
  const visible = () => {
    if (document.visibilityState !== 'visible') return
    if (connection) { void refresh() } else void connect()
  }
  window.addEventListener('online', visible)
  document.addEventListener('visibilitychange', visible)
  if (import.meta.hot) import.meta.hot.dispose(() => {
    disposed = true; reset(); stopAuth(); stopRoute(); clearInterval(interval)
    window.removeEventListener('online', visible); document.removeEventListener('visibilitychange', visible)
  })
  return { provide: { presence: {
    refresh: async () => { if (connection) await refresh(); else await connect() },
    async changeFriend(action: 'add' | 'delete', userId: string, notice: string) {
      if (!auth.user.value?.googleLinked || state.pendingUser.value || !state.relationshipsReady.value) return
      const ticket = generation
      state.pendingUser.value = userId; state.actionError.value = ''; state.actionNotice.value = ''
      try {
        const sdk = auth.client()
        if (action === 'add') await sdk.addFriend(userId); else await sdk.deleteFriend(userId)
        if (!current(ticket)) return
        state.actionNotice.value = notice
        await refresh()
      } catch (error) {
        if (current(ticket)) state.actionError.value = statusOf(error) === 403 ? '양쪽 모두 Google 계정을 연결해야 친구 신청을 할 수 있어요.' : describeError(error)
      } finally { if (current(ticket)) state.pendingUser.value = '' }
    },
  } } }
} })
