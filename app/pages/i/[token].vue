<script setup lang="ts">
import { describeError } from '~/lib/playhub'
import { findGame } from '~/lib/games'
const route = useRoute()
const { ready, user, client, openLogin } = usePlayHub()
const error = ref('')
const joining = ref(false)
let revision = 0
useHead({ title: '게임 초대 · PlayHub', meta: [{ name:'robots', content:'noindex, nofollow' }, { name:'referrer', content:'no-referrer' }] })
async function join() {
  const ticket = ++revision
  error.value = ''; joining.value = false
  if (!ready.value || !user.value) return
  const token = String(route.params.token)
  if (!/^[0-9a-f]{32}$/.test(token)) { error.value = '올바르지 않은 초대 링크입니다.'; return }
  joining.value = true
  try {
    const { room } = await client().resolveRoomLink(token)
    if (ticket !== revision) return
    if (!findGame(room.gameId)?.multiplayer) throw new Error('지원하지 않는 게임입니다.')
    await navigateTo({ path:`/play/${room.gameId}`, query:{ invite:token } }, { replace:true })
  } catch (cause) { if (ticket === revision) error.value = describeError(cause) }
  finally { if (ticket === revision) joining.value = false }
}
watch([ready, () => user.value?.userId, () => route.params.token], () => { if (import.meta.client) void join() })
onMounted(join)
onBeforeUnmount(() => { revision++ })
</script>
<template>
  <main id="main-content" class="invite-landing"><p class="eyebrow">YOU'RE INVITED</p><h1>함께 한 판, 시작할까요?</h1>
    <p v-if="!ready || joining" role="status">초대받은 방으로 연결하고 있어요…</p>
    <template v-else-if="!user"><p>로그인하면 초대받은 방으로 바로 입장해요.<br>게스트로도 참여할 수 있어요.</p><button class="hub-button hub-button-dark" @click="openLogin(route.fullPath)">로그인하고 참여</button></template>
    <template v-else-if="error"><p class="feedback error" role="alert">{{ error }}</p><button class="hub-button hub-button-outline" @click="join">다시 확인</button></template>
    <NuxtLink class="back-link" to="/">포털로 돌아가기 →</NuxtLink>
  </main>
</template>
<style scoped>
.invite-landing { max-width:660px; padding:80px 30px; margin:auto; text-align:center; } h1 { font-size:30px; margin:20px 0; } p { font-size:14px; line-height:1.9; margin-bottom:24px; color:#617154; } .back-link { display:block; margin-top:26px; }
</style>
