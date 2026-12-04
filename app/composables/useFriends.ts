import type { FriendState, FriendUser } from '~/lib/friends'

// Public portal entry point: the lobby can pass a participant's public identity here.
export function useFriends() {
  const friendsOpen = useState('playhub-friends-open', () => false)
  const friendSelection = useState<FriendUser | null>('playhub-friend-selection', () => null)
  const friendInitialTab = useState<FriendState>('playhub-friend-initial-tab', () => 0)
  function openFriends(player: FriendUser | null = null, initialTab: FriendState = 0) {
    friendInitialTab.value = initialTab
    friendSelection.value = player ? { userId: player.userId, displayName: player.displayName } : null
    friendsOpen.value = true
  }
  return { friendsOpen, friendSelection, friendInitialTab, openFriends }
}
