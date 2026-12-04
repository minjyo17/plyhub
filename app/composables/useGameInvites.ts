import type { ActiveGameRoom, GameInvitation, InviteRoom } from '~/lib/invites'
import { describeError } from '~/lib/playhub'

export function useGameInvites() {
  const { user, client } = usePlayHub()
  const { refreshPresence } = usePresence()
  const { friendsOpen } = useFriends()
  const currentRoom = useState<ActiveGameRoom | null>('playhub-active-room', () => null)
  const inviteBusy = useState('playhub-invite-busy', () => false)
  const inviteError = useState('playhub-invite-action-error', () => '')
  const inviteNotice = useState('playhub-invite-notice', () => '')
  async function run(action: () => Promise<void>) {
    if (inviteBusy.value) return
    const id = user.value?.userId
    if (!id || !user.value?.googleLinked) return
    inviteBusy.value = true; inviteError.value = ''; inviteNotice.value = ''
    try { await action() }
    catch (error) { if (user.value?.userId === id) inviteError.value = describeError(error) }
    finally { if (user.value?.userId === id) { inviteBusy.value = false; void refreshPresence() } }
  }
  async function enter(room: InviteRoom) {
    friendsOpen.value = false
    if (currentRoom.value?.matchId === room.matchId) return
    if (room.linkId) { await navigateTo(`/i/${room.linkId}`); return }
    await navigateTo({ path: `/play/${room.gameId}`, query: { room: room.code, friend: room.hostId, match: room.matchId, roomSession: room.sessionId } })
  }
  function sendInvite(userId: string) {
    const room = currentRoom.value
    if (!room) return
    return run(async () => { await client().sendGameInvite(userId, room.matchId); inviteNotice.value = '게임 초대를 보냈어요. 초대는 5분 동안 유효해요.' })
  }
  function respondInvite(invitation: GameInvitation, accept: boolean) {
    return run(async () => {
      const result = await client().respondGameInvite(invitation.from, invitation.id, accept)
      if (accept && result.room) await enter(result.room)
      else inviteNotice.value = '게임 초대를 닫았어요.'
    })
  }
  function joinFriend(room: InviteRoom) {
    return run(async () => { const result = await client().resolveFriendRoom(room.hostId, room.matchId, room.sessionId); await enter(result.room) })
  }
  return { currentRoom, inviteBusy, inviteError, inviteNotice, sendInvite, respondInvite, joinFriend }
}
