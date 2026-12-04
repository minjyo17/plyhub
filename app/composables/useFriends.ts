import type { FriendUser } from '~/lib/friends'

// Public portal entry point: the lobby can pass a participant's public identity here.
export function useFriends() {
  const friendsOpen = useState('playhub-friends-open', () => false)
  const friendSelection = useState<FriendUser | null>('playhub-friend-selection', () => null)
  function openFriends(player: FriendUser | null = null) {
    friendSelection.value = player ? { userId: player.userId, displayName: player.displayName } : null
    friendsOpen.value = true
  }
  return { friendsOpen, friendSelection, openFriends }
}
