import type { FriendEntry } from '~/lib/friends'
import type { OnlinePlayer, UserStatuses } from '~/lib/presence'

export function usePresenceState() {
  return {
    players: useState<OnlinePlayer[]>('presence-players', () => []),
    relationships: useState<FriendEntry[]>('presence-relationships', () => []),
    statuses: useState<UserStatuses>('presence-statuses', () => ({})),
    connected: useState('presence-connected', () => false),
    loading: useState('presence-loading', () => false),
    relationshipsReady: useState('presence-relationships-ready', () => false),
    presenceError: useState('presence-error', () => ''),
    relationshipError: useState('presence-relationship-error', () => ''),
    actionError: useState('presence-action-error', () => ''),
    actionNotice: useState('presence-action-notice', () => ''),
    pendingUser: useState('presence-pending-user', () => ''),
  }
}

export function usePresence() {
  const app = useNuxtApp()
  return {
    ...usePresenceState(),
    refreshPresence: () => app.$presence?.refresh(),
    changeFriend: (action: 'add' | 'delete', userId: string, notice: string) => app.$presence?.changeFriend(action, userId, notice),
  }
}
