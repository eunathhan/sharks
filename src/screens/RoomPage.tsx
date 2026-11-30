import { useState } from 'react'
import { configured, rpc } from '../lib/api'
import { clearSession, getProfile, getSavedSession, getSession, saveProfile, saveSession } from '../lib/session'
import type { Session } from '../lib/types'
import { Logo, Panel } from '../components/pixel'
import { ProfilePicker } from './Home'
import { Game } from './Game'
import { play } from '../lib/sound'

export function RoomPage({ code }: { code: string }) {
  const [session, setSession] = useState<Session | null>(() => getSession(code))
  if (session) return <Game key={session.token} session={session} onLeave={(forget) => { clearSession(code, forget); setSession(null); if (forget) location.hash = '#/' }} />
  return <JoinForm code={code} onJoined={setSession} />
}

function JoinForm({ code, onJoined }: { code: string; onJoined: (s: Session) => void }) {
  const [profile, setProfile] = useState(getProfile)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saved = getSavedSession(code)

  async function join(token: string | null) {
    if (!token && profile.nickname.trim().length < 2) { setError('Digite um apelido com pelo menos 2 letras.'); return }
    setBusy(true); setError(null)
    try {
      saveProfile(profile)
      const r = await rpc<{ room_id: string; code: string; token: string; player_id: string }>('join_room', {
        p_code: code, p_nickname: profile.nickname || saved?.nickname || 'Shark', p_avatar: profile.avatar, p_token: token,
      })
      const s: Session = { roomId: r.room_id, token: r.token, playerId: r.player_id, code: r.code, nickname: token ? saved?.nickname : profile.nickname }
      saveSession(s)
      play('coin')
      onJoined(s)
    } catch (e) {
      setError((e as Error).message)
      if (token) clearSession(code, true)
    } finally { setBusy(false) }
  }

  return (
    <div className="max-w-lg mx-auto px-3 py-10">
      <div className="flex justify-center mb-6"><a href="#/"><Logo /></a></div>
      <Panel title={`Convite para a sala ${code}`}>
        {!configured && <p className="text-danger mb-3">Servidor não configurado.</p>}
        {error && <p className="text-danger mb-3 anim-shake" role="alert">⚠ {error}</p>}
        {saved && (
          <div className="bg-ink/60 p-3 mb-4">
            <p className="mb-2">Você já esteve nesta sala como <b className="text-gold">{saved.nickname || 'Shark'}</b>.</p>
            <button className="btn btn-gold w-full" disabled={busy} onClick={() => void join(saved.token)}>↻ Reconectar como {saved.nickname || 'Shark'}</button>
          </div>
        )}
        <ProfilePicker nickname={profile.nickname} avatar={profile.avatar} onChange={setProfile} />
        <button className="btn btn-lg w-full mt-4" disabled={busy || !configured} onClick={() => void join(null)}>Entrar no tanque</button>
        <a href="#/" className="block text-center text-muted mt-3 underline">voltar ao início</a>
      </Panel>
    </div>
  )
}
