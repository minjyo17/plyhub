<script setup lang="ts">
import { googleClientIdConfigured } from '~/lib/google-probe'
import { credentialMatchesNonce, loadGoogleIdentity } from '~/lib/google-identity'
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ credential: [token: string] }>()
const clientId = String(useRuntimeConfig().public.googleClientId)
const configured = googleClientIdConfigured(clientId)
const element = ref<HTMLElement | null>(null)
const loading = ref(false)
const error = ref('')
let alive = true
let attempt = 0
async function render() {
  const ticket = ++attempt
  if (!configured || !element.value) return
  loading.value = true; error.value = ''
  try {
    const google = await loadGoogleIdentity()
    if (!alive || ticket !== attempt || !element.value) return
    const nonce = crypto.randomUUID()
    // Each new dialog resets the GIS receiver. Old popups are ignored by nonce and lifetime.
    google.initialize({ client_id: clientId, nonce, auto_select: false, ux_mode: 'popup', callback(response) {
      if (!alive || ticket !== attempt || props.disabled || !credentialMatchesNonce(response.credential, nonce)) return
      emit('credential', response.credential)
    } })
    element.value.replaceChildren()
    google.renderButton(element.value, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(element.value.clientWidth || 320, 400) })
  } catch (cause) {
    if (alive && ticket === attempt) error.value = cause instanceof Error ? cause.message : 'Google 로그인을 준비하지 못했습니다.'
  } finally { if (alive && ticket === attempt) loading.value = false }
}
onMounted(render)
onBeforeUnmount(() => { alive = false; attempt++ })
</script>
<template>
  <div class="google-sign-in" :aria-busy="loading || disabled">
    <p v-if="!configured" class="field-hint">Google 로그인 준비 중입니다. 지금은 게스트로 시작할 수 있어요.</p>
    <p v-if="loading" role="status" class="field-hint">Google 로그인 준비 중…</p>
    <div ref="element" :inert="disabled || loading" class="google-button-slot" />
    <p v-if="disabled" class="field-hint" role="status">계정을 확인하고 있어요…</p>
    <div v-if="error" class="feedback error" role="alert"><p>{{ error }}</p><button type="button" class="ranking-retry" :disabled="disabled || loading" @click="render">다시 불러오기</button></div>
    <p v-if="configured && !loading && !error" class="google-help">Google 창을 닫았다면 버튼을 다시 눌러주세요.</p>
  </div>
</template>
<style scoped>
.google-sign-in { width:100%; margin:22px 0 16px; }
.google-button-slot { min-height:0; display:flex; justify-content:center; }
.google-help { font-size:11px; color:#788273; margin-top:10px; }
</style>
