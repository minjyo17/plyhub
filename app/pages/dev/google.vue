<script setup lang="ts">
import { googleClientIdConfigured, probeGoogleLogin } from '~/lib/google-probe'

// A local development diagnostic; production requests must not expose this UI.
if (!import.meta.dev) throw createError({ statusCode: 404, statusMessage: 'Not found' })
useHead({ title: 'Google 인증 검증 · PlayHub', meta: [{ name: 'robots', content: 'noindex' }, { name: 'referrer', content: 'no-referrer-when-downgrade' }] })
const config = useRuntimeConfig()
const clientId = String(config.public.googleClientId)
const configured = googleClientIdConfigured(clientId)
const button = ref<HTMLElement | null>(null)
const loading = ref(false)
const busy = ref(false)
const allowCreate = ref(false)
const message = ref('')
const error = ref('')
const result = ref<{ userId: string; googleLinked: boolean } | null>(null)
let active = true
let script: HTMLScriptElement | undefined
let timeout: ReturnType<typeof setTimeout> | undefined
interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void; auto_select: boolean; ux_mode: string }): void
  renderButton(element: HTMLElement, options: { theme: string; size: string; text: string }): void
  cancel(): void
}
function googleId() { return (window as Window & { google?: { accounts: { id: GoogleId } } }).google?.accounts.id }
async function verify(response: { credential: string }) {
  if (!active || busy.value) return
  busy.value = true; error.value = ''; result.value = null
  message.value = 'Nakama에서 Google 인증을 확인하고 있습니다.'
  try {
    const checked = await probeGoogleLogin({ url: String(config.public.nakamaUrl), serverKey: String(config.public.nakamaServerKey), credential: response.credential, create: allowCreate.value })
    if (!active) return
    result.value = checked
    message.value = 'Google 인증 → Nakama 세션 발급 → 계정 조회 → 테스트 세션 종료까지 성공했습니다.'
  } catch (cause) {
    if (!active) return
    const status = typeof cause === 'object' && cause !== null && 'status' in cause ? cause.status : undefined
    error.value = cause instanceof Error && cause.message === 'LOCAL_SERVER_REQUIRED'
      ? '이 검증 화면에서는 localhost 또는 127.0.0.1의 Nakama만 사용합니다.'
      : status === 404 ? '연결된 계정이 없습니다. 별도 테스트 계정 생성을 허용하거나 다음 단계의 게스트 연결 구현 후 다시 검증하세요.'
      : '검증을 완료하지 못했습니다. Client ID, 서버 설정, 네트워크와 Nakama 실행 상태를 확인하세요. 자동 재시도하지 않습니다.'
    message.value = ''
  } finally { if (active) busy.value = false }
}
function prepare() {
  if (!configured || loading.value || !active) return
  loading.value = true; error.value = ''
  const render = () => {
    if (timeout) clearTimeout(timeout)
    if (!active) return
    const api = googleId()
    if (!api || !button.value) { loading.value = false; error.value = 'Google 로그인 도구를 준비하지 못했습니다.'; return }
    api.initialize({ client_id: clientId, callback: response => { void verify(response) }, auto_select: false, ux_mode: 'popup' })
    button.value.replaceChildren()
    api.renderButton(button.value, { theme: 'outline', size: 'large', text: 'signin_with' })
    loading.value = false
  }
  if (googleId()) { render(); return }
  script?.remove()
  script = document.createElement('script')
  script.src = 'https://accounts.google.com/gsi/client'
  script.async = true
  script.onload = render
  const fail = () => {
    if (timeout) clearTimeout(timeout)
    if (!active) return
    loading.value = false
    error.value = 'Google 로그인 도구를 불러오지 못했습니다. 네트워크·콘텐츠 차단 설정을 확인한 후 다시 준비하세요.'
    if (script) { script.onload = null; script.onerror = null; script.remove() }
  }
  script.onerror = fail
  timeout = setTimeout(fail, 15000)
  document.head.appendChild(script)
}
onBeforeUnmount(() => {
  active = false
  if (timeout) clearTimeout(timeout)
  googleId()?.cancel()
  if (script) { script.onload = null; script.onerror = null; script.remove() }
})
</script>
<template>
  <main id="main-content" class="google-check">
    <p class="eyebrow">SPRINT 2 · STEP 1</p>
    <h1>Google 인증 연결 검증</h1>
    <p>로컬 개발 전용 화면입니다. 포털 로그인과 게스트 계정 연결은 다음 단계에서 구현합니다.</p>
    <section class="card">
      <h2>설정 확인</h2>
      <dl><dt>Google Client ID</dt><dd>{{ configured ? clientId : '미설정 — .env의 NUXT_PUBLIC_GOOGLE_CLIENT_ID를 입력하세요.' }}</dd><dt>Nakama</dt><dd>{{ config.public.nakamaUrl }}</dd></dl>
      <p>Google Cloud에 <code>http://localhost:3317</code>을 등록하고 이 화면도 해당 주소로 열어주세요.</p>
      <p>Client ID 변경 후에는 Nuxt와 Nakama를 모두 재시작해야 합니다.</p>
    </section>
    <section class="card" :aria-busy="busy || loading">
      <h2>실제 Google 계정으로 확인</h2>
      <p>Google 버튼에서 인증하면 ID 토큰을 Nakama에 전달합니다. 토큰은 화면·로그·브라우저 저장소에 남기지 않습니다.</p>
      <label class="create-option"><input v-model="allowCreate" type="checkbox" :disabled="busy"> 별도 Google 테스트 계정 생성을 허용합니다.</label>
      <p class="field-hint">기본값은 기존 계정 로그인만 허용합니다. 체크하면 새 Nakama 계정이 생길 수 있으며 현재 게스트 기록은 연결되지 않습니다. 게스트 연결을 검증할 계정과 다른 테스트용 Google 계정을 사용하세요.</p>
      <button class="button primary" :disabled="!configured || loading || busy" @click="prepare">{{ loading ? 'Google 도구 준비 중…' : 'Google 로그인 버튼 준비' }}</button>
      <div ref="button" class="google-button" :inert="busy" />
      <p v-if="message" role="status">{{ message }}</p>
      <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
      <p v-if="result" class="feedback success">검증 성공 · 사용자 ID: {{ result.userId }}</p>
    </section>
    <NuxtLink to="/">포털로 돌아가기</NuxtLink>
  </main>
</template>
<style scoped>
.google-check { max-width: 800px; margin: 0 auto; padding: 48px 24px; }
h1 { margin: 12px 0; } h2 { margin-bottom: 16px; }
.card { margin: 24px 0; padding: 24px; }
p { line-height: 1.8; } dd { margin: 4px 0 18px; overflow-wrap: anywhere; }
dt { font-weight: 700; } .create-option { display: flex; gap: 10px; margin-top: 16px; }
.google-button { margin-top: 20px; } .feedback { overflow-wrap: anywhere; }
</style>
