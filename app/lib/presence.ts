import type { Client, Session, Presence, ChannelPresenceEvent, StatusPresenceEvent } from '@heroiclabs/nakama-js'
import { findGame } from './games.ts'

export type Activity = { game: string | null; room: string | null }
export type OnlineIdentity = { userId: string; displayName: string }
export type PublicPlayer = OnlineIdentity & { googleLinked: boolean }
export type OnlinePlayer = OnlineIdentity & { googleLinked: boolean | null; game: string | null }
export type UserStatuses = Record<string, Activity>
type StatusPresence = Presence & { status?: string }
export type PresenceHandlers = {
  onPlayers: (players: OnlineIdentity[]) => void
  onStatus: (statuses: UserStatuses) => void
  onRelationships: () => void
  onClose: () => void
}
export type PortalPresence = {
  close: () => void
  follow: (userIds: string[]) => Promise<void>
  publish: (activity: Activity) => Promise<void>
}

export function parseActivity(value: unknown): Activity {
  try {
    const data = typeof value === 'string' && value.length < 1024 ? JSON.parse(value) : null
    const game = findGame(data?.game)?.id || null
    return { game, room: game && typeof data?.room === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(data.room) ? data.room : null }
  } catch { return { game: null, room: null } }
}

// A presence is a socket session, not a person. Keep sessions until the last one leaves.
export class PresenceIndex {
  members = new Map<string, Presence>()
  statuses = new Map<string, StatusPresence>()
  key(p: Presence) { return `${p.user_id}:${p.session_id}` }
  membership(joins: Presence[] = [], leaves: Presence[] = []) {
    for (const p of leaves) this.members.delete(this.key(p))
    for (const p of joins) this.members.set(this.key(p), p)
  }
  status(joins: StatusPresence[] = [], leaves: StatusPresence[] = []) {
    // A status update may contain both a leave and a join for the same session.
    for (const p of leaves) this.statuses.delete(this.key(p))
    for (const p of joins) { this.statuses.delete(this.key(p)); this.statuses.set(this.key(p), p) }
  }
  players(): OnlineIdentity[] {
    return [...new Map([...this.members.values()].map(p => [p.user_id, { userId: p.user_id, displayName: p.username || '플레이어' }])).values()]
  }
  activity(): UserStatuses {
    const result: UserStatuses = {}
    for (const p of this.statuses.values()) {
      const next = parseActivity(p.status)
      // If any tab is playing, a second idle tab must not hide that game.
      if (!result[p.user_id]?.game || next.game) result[p.user_id] = next
    }
    return result
  }
}

export async function openPortalPresence(
  client: Client, secure: boolean, active: Session, guard: () => void,
  register: (close: () => void) => () => void, handlers: PresenceHandlers,
): Promise<PortalPresence> {
  const socket = client.createSocket(secure, false)
  const index = new PresenceIndex()
  let closed = false, channelId = '', ready = false
  let channelEvents: ChannelPresenceEvent[] = []
  let statusEvents: StatusPresenceEvent[] | null = null
  let following = new Set<string>()
  let followQueue: Promise<void> = Promise.resolve(), publishQueue: Promise<void> = Promise.resolve()
  let unregister = () => {}
  function close() {
    if (closed) return
    closed = true; unregister(); index.members.clear(); index.statuses.clear()
    try { socket.disconnect(false) } finally { handlers.onClose() }
  }
  function check() { guard(); if (closed) throw new Error('접속자 연결이 종료됐습니다.') }
  function live() { try { check(); return true } catch { close(); return false } }
  function applyChannel(event: ChannelPresenceEvent) {
    if (event.channel_id !== channelId) return
    index.membership(event.joins, event.leaves); handlers.onPlayers(index.players())
  }
  socket.ondisconnect = close
  socket.onchannelpresence = event => {
    if (!live()) return
    if (!ready) { channelEvents.push(event); return }
    applyChannel(event)
  }
  socket.onstatuspresence = event => {
    if (!live()) return
    if (statusEvents) { statusEvents.push(event); return }
    index.status(event.joins, event.leaves); handlers.onStatus(index.activity())
  }
  socket.onnotification = () => { if (live()) handlers.onRelationships() }
  unregister = register(close)
  try {
    await socket.connect(active, true); check()
    const channel = await socket.joinChat('playhub', 1, false, false); check()
    channelId = channel.id
    index.membership([...(channel.presences || []), channel.self])
    for (const event of channelEvents) if (event.channel_id === channelId) index.membership(event.joins, event.leaves)
    channelEvents = []; ready = true
    handlers.onPlayers(index.players())
    return {
      close,
      follow(userIds) {
        const desired = new Set(userIds)
        const operation = followQueue.catch(() => {}).then(async () => {
          check()
          const removed = [...following].filter(id => !desired.has(id))
          for (let i = 0; i < removed.length; i += 100) { await socket.unfollowUsers(removed.slice(i, i + 100)); check() }
          for (const [key, p] of index.statuses) if (!desired.has(p.user_id)) index.statuses.delete(key)
          for (const id of removed) following.delete(id)
          const added = [...desired].filter(id => !following.has(id))
          for (let i = 0; i < added.length; i += 100) {
            const batch = added.slice(i, i + 100)
            statusEvents = []
            try {
              const snapshot = await socket.followUsers(batch); check()
              index.status(snapshot.presences)
              for (const event of statusEvents) index.status(event.joins, event.leaves)
              for (const id of batch) following.add(id)
            } finally {
              // Keep already delivered events even if the snapshot request failed.
              if (!closed) for (const event of statusEvents || []) index.status(event.joins, event.leaves)
              statusEvents = null
            }
          }
          check(); handlers.onStatus(index.activity())
        })
        followQueue = operation; return operation
      },
      publish(activity) {
        const value = JSON.stringify(parseActivity(JSON.stringify(activity)))
        const operation = publishQueue.catch(() => {}).then(async () => { check(); await socket.updateStatus(value); check() })
        publishQueue = operation; return operation
      },
    }
  } catch (error) {
    close(); socket.disconnect(false) // A connect may finish after logout already closed the socket.
    throw error
  }
}
