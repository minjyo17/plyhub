import type { Client, Session } from '@heroiclabs/nakama-js'
import type { RoomHandle, RoomHandlers } from './playhub'

/** Portal-owned transport: games never receive a Nakama session or server key. */
export async function openYachtRoom(options: {
  client: Client; session: Session; secure: boolean; code: string; create: boolean; title?: string; expectedMatchId?: string; handlers: RoomHandlers
  assertCurrent: () => void; registerClose: (close: () => void) => () => void
}): Promise<RoomHandle> {
  const { client, session, secure, code, create, title, handlers, assertCurrent } = options
  const socket = client.createSocket(secure, false)
  let closed = false, matchId = ''
  const close = () => { if (closed) return; closed = true; unregister(); socket.disconnect(false); handlers.onClose() }
  const unregister = options.registerClose(close)
  const live = () => { if (closed) return false; try { assertCurrent(); return true } catch { close(); return false } }
  socket.ondisconnect = close
  // Install before join: authoritative state can arrive before the join response.
  const pending: { match_id: string; op_code: number; data: Uint8Array; presence?: unknown }[] = []
  const receive = (event: typeof pending[number]) => {
    if (!live() || event.presence || ![2, 3].includes(event.op_code)) return
    if (!matchId) { if (pending.length < 16) pending.push(event); return }
    if (event.match_id !== matchId || event.data.byteLength > 32768) return
    try { handlers.onData(JSON.parse(new TextDecoder().decode(event.data)), {userId:'server',displayName:'게임 서버'}) } catch { /* Ignore malformed server frames. */ }
  }
  socket.onmatchdata = receive
  try {
    let response
    try { response = await client.rpc(session, 'playhub_yacht_room', create && title ? {code,create,title} : {code,create}) }
    catch (error) {
      if (error instanceof Response) { const data = await error.json().catch(() => null); throw new Error(data?.message || '방 요청에 실패했습니다.') }
      throw error
    }
    assertCurrent()
    const result = typeof response.payload === 'string' ? JSON.parse(response.payload) : response.payload
    if (!result || typeof result.matchId !== 'string') throw new Error('방 응답이 올바르지 않습니다.')
    if (options.expectedMatchId && result.matchId !== options.expectedMatchId) throw new Error('종료되었거나 다른 방의 초대입니다. 새 링크를 요청해 주세요.')
    await socket.connect(session, false)
    assertCurrent(); if (closed) throw new Error('방 연결이 종료되었습니다.')
    const match = await socket.joinMatch(result.matchId)
    assertCurrent(); if (closed) throw new Error('방 연결이 종료되었습니다.')
    matchId = match.match_id
    for (const event of pending.splice(0)) receive(event)
    return {
      matchId,
      others: (match.presences || []).filter(p => p.user_id !== session.user_id).map(p => ({userId:p.user_id,displayName:p.username})),
      async send(data) {
        if (!live()) throw new Error('방 연결이 종료되었습니다.')
        const text = JSON.stringify(data)
        if (!data || typeof data !== 'object' || !text || new TextEncoder().encode(text).length > 1024) throw new Error('게임 요청이 올바르지 않습니다.')
        await socket.sendMatchState(matchId, 1, new TextEncoder().encode(text))
      },
      async leave() { close() },
    }
  } catch (error) { close(); socket.disconnect(false); throw error }
}
