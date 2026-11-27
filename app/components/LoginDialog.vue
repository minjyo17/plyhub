<script setup lang="ts">
const { user, busy, error, errorCode, login, loginGoogle, linkGoogle, logout, clearError, loginOpen, afterLogin } = usePlayHub()
const dialog = ref<HTMLDialogElement | null>(null)
const linking = computed(() => !!user.value && !user.value.googleLinked)
watch(loginOpen, open => { if (open) dialog.value?.showModal(); else dialog.value?.close() })
function close() { if (busy.value) return; loginOpen.value = false; afterLogin.value = null }
function cancel(event: Event) { if (busy.value) { event.preventDefault(); return }; close() }
async function finish(player: unknown) {
  if (!player || !loginOpen.value) return
  const destination = afterLogin.value
  close()
  if (destination) await navigateTo(destination)
}
async function signInGuest() { await finish(await login()) }
async function signInGoogle(credential: string) {
  if (!loginOpen.value || busy.value) return
  await finish(await (linking.value ? linkGoogle(credential) : loginGoogle(credential)))
}
async function switchAccount() {
  await logout()
  if (!user.value && !error.value) clearError()
}
</script>
<template>
  <dialog ref="dialog" class="login-dialog" aria-labelledby="login-title" @cancel="cancel" @close="close" @click="event => { if (event.target === dialog) close() }">
    <div class="login-content">
      <button class="dialog-close" aria-label="로그인 창 닫기" :disabled="busy" @click="close">×</button>
      <span class="login-symbol" aria-hidden="true">P<span>↗</span></span>
      <p class="eyebrow">WELCOME TO PLAYHUB</p>
      <h2 id="login-title">{{ linking ? '내 기록, Google로 이어가세요.' : '나의 다음 기록을 위해.' }}</h2>
      <p class="login-copy">{{ linking ? '지금 게스트 계정에 Google을 연결합니다. 기존 점수와 순위는 그대로 유지돼요.' : 'Google 계정으로 기록을 이어가거나, 게스트로 가볍게 시작하세요.' }}</p>
      <GoogleSignInButton v-if="loginOpen && (!user || linking)" :key="user?.userId || 'sign-in'" :disabled="busy" @credential="signInGoogle" />
      <template v-if="!user">
        <p class="login-divider">또는</p>
        <button class="hub-button hub-button-outline" :disabled="busy" @click="signInGuest">게스트로 시작 <span aria-hidden="true">→</span></button>
      </template>
      <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
      <div v-if="linking && errorCode === 'GOOGLE_CONFLICT'" class="conflict-actions">
        <p>기존 Google 계정으로 이동하면 현재 게스트 기록은 합쳐지지 않습니다. 진행 중인 게임도 종료돼요.</p>
        <button class="hub-button hub-button-outline" :disabled="busy" @click="switchAccount">로그아웃하고 Google로 로그인</button>
        <button class="ranking-retry" :disabled="busy" @click="close">현재 계정 유지</button>
      </div>
      <p class="login-note">{{ linking ? '다른 PlayHub 계정에 연결되지 않은 Google 계정을 선택해 주세요.' : '게스트 기록은 이 브라우저에 연결됩니다. 나중에 Google을 연결하면 다른 기기에서도 이어갈 수 있어요.' }}</p>
      <p v-if="!linking" class="login-note">이 탭에서는 새로고침해도 로그인이 유지됩니다. 로그아웃하면 같은 사이트의 다른 탭에도 반영됩니다.</p>
    </div>
  </dialog>
</template>
<style scoped>
.login-dialog { border:0; padding:0; width:min(440px, calc(100% - 32px)); border-radius:24px; color:#202820; box-shadow:0 30px 100px #0004; }
.login-dialog::backdrop { background:#10191099; backdrop-filter:blur(5px); }
.login-content { position:relative; padding:42px 32px 30px; text-align:center; }
.dialog-close { position:absolute; right:16px; top:12px; width:36px; height:36px; border:0; background:transparent; font-size:28px; color:#677166; cursor:pointer; }
.login-symbol { display:inline-block; position:relative; padding:12px 20px; border-radius:17px; background:#d9f589; font-size:36px; font-weight:900; margin-bottom:26px; transform:rotate(-6deg); }
.login-symbol span { position:absolute; bottom:-6px; right:-10px; background:#202820; color:white; border-radius:50%; font-size:19px; padding:4px 9px; }
.login-content h2 { font-size:26px; margin-top:10px; }
.login-copy { font-size:14px; color:#677166; line-height:1.9; margin:18px 0 26px; }
.login-content .hub-button { width:100%; }
.login-note { color:#899085; font-size:12px; line-height:1.8; margin-top:20px; }
.login-divider { color:#899085; font-size:12px; margin:14px 0; }
.conflict-actions { margin-top:16px; padding:14px; background:#f5f6f1; border-radius:12px; font-size:12px; line-height:1.7; }
.conflict-actions .hub-button { margin:12px 0; font-size:12px; }
</style>
