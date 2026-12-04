import type { Client, Session } from '@heroiclabs/nakama-js'

export type FriendState = 0 | 1 | 2 | 3 // Friends, sent, received, blocked.
export type FriendUser = { userId: string; displayName: string }
export type FriendEntry = FriendUser & { state: FriendState }
export type FriendPage = { entries: FriendEntry[]; cursor: string }
export type FriendTarget = FriendUser & { state: FriendState | null }

export class FriendsError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code; this.name = 'FriendsError' }
}

type Authenticated = <T>(request: (session: Session) => Promise<T>) => Promise<T>
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createFriendsApi(client: Client, authenticated: Authenticated) {
  function targetId(value: string, active: Session) {
    if (!USER_ID.test(value)) throw new FriendsError('INVALID_FRIEND', '사용자 정보를 다시 확인해 주세요.')
    if (value === active.user_id) throw new FriendsError('FRIEND_SELF', '본인에게는 친구 신청을 보낼 수 없습니다.')
    return value
  }
  async function googleOnly<T>(request: (active: Session) => Promise<T>): Promise<T> {
    await authenticated(async active => {
      // Recheck the account; a linked guest is eligible too. The server enforces the same policy.
      const account = await client.getAccount(active)
      if (account.user?.id !== active.user_id || !account.user?.google_id) {
        throw new FriendsError('GOOGLE_REQUIRED', 'Google 계정을 연결하면 친구 기능을 사용할 수 있어요.')
      }
    })
    // Re-enter the session guard after the account lookup before any mutation starts.
    return authenticated(request)
  }
  return {
    async listFriendships(): Promise<FriendEntry[]> {
      return googleOnly(async active => {
        const entries = new Map<string, FriendEntry>()
        const seen = new Set<string>()
        let cursor: string | undefined
        do {
          const page = await client.listFriends(active, undefined, 100, cursor)
          for (const friend of page.friends || []) {
            if (friend.user?.id && [0, 1, 2, 3].includes(friend.state!)) entries.set(friend.user.id, {
              userId: friend.user.id, displayName: friend.user.username || '플레이어', state: friend.state as FriendState,
            })
          }
          cursor = page.cursor || undefined
          if (cursor && seen.has(cursor)) throw new Error('Repeated friend cursor')
          if (cursor) seen.add(cursor)
        } while (cursor)
        return [...entries.values()]
      })
    },
    async listFriends(state: FriendState, cursor = ''): Promise<FriendPage> {
      if (![0, 1, 2, 3].includes(state)) throw new FriendsError('INVALID_STATE', '친구 목록을 다시 선택해 주세요.')
      return googleOnly(async active => {
        const page = await client.listFriends(active, state, 100, cursor || undefined)
        return {
          entries: (page.friends || []).flatMap(friend => friend.user?.id && friend.state === state
            ? [{ userId: friend.user.id, displayName: friend.user.username || '플레이어', state }] : []),
          cursor: page.cursor || '',
        }
      })
    },
    async getFriendTarget(userId: string): Promise<FriendTarget> {
      return googleOnly(async active => {
        targetId(userId, active)
        const result = await client.getUsers(active, [userId])
        const user = result.users?.find(user => user.id === userId)
        if (!user) throw new FriendsError('FRIEND_NOT_FOUND', '탈퇴했거나 찾을 수 없는 사용자입니다.')
        let cursor: string | undefined
        const seen = new Set<string>()
        do {
          const page = await client.listFriends(active, undefined, 100, cursor)
          const friend = page.friends?.find(friend => friend.user?.id === userId)
          if (friend && [0, 1, 2, 3].includes(friend.state!)) {
            return { userId, displayName: user.username || '플레이어', state: friend.state as FriendState }
          }
          cursor = page.cursor || undefined
          if (cursor && seen.has(cursor)) throw new Error('Repeated friend cursor')
          if (cursor) seen.add(cursor)
        } while (cursor)
        return { userId, displayName: user.username || '플레이어', state: null }
      })
    },
    // Nakama accepts an incoming request when addFriends is called in the opposite direction.
    async addFriend(userId: string): Promise<void> {
      await googleOnly(async active => { await client.addFriends(active, [targetId(userId, active)]) })
    },
    async deleteFriend(userId: string): Promise<void> {
      await googleOnly(async active => { await client.deleteFriends(active, [targetId(userId, active)]) })
    },
  }
}
