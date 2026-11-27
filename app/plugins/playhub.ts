import { createPlayHubSdk, describeError, describeGoogleError, type PlayHubUser } from '~/lib/playhub'

export default defineNuxtPlugin(nuxtApp => {
  const config = useRuntimeConfig()
  const user = useState<PlayHubUser | null>('playhub-user', () => null)
  const busy = useState('playhub-auth-busy', () => false)
  const error = useState('playhub-auth-error', () => '')
  const errorCode = useState('playhub-auth-error-code', () => '')
  const notice = useState('playhub-auth-notice', () => '')
  const ready = useState('playhub-auth-ready', () => false)
  const preferenceKey = `playhub.auth-choice.v1:${new URL(config.public.nakamaUrl).origin}`
  let sdk: ReturnType<typeof createPlayHubSdk> | undefined
  let pending: Promise<PlayHubUser | null> | null = null
  function remember(choice: 'device' | 'google' | 'signed-out') {
    // No tokens: this preference only prevents switching back to an old guest on reload.
    window.localStorage.setItem(preferenceKey, choice)
  }
  function client() {
    if (!import.meta.client) throw new Error('Browser session required')
    if (!sdk) {
      const created = createPlayHubSdk({ url: config.public.nakamaUrl, serverKey: config.public.nakamaServerKey }, window.localStorage, () => {
        if (sdk !== created) return
        created.dispose(); sdk = undefined; user.value = null
        error.value = '로그인이 만료됐습니다. 다시 로그인해 주세요.'
        errorCode.value = 'SESSION_EXPIRED'
      })
      sdk = created
    }
    return sdk
  }
  function clearError() { error.value = ''; errorCode.value = '' }
  function run(action: () => Promise<PlayHubUser>, google = false): Promise<PlayHubUser | null> {
    if (pending || busy.value) return pending || Promise.resolve(null)
    busy.value = true; clearError(); notice.value = ''
    pending = Promise.resolve().then(async () => {
      try {
        const player = await action()
        user.value = player
        try { sessionStorage.removeItem('playhub.signed-out') } catch { /* Compatibility preference. */ }
        return player
      } catch (cause) {
        error.value = google ? describeGoogleError(cause) : describeError(cause)
        errorCode.value = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : ''
        return null
      } finally { busy.value = false; pending = null }
    })
    return pending
  }
  function login(): Promise<PlayHubUser | null> {
    if (user.value) return Promise.resolve(user.value)
    return run(async () => { remember('device'); return client().loginGuest() })
  }
  function loginGoogle(credential: string): Promise<PlayHubUser | null> {
    if (user.value) return Promise.resolve(null)
    return run(async () => { remember('google'); return client().loginGoogle(credential) }, true)
  }
  function linkGoogle(credential: string): Promise<PlayHubUser | null> {
    if (!user.value || user.value.googleLinked) return Promise.resolve(null)
    return run(async () => {
      const player = await client().linkGoogle(credential)
      notice.value = 'Google 계정을 연결했습니다. 기존 계정과 게임 기록이 유지됩니다.'
      return player
    }, true)
  }
  async function logout() {
    if (busy.value) return
    // Persist the user's intent before clearing local state.
    try { remember('signed-out'); sessionStorage.setItem('playhub.signed-out', '1') }
    catch { error.value = '로그아웃 상태를 저장하지 못했습니다. 브라우저 저장소 설정을 확인해 주세요.'; return }
    busy.value = true; clearError(); notice.value = ''
    const previous = sdk
    sdk = undefined; user.value = null
    try { await previous?.logout() }
    catch { error.value = '이 브라우저에서는 로그아웃했지만 서버 세션 종료를 확인하지 못했습니다.' }
    finally { busy.value = false }
  }
  nuxtApp.hook('app:mounted', async () => {
    try {
      const choice = window.localStorage.getItem(preferenceKey)
      let signedOut = false
      try { signedOut = sessionStorage.getItem('playhub.signed-out') === '1' } catch { /* Compatibility preference. */ }
      if (!signedOut && choice !== 'signed-out') {
        if (choice === 'google') notice.value = 'Google로 다시 로그인해 기록을 이어가세요.'
        else if (client().hasGuest()) await login()
      }
    } catch (cause) { error.value = describeError(cause) }
    finally { ready.value = true }
  })
  return { provide: { playhub: { user, busy, error, errorCode, notice, ready, login, loginGoogle, linkGoogle, logout, client, clearError } } }
})
