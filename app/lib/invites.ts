import { findGame } from './games.ts'
import type { Client, Session } from '@heroiclabs/nakama-js'
export type InviteRoom = { gameId: string; code: string; matchId: string; hostId: string; hostName: string; sessionId: string; linkId?: string }
export type GameInvitation = { id: string; from: string; fromName: string; room: InviteRoom; expiresAt: number }
export type InviteInbox = { invites: GameInvitation[]; rooms: InviteRoom[] }
// max: 로비 방의 정원. 없으면(relay 방) games.ts의 maxPlayers를 쓴다.
export type ActiveGameRoom = { gameId: string; code: string; matchId: string; joinable: boolean; max?: number; others: { userId: string; displayName: string }[] }
export function canInviteFromRoom(room: ActiveGameRoom | null | undefined): boolean {
  if (!room?.joinable) return false
  const game = findGame(room.gameId)
  return !!game?.multiplayer && room.others.length < (room.max ?? game.maxPlayers) - 1
}
export class InviteError extends Error {}
export function createInvitesApi(client: Client, authenticated: <T>(fn: (session: Session) => Promise<T>) => Promise<T>) {
  async function request<T>(payload: Record<string, unknown>): Promise<T> {
    try {
      return await authenticated(async session => {
        const response = await client.rpc(session, 'playhub_invites', payload)
        return (typeof response.payload === 'string' ? JSON.parse(response.payload) : response.payload) as T
      })
    } catch (error) {
      if (error && typeof error === 'object' && 'json' in error && typeof error.json === 'function') {
        const data = await error.json().catch(() => null)
        if (typeof data?.message === 'string') throw new InviteError(data.message)
      }
      throw error
    }
  }
  return {
    createRoomLink: (matchId: string) => request<{ token: string }>({ action: 'share', matchId }),
    resolveRoomLink: (token: string) => request<{ room: InviteRoom }>({ action: 'resolve', token }),
    setRoomJoinable: (matchId: string, joinable: boolean) => request<{ updated: boolean }>({ action: 'availability', matchId, joinable }),
    listGameInvites: () => request<InviteInbox>({ action: 'list' }),
    sendGameInvite: (targetId: string, matchId: string) => request<{ sent: boolean }>({ action: 'send', targetId, matchId }),
    respondGameInvite: (from: string, id: string, accept: boolean) => request<{ room: InviteRoom | null }>({ action: 'respond', targetId: from, id, accept }),
    resolveFriendRoom: (targetId: string, matchId?: string, sessionId?: string) => request<{ room: InviteRoom }>({ action: 'join', targetId, matchId, sessionId }),
  }
}
