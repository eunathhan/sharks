import type { Session } from './types'

// sessionStorage: sessão desta aba (permite várias abas = vários jogadores).
// localStorage: última sessão por sala, para oferecer reconexão depois de fechar o navegador.
const key = (code: string) => `sharks:sess:${code.toUpperCase()}`

export function getSession(code: string): Session | null {
  try { return JSON.parse(sessionStorage.getItem(key(code)) || 'null') } catch { return null }
}
export function getSavedSession(code: string): Session | null {
  try { return JSON.parse(localStorage.getItem(key(code)) || 'null') } catch { return null }
}
export function saveSession(s: Session) {
  sessionStorage.setItem(key(s.code), JSON.stringify(s))
  localStorage.setItem(key(s.code), JSON.stringify(s))
}
export function clearSession(code: string, alsoSaved = false) {
  sessionStorage.removeItem(key(code))
  if (alsoSaved) localStorage.removeItem(key(code))
}

export function getProfile(): { nickname: string; avatar: number } {
  try {
    const p = JSON.parse(localStorage.getItem('sharks:profile') || 'null')
    if (p) return p
  } catch { /* vazio */ }
  return { nickname: '', avatar: Math.floor(Math.random() * 8) }
}
export function saveProfile(p: { nickname: string; avatar: number }) {
  localStorage.setItem('sharks:profile', JSON.stringify(p))
}

export const inviteLink = (code: string) => `${location.origin}${location.pathname}#/s/${code}`
