import { createPlayHubSdk, describeError, describeGoogleError, type PlayHubUser } from '~/lib/playhub'
import { createSessionStore, sessionKeys } from '~/lib/session-store'

export default defineNuxtPlugin({ name: 'playhub', setup(nuxtApp) {
  const config = useRuntimeConfig()
  const user = useState<PlayHubUser | null>('playhub-user', () => null)
  const busy = useState('playhub-auth-busy', () => false)
  const error = useState('playhub-auth-error', () => '')
  const errorCode = useState('playhub-auth-error-code', () => '')
  const notice = useState('playhub-auth-notice', () => '')
  const ready = useState('playhub-auth-ready', () => false)
  const origin = new URL(config.public.nakamaUrl).origin
  const preferenceKey = `playhub.auth-choice.v1:${origin}`
  const keys = sessionKeys(origin)
  let sdk: ReturnType<typeof createPlayHubSdk> | undefined
  let pending: Promise<PlayHubUser | null> | null = null
  let generation = 0
  let logoutRevision = ''
  let signingOut = false
  let initialized = false
  function remember(choice: 'device' | 'google' | 'signed-out') {
    // No tokens: this preference prevents falling back to an old guest on reload.
    window.localStorage.setItem(preferenceKey, choice)
  }
  function client() {
    if (!import.meta.client) throw new Error('Browser session required')
    checkLogout()
    if (signingOut) throw new Error('로그아웃 중입니다. 잠시 후 다시 로그인해 주세요.')
    if (!sdk) {
      const created = createPlayHubSdk({ url: config.public.nakamaUrl, serverKey: config.public.nakamaServerKey }, window.localStorage, () => {
        if (sdk !== created) return
        generation++; created.dispose(); sdk = undefined; user.value = null
        error.value = '로그인이 만료됐습니다. 다시 로그인해 주세요.'
        errorCode.value = 'SESSION_EXPIRED'
      }, createSessionStore(window.sessionStorage, window.localStorage, origin))
      sdk = created
    }
    return sdk
  }
  function clearError() { error.value = ''; errorCode.value = '' }
  function run(action: () => Promise<PlayHubUser | null>, google = false): Promise<PlayHubUser | null> {
    checkLogout()
    if (pending || busy.value) return pending || Promise.resolve(null)
    const ticket = generation
    busy.value = true; clearError(); notice.value = ''
    pending = Promise.resolve().then(async () => {
      try {
        const player = await action()
        checkLogout()
        if (ticket !== generation) return null
        user.value = player
        if (player) try { sessionStorage.removeItem('playhub.signed-out') } catch { /* Compatibility preference. */ }
        return player
      } catch (cause) {
        checkLogout()
        if (ticket === generation) {
          error.value = google ? describeGoogleError(cause) : describeError(cause)
          errorCode.value = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : ''
        }
        return null
      } finally { pending = null; busy.value = signingOut }
    })
    return pending
  }
  function login(): Promise<PlayHubUser | null> {
    checkLogout()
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
  function refreshProfile() {
    if (!user.value) return Promise.resolve(null)
    return run(() => client().getProfile())
  }
  function updateNickname(nickname: string) {
    if (!user.value) return Promise.resolve(null)
    return run(async () => {
      const player = await client().updateNickname(nickname)
      notice.value = '공개 닉네임을 저장했습니다. 게임과 랭킹에 새 이름이 표시됩니다.'
      return player
    })
  }
  async function signOut(broadcast: boolean) {
    if (signingOut) return
    signingOut = true; generation++; busy.value = true; clearError()
    notice.value = broadcast ? '' : '다른 탭에서 로그아웃했습니다.'
    const previous = sdk
    sdk = undefined; user.value = null
    try {
      if (broadcast) {
        const next = crypto.randomUUID()
        localStorage.setItem(keys.logout, next)
        logoutRevision = next
      }
      remember('signed-out')
      sessionStorage.setItem('playhub.signed-out', '1')
    } catch { error.value = '로그아웃 상태를 저장하지 못했습니다. 다른 탭에서도 로그아웃해 주세요.' }
    try {
      if (previous) await previous.logout()
      else sessionStorage.removeItem(keys.session)
    } catch {
      previous?.dispose()
      error.value = '이 탭에서는 로그아웃했지만 저장소 정리 또는 서버 세션 종료를 확인하지 못했습니다.'
    } finally { signingOut = false; busy.value = Boolean(pending) }
  }
  function checkLogout() {
    if (!import.meta.client || !initialized) return
    try {
      const latest = localStorage.getItem(keys.logout) || ''
      if (latest !== logoutRevision) {
        logoutRevision = latest
        void signOut(false)
      }
    } catch { /* Explicit storage operations report failures during login/logout. */ }
  }
  async function logout() {
    if (busy.value) return
    await signOut(true)
  }
  nuxtApp.hook('app:mounted', async () => {
    try {
      logoutRevision = localStorage.getItem(keys.logout) || ''
      initialized = true
      const choice = localStorage.getItem(preferenceKey)
      const signedOut = sessionStorage.getItem('playhub.signed-out') === '1'
      if (signedOut || choice === 'signed-out') sessionStorage.removeItem(keys.session)
      else await run(async () => {
        const active = client()
        const restored = await active.restoreSession()
        if (restored) return restored
        if (choice === 'google') { notice.value = 'Google로 다시 로그인해 기록을 이어가세요.'; return null }
        if (active.hasGuest()) return active.loginGuest()
        return null
      })
    } catch { error.value = '로그인 정보를 읽지 못했습니다. 브라우저 저장소 설정을 확인해 주세요.' }
    finally { ready.value = true }
  })
  if (import.meta.client) {
    const onStorage = (event: StorageEvent) => { if (event.storageArea === localStorage && (event.key === keys.logout || event.key === null)) checkLogout() }
    const onVisible = () => { if (document.visibilityState === 'visible') checkLogout() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', checkLogout)
    document.addEventListener('visibilitychange', onVisible)
    if (import.meta.hot) import.meta.hot.dispose(() => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', checkLogout)
      document.removeEventListener('visibilitychange', onVisible)
      sdk?.dispose()
    })
  }
  return { provide: { playhub: { user, busy, error, errorCode, notice, ready, login, loginGoogle, linkGoogle, logout, client, clearError, refreshProfile, updateNickname } } }
} })
