import type { FriendState } from './friends.ts'
import type { OnlinePlayer } from './presence.ts'
import type { ActiveGameRoom, InviteRoom } from './invites.ts'
import { canInviteFromRoom } from './invites.ts'
export type OnlineActionId = 'chat' | 'add' | 'cancel' | 'requests' | 'join' | 'invite'
export type OnlineAction = { id: OnlineActionId; label: string; hint?: string; disabled?: boolean }
export function onlineActions(input: {
  me: { userId: string; googleLinked: boolean } | null
  player: OnlinePlayer; relationship?: FriendState; relationshipsReady: boolean
  pending: boolean; inviteBusy: boolean; inviteLoadError: string
  currentRoom: ActiveGameRoom | null; friendRoom?: InviteRoom
}): OnlineAction[] {
  const { me, player, relationship, currentRoom, friendRoom } = input
  if (!me || me.userId === player.userId || relationship === 3) return []
  const actions: OnlineAction[] = [{ id: 'chat', label: '채팅하기' }]
  if (!player.googleLinked) return actions
  if (!me.googleLinked) return [...actions, { id: 'add', label: '친구 신청', disabled: true, hint: 'Google 계정 연결 후 사용할 수 있어요.' }]
  if (!input.relationshipsReady) return [...actions, { id: 'add', label: '친구 신청', disabled: true, hint: '친구 관계를 확인한 뒤 사용할 수 있어요.' }]
  if (relationship === 0) {
    const together: OnlineAction = { id: friendRoom ? 'join' : 'invite', label: '같이 플레이하기' }
    if (input.inviteLoadError) { together.disabled = true; together.hint = '대기방을 확인하지 못했어요. 새로고침해 주세요.' }
    else if (friendRoom && currentRoom?.matchId === friendRoom.matchId || currentRoom?.others.some(p => p.userId === player.userId)) {
      together.disabled = true; together.hint = '이미 같은 방에 있어요.'
    } else if (friendRoom) together.hint = currentRoom ? '현재 방에서 나와 친구의 대기방에 입장해요.' : '친구의 대기방에 입장해요.'
    else if (canInviteFromRoom(currentRoom)) together.hint = '내 대기방으로 친구를 초대해요.'
    else { together.disabled = true; together.hint = '초대할 수 있는 멀티플레이 대기방을 먼저 만들어 주세요.' }
    if (input.inviteBusy) { together.disabled = true; together.hint = '초대 요청을 처리하고 있어요.' }
    return [together, ...actions]
  }
  if (relationship === 1) return [...actions, { id: 'cancel', label: '친구 신청 취소', disabled: input.pending }]
  if (relationship === 2) return [...actions, { id: 'requests', label: '받은 친구 신청 확인' }]
  return [...actions, { id: 'add', label: '친구 신청', disabled: input.pending }]
}
