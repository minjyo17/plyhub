<script setup lang="ts">
import { findGame } from '~/lib/games'
const { user } = usePlayHub()
const { gameInvites, inviteLoadError } = usePresenceState()
const { inviteBusy, inviteError, respondInvite } = useGameInvites()
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval>
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))
</script>
<template>
  <section v-if="user?.googleLinked" class="invite-stack" aria-label="받은 게임 초대" aria-live="polite">
    <p v-if="inviteLoadError || inviteError" class="invite-error" role="alert">{{ inviteError || inviteLoadError }}</p>
    <article v-for="invitation in gameInvites" :key="invitation.id" class="invite-toast">
      <button class="dismiss" :aria-label="`${invitation.fromName}님의 게임 초대 닫기`" :disabled="inviteBusy" @click="respondInvite(invitation, false)">×</button>
      <span class="invite-kicker">GAME INVITE</span>
      <strong>{{ invitation.fromName }}님의 초대</strong>
      <p>{{ findGame(invitation.room.gameId)?.title }} · 함께 한 판 해요!</p>
      <small v-if="invitation.expiresAt <= now">만료된 초대예요. 새 초대를 요청해 주세요.</small>
      <template v-else><small>수락하면 현재 게임에서 초대받은 방으로 이동해요.</small><button class="accept" :disabled="inviteBusy" @click="respondInvite(invitation, true)">수락하고 참여 ↗</button></template>
    </article>
  </section>
</template>
<style scoped>
.invite-stack { display:grid; gap:12px; margin-top:18px; }
.invite-stack:empty { display:none; }
.invite-toast { position:relative; padding:18px; background:#f0f7e3; border:1px solid #cddfaf; border-radius:14px; box-shadow:0 5px 14px #3046240a; }
.invite-kicker { display:block; font-size:9px; color:#678247; letter-spacing:1.5px; margin-bottom:10px; }
.invite-toast strong { display:block; padding-right:18px; font-size:14px; overflow-wrap:anywhere; }
p { margin:8px 0; font-size:12px; line-height:1.6; } small { display:block; color:#667359; font-size:11px; line-height:1.7; }
button { cursor:pointer; border:0; border-radius:8px; } button:disabled { opacity:.5; cursor:wait; }
.dismiss { position:absolute; top:8px; right:8px; width:32px; height:32px; background:transparent; font-size:23px; color:#5d7150; }
.accept { width:100%; margin-top:14px; background:#283e2b; color:white; padding:11px; font-size:12px; font-weight:650; }
.invite-error { color:#984825; background:#fff1e5; padding:12px; border-radius:8px; }
button:focus-visible { outline:2px solid #78954d; outline-offset:3px; }
</style>
