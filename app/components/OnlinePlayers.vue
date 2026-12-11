<script setup lang="ts">
import { onlineActions, type OnlineActionId } from '~/lib/online-actions'
import { findGame } from '~/lib/games'
import type { OnlinePlayer } from '~/lib/presence'
const { user, ready, openLogin } = usePlayHub()
const { players, relationships, connected, loading, relationshipsReady, presenceError, relationshipError, pendingUser, actionError, actionNotice, friendRooms, inviteLoadError, refreshPresence, changeFriend } = usePresence()
const { openChat } = useDirectChats()
const { openFriends } = useFriends()
const { currentRoom, inviteBusy, inviteError, inviteNotice, joinFriend, sendInvite } = useGameInvites()
const relations = computed(() => new Map(relationships.value.map(entry => [entry.userId, entry.state])))
function relation(player: OnlinePlayer) { return relations.value.get(player.userId) }
function relationLabel(player: OnlinePlayer) {
  if (player.userId === user.value?.userId) return '나'
  if (player.googleLinked === false) return '게스트'
  if (player.googleLinked === null) return '계정 확인 중'
  if (!user.value?.googleLinked) return 'Google 연결됨'
  if (!relationshipsReady.value) return '관계 확인 필요'
  return relation(player) === 0 ? '친구' : relation(player) === 1 ? '신청 보냄' : relation(player) === 2 ? '받은 신청' : relation(player) === 3 ? '차단됨' : ''
}
function actions(player: OnlinePlayer) {
  return onlineActions({ me: user.value, player, relationship: relation(player), relationshipsReady: relationshipsReady.value,
    pending: !!pendingUser.value, inviteBusy: inviteBusy.value, inviteLoadError: inviteLoadError.value,
    currentRoom: currentRoom.value, friendRoom: friendRooms.value.find(room => room.hostId === player.userId) })
}
function selectAction(player: OnlinePlayer, id: OnlineActionId) {
  // Recheck fresh state: relationships or room availability may change while a menu is open.
  const item = actions(player).find(action => action.id === id)
  if (!item || item.disabled) return
  if (id === 'chat') void openChat(player)
  else if (id === 'add') void changeFriend('add', player.userId, '친구 신청을 보냈습니다.')
  else if (id === 'cancel') void changeFriend('delete', player.userId, '친구 신청을 취소했습니다.')
  else if (id === 'requests') openFriends(player, 2)
  else if (id === 'invite') void sendInvite(player.userId)
  else {
    const room = friendRooms.value.find(room => room.hostId === player.userId)
    if (room) void joinFriend(room)
  }
}
</script>

<template>
  <section class="online-panel" aria-labelledby="online-title">
    <header class="online-heading">
      <div><p class="eyebrow">HERE TO PLAY</p><h2 id="online-title"><span class="online-dot" :class="{ live: connected }" aria-hidden="true" />지금 접속 중 <span v-if="connected" class="online-count">{{ players.length }}명</span></h2></div>
      <div class="online-tools"><button v-if="user" :disabled="loading || !!pendingUser" @click="refreshPresence()">{{ loading ? '확인 중…' : '새로고침' }}</button></div>
    </header>
    <div id="online-content">
      <p v-if="!ready" class="online-copy" role="status">로그인을 확인하고 있어요.</p>
      <div v-else-if="!user" class="online-gate"><p>로그인하면 지금 접속한 플레이어를 만날 수 있어요.<br><small>게스트도 참여할 수 있고, 친구 신청은 Google 계정 연결 후 이용할 수 있어요.</small></p><button class="hub-button hub-button-dark" @click="openLogin()">로그인하고 둘러보기</button></div>
      <template v-else>
        <p v-if="!user.googleLinked" class="online-copy">게스트로 참여 중이에요. 친구 신청을 하려면 <button class="online-link" @click="openLogin()">Google 계정을 연결하세요.</button></p>
        <p v-if="presenceError" class="online-error" role="status">{{ presenceError }}</p>
        <p v-if="relationshipError" class="online-error" role="status">{{ relationshipError }}</p>
        <p v-if="actionError" class="online-error" role="alert">{{ actionError }}</p>
        <p v-if="inviteError" class="online-error" role="alert">{{ inviteError }}</p>
        <p v-if="inviteNotice" class="online-notice" role="status">{{ inviteNotice }}</p>
        <p v-if="actionNotice" class="online-notice" role="status">{{ actionNotice }}</p>
        <p v-if="!connected && !presenceError" class="online-copy" role="status">접속자 목록에 연결하고 있어요…</p>
        <ul v-if="connected" class="online-list" aria-label="현재 접속한 플레이어">
          <li v-for="player in players" :key="player.userId">
            <div class="online-person"><strong :title="player.displayName">{{ player.displayName }}</strong><small>{{ player.game ? `${findGame(player.game)?.title} 플레이 중` : '포털 둘러보는 중' }}</small><span v-if="relationLabel(player)" class="relation-badge" :class="{ friend: relation(player) === 0 }">{{ relationLabel(player) }}</span></div>
            <OnlinePlayerMenu v-if="actions(player).length" :name="player.displayName" :actions="actions(player)" @select="selectAction(player, $event)" />
          </li>
        </ul>
        <div class="online-foot"><p>포털 접속자 기준 · 같은 계정의 여러 탭은 한 명으로 표시해요.</p></div>
      </template>
      <InviteToasts />
    </div>
  </section>
</template>

<style scoped>
.online-panel { min-width:0; background:#fff; padding:22px 16px; color:#243729; }
.online-heading { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
.online-heading .eyebrow { font-size:9px; letter-spacing:1.7px; color:#6d7d5b; }
.online-heading h2 { display:flex; align-items:center; flex-wrap:wrap; gap:9px; font-size:18px; margin:8px 0 0; }
.online-dot { width:8px; height:8px; border-radius:50%; background:#9aa192; }
.online-dot.live { background:#65992e; box-shadow:0 0 0 4px #ecf5df; }
.online-count { font-size:12px; background:#edf3df; color:#47612e; border-radius:6px; padding:4px 8px; }
.online-tools { display:flex; gap:14px; }
.online-tools button, .online-link { border:0; background:transparent; color:#4c6635; font-size:12px; cursor:pointer; padding:8px 0; }
.online-gate { display:flex; flex-direction:column; align-items:flex-start; gap:20px; margin-top:20px; font-size:14px; line-height:1.8; }
.online-gate small, .online-copy { color:#69755f; font-size:12px; }
.online-gate .hub-button { font-size:12px; flex-shrink:0; }
.online-copy { margin:16px 0 0; line-height:1.8; }
.online-list { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; list-style:none; padding:0; margin:20px 0 0; max-height:250px; overflow:auto; }
.online-list li { display:flex; align-items:center; gap:8px; border:1px solid #e6ebdd; padding:14px; border-radius:12px; }
.online-person { flex:1 1 0; min-width:0; }
.online-person strong { display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.online-person small { display:block; color:#69755f; margin-top:5px; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.relation-badge { display:inline-block; margin-top:6px; font-size:10px; padding:4px 7px; border-radius:5px; color:#657358; background:#f0f3eb; }
.relation-badge.friend { color:#375423; background:#e4f3cc; }
.online-foot { display:flex; flex-direction:column; align-items:flex-start; gap:4px; margin-top:14px; }
.online-foot p { font-size:10px; color:#737e6b; }
.online-foot button { white-space:nowrap; }
.online-error, .online-notice { padding:10px 12px; margin-top:14px; border-radius:8px; background:#fff2df; color:#835418; font-size:12px; line-height:1.6; }
.online-notice { background:#edf6df; color:#345421; }
button:disabled { opacity:.5; cursor:wait; }
button:focus-visible { outline:2px solid #6f8b43; outline-offset:3px; }
@media(max-width:720px) { .online-panel { padding:20px 16px; border-radius:18px; } }
</style>
