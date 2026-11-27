export type SavedSession = { token: string; refreshToken: string; authMethod: 'device' | 'google' }
export type SessionPersistence = {
  read(): SavedSession | null
  write(session: SavedSession): void
  clear(): void
  isCurrent(): boolean
}
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function sessionKeys(origin: string) {
  return { session: `playhub.session.v1:${origin}`, logout: `playhub.logout.v1:${origin}` }
}

// Tokens stay in this tab. Only the logout revision is shared between tabs.
export function createSessionStore(tab: StorageAccess, shared: StorageAccess, origin: string): SessionPersistence {
  const keys = sessionKeys(origin)
  const revision = shared.getItem(keys.logout) || ''
  const isCurrent = () => (shared.getItem(keys.logout) || '') === revision
  const clear = () => tab.removeItem(keys.session)
  return {
    isCurrent, clear,
    read() {
      const raw = tab.getItem(keys.session)
      if (!raw) return null
      try {
        const data = JSON.parse(raw)
        if (data.version !== 1 || typeof data.token !== 'string' || !data.token ||
          typeof data.refreshToken !== 'string' || !['device', 'google'].includes(data.authMethod) ||
          typeof data.logoutRevision !== 'string') throw new Error('Invalid session')
        if (!isCurrent() || data.logoutRevision !== revision) { clear(); return null }
        return { token: data.token, refreshToken: data.refreshToken, authMethod: data.authMethod }
      } catch {
        clear()
        throw new Error('저장된 로그인 정보를 읽지 못했습니다. 다시 로그인해 주세요.')
      }
    },
    write(session) {
      if (!isCurrent()) throw new Error('다른 탭에서 로그아웃했습니다. 다시 로그인해 주세요.')
      tab.setItem(keys.session, JSON.stringify({ version: 1, ...session, logoutRevision: revision }))
    },
  }
}
