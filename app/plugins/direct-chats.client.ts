import { useDirectChatState } from '~/composables/useDirectChats'
import { directChatError, mergeDirectMessages, type DirectConnection, type DirectThread } from '~/lib/direct-chat'
import type { GuestUser } from '~/lib/playhub'

export default defineNuxtPlugin({ name: 'direct-chats', dependsOn: ['playhub'], setup(app) {
  const auth = app.$playhub, state = useDirectChatState()
  const tab = useState<'online' | 'friends' | 'chats'>('social-sidebar-tab', () => 'online')
  let connection: DirectConnection | null = null, thread: DirectThread | null = null
  let generation = 0, selection = 0, reads = 0, retries = 0, disposed = false
  let connecting: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined, refreshTimer: ReturnType<typeof setTimeout> | undefined
  const drafts = new Map<string, string>()
  const current = (g: number) => !disposed && generation === g && !!auth.user.value
  function visible() { return document.visibilityState === 'visible' && tab.value === 'chats' }
  async function markRead() {
    const peer = state.selected.value, last = state.messages.value.at(-1), g = generation, s = selection
    if (!peer || !last || !visible() || state.loading.value || !thread) return
    const item = state.conversations.value.find(c => c.userId === peer.userId)
    if (!item?.unread || item.last.id !== last.id) return
    try {
      await auth.client().readDirectChat(peer.userId, last.id)
      if (current(g) && s === selection) state.conversations.value = state.conversations.value.map(c => c.userId === peer.userId && c.last.id === last.id ? { ...c, unread: false } : c)
    } catch { /* Keep unread until the next successful reconciliation. */ }
  }
  async function refresh() {
    if (!auth.user.value) return
    const g = generation, request = ++reads
    try {
      const items = await auth.client().listDirectChats()
      if (!current(g) || request !== reads) return
      state.conversations.value = items
      await markRead()
    } catch { if (current(g) && request === reads) state.error.value = '대화 목록을 불러오지 못했어요. 다시 연결해 주세요.' }
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => { void refresh() }, 150)
  }
  function scheduleConnect(g: number) {
    if (!current(g)) return
    clearTimeout(timer)
    timer = setTimeout(() => { void connect() }, Math.min(1000 * 2 ** retries++, 30000))
  }
  async function connect() {
    if (connection || !auth.ready.value || !auth.user.value || disposed) return
    if (connecting) return connecting
    const g = generation
    connecting = (async () => {
      try {
        const handle = await auth.client().connectDirectChats({
          onInbox() { if (current(g)) scheduleRefresh() },
          onClose() {
            if (!current(g)) return
            connection = null; thread = null; selection++
            state.connected.value = false; state.loading.value = false; state.sending.value = false
            state.error.value = '연결이 끊겼어요. 다시 연결하고 있어요.'
            scheduleConnect(g)
          },
        })
        if (!current(g)) { handle.close(); return }
        connection = handle; state.connected.value = true; retries = 0; state.error.value = ''
        await refresh()
        if (current(g) && state.selected.value) await open(state.selected.value, false)
      } catch (error) {
        if (current(g)) { state.error.value = directChatError(error); scheduleConnect(g) }
      } finally { if (generation === g) connecting = null }
    })()
    return connecting
  }
  async function open(peer: GuestUser, focus = true) {
    if (!auth.user.value || peer.userId === auth.user.value.userId) return
    if (state.selected.value) drafts.set(state.selected.value.userId, state.draft.value)
    const g = generation, s = ++selection
    state.selected.value = { ...peer }; state.messages.value = []; state.draft.value = drafts.get(peer.userId) || ''
    state.loading.value = true; state.sending.value = false; state.error.value = ''; state.olderAvailable.value = true
    if (focus) tab.value = 'chats'
    const old = thread; thread = null
    await old?.leave().catch(() => {})
    if (!current(g) || s !== selection) return
    if (!connection) { state.loading.value = false; void connect(); return }
    try {
      const opened = await connection.open(peer, message => {
        if (current(g) && s === selection) {
          state.messages.value = mergeDirectMessages(state.messages.value, [message])
          scheduleRefresh()
        }
      })
      if (!current(g) || s !== selection) { await opened.leave().catch(() => {}); return }
      thread = opened; state.messages.value = mergeDirectMessages(opened.history, state.messages.value)
      state.olderAvailable.value = opened.history.length === 30
    } catch (error) { if (current(g) && s === selection) state.error.value = directChatError(error) }
    finally { if (current(g) && s === selection) { state.loading.value = false; void markRead() } }
  }
  function back() {
    if (state.selected.value) drafts.set(state.selected.value.userId, state.draft.value)
    selection++; const old = thread; thread = null; void old?.leave().catch(() => {})
    state.selected.value = null; state.messages.value = []; state.draft.value = ''; state.loading.value = false; state.sending.value = false; state.error.value = ''
    void refresh()
  }
  async function send() {
    if (!thread || state.sending.value || state.loading.value || !state.draft.value.trim()) return
    const g = generation, s = selection, text = state.draft.value
    state.sending.value = true; state.error.value = ''
    try {
      await thread.send(text)
      if (current(g) && s === selection) {
        if (state.draft.value === text) state.draft.value = ''
        drafts.set(state.selected.value!.userId, state.draft.value)
        await refresh()
      }
    } catch (error) { if (current(g) && s === selection) state.error.value = directChatError(error) }
    finally { if (current(g) && s === selection) state.sending.value = false }
  }
  async function older() {
    if (!thread || state.loading.value) return
    const g = generation, s = selection
    state.loading.value = true
    try {
      const messages = await thread.older()
      if (current(g) && s === selection) {
        state.messages.value = mergeDirectMessages(messages, state.messages.value)
        state.olderAvailable.value = messages.length === 30
      }
    } catch (error) { if (current(g) && s === selection) state.error.value = directChatError(error) }
    finally { if (current(g) && s === selection) state.loading.value = false }
  }
  async function retry() {
    state.error.value = ''
    if (!connection) await connect()
    else { await refresh(); if (state.selected.value) await open(state.selected.value) }
  }
  function reset() {
    generation++; selection++; reads++; clearTimeout(timer); clearTimeout(refreshTimer)
    const old = connection; connection = null; thread = null; connecting = null; old?.close(); drafts.clear()
    state.conversations.value = []; state.selected.value = null; state.messages.value = []; state.draft.value = ''
    state.error.value = ''; state.connected.value = false; state.loading.value = false; state.sending.value = false
  }
  const stopAuth = watch([auth.ready, () => auth.user.value?.userId, () => auth.user.value?.displayName], () => { reset(); void connect() }, { immediate: true })
  const stopTab = watch(tab, () => { if (tab.value === 'chats') { void refresh(); void markRead() } })
  const resume = () => { if (document.visibilityState === 'visible') { void connect(); void refresh(); void markRead() } }
  const interval = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 15000)
  window.addEventListener('online', resume); document.addEventListener('visibilitychange', resume)
  if (import.meta.hot) import.meta.hot.dispose(() => {
    disposed = true; reset(); stopAuth(); stopTab(); clearInterval(interval)
    window.removeEventListener('online', resume); document.removeEventListener('visibilitychange', resume)
  })
  return { provide: { directChats: { open, back, send, retry, older } } }
} })
