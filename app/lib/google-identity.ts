// Google Identity Services is loaded only when the user opens the login dialog.
export type GoogleCredential = { credential: string }
export interface GoogleIdentity {
  initialize(options: { client_id: string; callback: (response: GoogleCredential) => void; nonce: string; auto_select: boolean; ux_mode: 'popup' }): void
  renderButton(element: HTMLElement, options: { theme: 'outline'; size: 'large'; text: 'continue_with'; width: number }): void
  cancel(): void
}
let pending: Promise<GoogleIdentity> | undefined
function current() { return (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id }
export function loadGoogleIdentity(): Promise<GoogleIdentity> {
  const api = current()
  if (api) return Promise.resolve(api)
  if (pending) return pending
  pending = new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement('script')
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => { clearTimeout(timer); script.onload = null; script.onerror = null }
    const fail = () => { cleanup(); script.remove(); reject(new Error('Google 로그인 도구를 불러오지 못했습니다. 네트워크 또는 콘텐츠 차단 설정을 확인해 주세요.')) }
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => { const loaded = current(); if (!loaded) { fail(); return }; cleanup(); resolve(loaded) }
    script.onerror = fail
    timer = setTimeout(fail, 15000)
    document.head.appendChild(script)
  }).catch(error => { pending = undefined; throw error })
  return pending
}
// The server validates signature/audience/expiry. Here nonce only binds a popup to its dialog.
export function credentialMatchesNonce(credential: string, nonce: string): boolean {
  try {
    const part = credential.split('.')[1]
    if (!part) return false
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    return claims.nonce === nonce
  } catch { return false }
}
