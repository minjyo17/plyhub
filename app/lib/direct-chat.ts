import type { Client, Session } from '@heroiclabs/nakama-js'
import { safeChatText, chatName, type ChatMessage, type GuestUser } from './playhub.ts'

export type DirectConversation = GuestUser & { last: { id: string; text: string; senderId: string; at: number }; unread: boolean }
export type DirectThread = { history: ChatMessage[]; send: (text: string) => Promise<void>; older: () => Promise<ChatMessage[]>; leave: () => Promise<void> }
export type DirectConnection = { open: (peer: GuestUser, onMessage: (message: ChatMessage) => void) => Promise<DirectThread>; close: () => void }
export const DIRECT_USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function mergeDirectMessages(previous: ChatMessage[], incoming: ChatMessage[]) {
  return [...new Map([...previous, ...incoming].map(message => [message.id, message])).values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
}
export function directChatError(error: unknown): string {
  const e = error as { code?: number | string; status?: number; message?: unknown }
  // Nakama sends every server hook rejection as code 7, so the server's message tells them apart (docs/DM_CHAT_FRONTEND.md).
  if (e?.message === 'CHAT_RATE_LIMITED' || e?.status === 429) return '메시지를 너무 빠르게 보냈어요. 잠시 후 다시 보내 주세요.'
  // { code: 3 } with no message is send()'s own check before anything reaches the server.
  if (e?.message === 'CHAT_TEXT_INVALID' || (e?.code === 3 && e.message === undefined) || e?.status === 400) return '메시지는 1~200자로 입력해 주세요.'
  // Nakama answers a DM join to a missing user, or to someone who blocked you, with code 3 "User ID not found".
  if (e?.message === 'CHAT_BLOCKED' || e?.message === 'CHAT_SELF' || e?.code === 3 || e?.status === 403) return '이 사용자에게 메시지를 보낼 수 없어요.'
  return '채팅에 연결하지 못했어요. 다시 시도해 주세요.'
}

export async function openDirectConnection(options: {
  client: Client; active: Session; secure: boolean; guard: () => void
  register: (close: () => void) => () => void
  onInbox: () => void; onClose: () => void
}): Promise<DirectConnection> {
  const { client, active, guard } = options
  const socket = client.createSocket(options.secure, false)
  let closed = false, unregister = () => {}
  const listeners = new Map<string, (message: ChatMessage) => void>()
  const myId = active.user_id!
  function check() { guard(); if (closed) throw new Error('Chat closed') }
  function close() {
    if (closed) return
    closed = true; unregister(); listeners.clear()
    try { socket.disconnect(false) } finally { options.onClose() }
  }
  function message(raw: { message_id?: string; sender_id?: string; username?: string; content?: unknown; create_time?: string; code?: number }): ChatMessage | null {
    if (raw.code !== undefined && raw.code !== 0) return null
    const text = safeChatText((raw.content as { text?: unknown })?.text)
    const at = Date.parse(raw.create_time || '')
    if (!raw.message_id || !raw.sender_id || !text || !Number.isFinite(at)) return null
    return { id: raw.message_id, text, from: { userId: raw.sender_id, displayName: chatName(raw.username, raw.sender_id) }, at }
  }
  socket.ondisconnect = close
  socket.onnotification = n => {
    try { check(); if (n.code === 130 || n.code === -1) options.onInbox() } catch { close() }
  }
  socket.onchannelmessage = raw => {
    try {
      check()
      if (raw.user_id_one !== myId && raw.user_id_two !== myId) return
      const parsed = message(raw)
      if (parsed) { listeners.get(raw.channel_id)?.(parsed); options.onInbox() }
    } catch { close() }
  }
  unregister = options.register(close)
  try { await socket.connect(active, false); check() }
  catch (error) { close(); socket.disconnect(false); throw error }
  return {
    close,
    async open(peer, onMessage) {
      check()
      if (!DIRECT_USER_ID.test(peer.userId) || peer.userId === myId) throw new Error('Invalid chat user')
      const channel = await socket.joinChat(peer.userId, 2, true, true)
      check()
      let left = false, cursor: string | undefined
      const receive = (m: ChatMessage) => {
        if (!left && (m.from.userId === peer.userId || m.from.userId === myId)) onMessage(m)
      }
      listeners.set(channel.id, receive)
      const leave = async () => {
        if (left) return
        left = true
        if (listeners.get(channel.id) !== receive) return
        listeners.delete(channel.id)
        if (!closed) await socket.leaveChat(channel.id)
      }
      try {
        const result = await client.listChannelMessages(active, channel.id, 30, false)
        check(); cursor = result.next_cursor
        const parse = (rows = result.messages) => (rows || []).map(message).filter((m): m is ChatMessage => !!m && (m.from.userId === myId || m.from.userId === peer.userId)).reverse()
        return {
          history: parse(),
          async send(text) {
            check(); if (left) throw new Error('Chat closed')
            const clean = safeChatText(text)
            if (!clean) throw { code: 3 }
            const ack = await socket.writeChatMessage(channel.id, { text: clean })
            check()
            const sent = message({ ...ack, sender_id: myId, content: { text: clean } })
            if (sent) receive(sent)
            options.onInbox()
          },
          async older() {
            check(); if (left || !cursor) return []
            const page = await client.listChannelMessages(active, channel.id, 30, false, cursor)
            check(); cursor = page.next_cursor
            return parse(page.messages)
          },
          leave,
        }
      } catch (error) { await leave().catch(() => {}); throw error }
    },
  }
}
