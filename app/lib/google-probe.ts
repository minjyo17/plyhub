import { Client } from '@heroiclabs/nakama-js'

export function googleClientIdConfigured(value: string): boolean {
  return /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(value)
}

// Step 1 diagnostic only: no portal session, linking, score writes, or token persistence.
export async function probeGoogleLogin(options: { url: string; serverKey: string; credential: string; create: boolean }) {
  const url = new URL(options.url)
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('LOCAL_SERVER_REQUIRED')
  }
  const client = new Client(options.serverKey, url.hostname, url.port || (url.protocol === 'https:' ? '443' : '80'), url.protocol === 'https:', 10000, false)
  const session = await client.authenticateGoogle(options.credential, options.create)
  let result: { userId: string; googleLinked: boolean }
  try {
    const account = await client.getAccount(session)
    if (!account.user?.id || !account.user.google_id) throw new Error('GOOGLE_ACCOUNT_MISSING')
    result = { userId: account.user.id, googleLinked: true }
  } finally {
    // End only this temporary diagnostic session. Do not touch the portal's guest identity.
    await client.sessionLogout(session, session.token, session.refresh_token || '')
  }
  return result
}
