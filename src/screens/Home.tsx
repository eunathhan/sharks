import { useEffect, useState } from 'react'
import { configured, rpc } from '../lib/api'
import { DEFAULT_SETTINGS, brlShort } from '../lib/format'
import { getProfile, saveProfile, saveSession } from '../lib/session'
import type { PublicRoom } from '../lib/types'
import { Logo, Panel, SharkAvatar, SHARK_SKINS } from '../components/pixel'
import { RoomSettingsForm, type RoomForm } from '../components/RoomSettingsForm'
import { play } from '../lib/sound'

export function ProfilePicker({ nickname, avatar, onChange }: { nickname: string; avatar: number; onChange: (p: { nickname: string; avatar: number }) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-col items-center">
        <SharkAvatar skin={avatar} size={72} className="anim-bob" />
        <div className="flex">
          <button type="button" className="btn btn-sm btn-ghost !px-2" aria-label="Avatar anterior" onClick={() => { play('click'); onChange({ nickname, avatar: (avatar + 7) % 8 }) }}>◀</button>
          <button type="button" className="btn btn-sm btn-ghost !px-2" aria-label="Próximo avatar" onClick={() => { play('click'); onChange({ nickname, avatar: (avatar + 1) % 8 }) }}>▶</button>
        </div>
        <span className="text-base text-muted">{SHARK_SKINS[avatar].name}</span>
      </div>
      <label className="flex-1">
        <span className="label">Seu apelido</span>
        <input className="input" placeholder="Ex.: Tubarão Rei" maxLength={16} value={nickname} onChange={(e) => onChange({ nickname: e.target.value, avatar })} />
      </label>
    </div>
  )
}

export function Home() {
  const [profile, setProfile] = useState(getProfile)
  const [rooms, setRooms] = useState<PublicRoom[] | null>(null)
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<RoomForm>({ name: '', is_public: true, max_players: 5, settings: DEFAULT_SETTINGS })

  useEffect(() => { saveProfile(profile) }, [profile])

  useEffect(() => {
    if (!configured) return
    let alive = true
    const load = () => rpc<PublicRoom[]>('list_public_rooms').then((r) => alive && setRooms(r)).catch(() => alive && setRooms([]))
    void load()
    const t = setInterval(load, 5000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  const needNick = () => {
    if (profile.nickname.trim().length < 2) { setError('Digite um apelido com pelo menos 2 letras.'); return true }
    return false
  }

  async function join(c: string) {
    if (needNick()) return
    const roomCode = c.trim().toUpperCase()
    if (roomCode.length < 4) { setError('Digite o código da sala.'); return }
    setBusy(true); setError(null)
    try {
      const r = await rpc<{ room_id: string; code: string; token: string; player_id: string }>('join_room', {
        p_code: roomCode, p_nickname: profile.nickname, p_avatar: profile.avatar, p_token: null,
      })
      saveSession({ roomId: r.room_id, token: r.token, playerId: r.player_id, code: r.code, nickname: profile.nickname })
      play('coin')
      location.hash = `#/s/${r.code}`
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  async function create() {
    if (needNick()) return
    setBusy(true); setError(null)
    try {
      const r = await rpc<{ room_id: string; code: string; token: string; player_id: string }>('create_room', {
        p_nickname: profile.nickname, p_avatar: profile.avatar,
        p_name: form.name.trim() || `Tanque de ${profile.nickname.trim()}`,
        p_is_public: form.is_public, p_max_players: form.max_players, p_settings: form.settings,
      })
      saveSession({ roomId: r.room_id, token: r.token, playerId: r.player_id, code: r.code, nickname: profile.nickname })
      play('deal')
      location.hash = `#/s/${r.code}`
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-5xl mx-auto px-3 py-6 sm:py-10">
      <header className="flex flex-col items-center gap-3 mb-8 text-center">
        <Logo />
        <p className="text-2xl text-muted">Invista, negocie e domine o tanque. Multiplayer de 4 a 5 Sharks.</p>
      </header>

      {!configured && <SetupNotice />}

      {error && <div className="panel !bg-danger/20 p-3 mb-4 text-danger anim-shake" role="alert">⚠ {error}</div>}

      <div className="grid md:grid-cols-2 gap-4">
        <Panel title="Seu Shark">
          <ProfilePicker nickname={profile.nickname} avatar={profile.avatar} onChange={setProfile} />
          <div className="mt-4 grid gap-2">
            <button className="btn btn-gold btn-lg" disabled={!configured || busy} onClick={() => { play('click'); setCreating((v) => !v) }}>
              ＋ Criar sala
            </button>
            <form className="flex items-stretch" onSubmit={(e) => { e.preventDefault(); void join(code) }}>
              <input className="input !w-auto flex-1 uppercase font-pixel !text-sm" placeholder="CÓDIGO" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} aria-label="Código da sala" />
              <button className="btn btn-blue" disabled={!configured || busy}>Entrar em uma sala</button>
            </form>
          </div>
        </Panel>

        <Panel title="Salas públicas">
          {!configured ? <p className="text-muted">Configure o servidor para ver as salas.</p>
            : rooms === null ? <p className="text-muted anim-blink">Procurando salas...</p>
            : rooms.length === 0 ? <p className="text-muted">Nenhuma sala pública aberta agora. Crie a sua!</p>
            : (
              <ul className="space-y-2 max-h-80 overflow-auto scroll-thin pr-1">
                {rooms.map((r) => (
                  <li key={r.code} className="bg-ink/60 p-2 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-pixel text-[10px] truncate">{r.name}</div>
                      <div className="text-lg text-muted">👑 {r.leader} · {brlShort(r.capital)} · {r.players}/{r.max_players} Sharks · {r.max_players - r.players} vaga(s)</div>
                    </div>
                    <button className="btn btn-sm" disabled={busy} onClick={() => void join(r.code)}>Entrar</button>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      {creating && (
        <Panel title="Nova sala — você será o líder" className="mt-4 anim-in">
          <RoomSettingsForm value={form} onChange={setForm} />
          <div className="flex justify-end mt-4">
            <button className="btn btn-ghost" onClick={() => setCreating(false)}>Cancelar</button>
            <button className="btn btn-gold" disabled={busy} onClick={() => void create()}>Criar e ir para o lobby</button>
          </div>
        </Panel>
      )}

      <HowToPlay />
    </div>
  )
}

function HowToPlay() {
  const steps = [
    ['🦈', 'Escolha sua especialidade', 'Empresas do seu segmento rendem mais com você.'],
    ['🎤', 'Assista aos pitches', 'Empreendedores apresentam números, história e riscos.'],
    ['❓', 'Faça uma pergunta', 'Cada Shark tem 1 pergunta por empresa. Descubra o que eles escondem.'],
    ['💰', 'Dispute no leilão', 'Ofereça valor e participação. O empreendedor aceita, recusa ou contrapropõe.'],
    ['📈', 'Simulação de mercado', '4 trimestres com eventos aleatórios. O maior patrimônio vence.'],
  ]
  return (
    <Panel title="Como jogar" className="mt-6" dark>
      <ol className="grid sm:grid-cols-5 gap-3">
        {steps.map(([i, t, d]) => (
          <li key={t} className="text-center">
            <div className="text-3xl">{i}</div>
            <div className="font-pixel text-[9px] text-gold my-1">{t}</div>
            <div className="text-lg text-muted leading-tight">{d}</div>
          </li>
        ))}
      </ol>
    </Panel>
  )
}

function SetupNotice() {
  return (
    <div className="panel p-4 mb-4 !bg-gold/10">
      <div className="font-pixel text-[11px] text-gold mb-2">⚙ Servidor multiplayer ainda não conectado</div>
      <p className="text-xl">
        Este SHARKS precisa de um projeto Supabase para funcionar online. O dono do repositório deve configurar
        <code className="text-gold"> VITE_SUPABASE_URL </code> e <code className="text-gold">VITE_SUPABASE_ANON_KEY</code> (veja o README).
      </p>
    </div>
  )
}
