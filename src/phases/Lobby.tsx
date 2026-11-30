import { useState } from 'react'
import type { PhaseProps } from '../screens/Game'
import { Badge, Panel, SharkAvatar } from '../components/pixel'
import { RoomSettingsForm, type RoomForm } from '../components/RoomSettingsForm'
import { inviteLink } from '../lib/session'
import { brlShort } from '../lib/format'
import { play } from '../lib/sound'

export function Lobby({ s, act, busy, isLeader }: PhaseProps) {
  const r = s.room
  const me = s.players.find((p) => p.id === s.me)
  const [copied, setCopied] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<RoomForm>({ name: r.name, is_public: r.is_public, max_players: r.max_players, settings: r.settings })
  const link = inviteLink(r.code)
  const count = s.players.length
  const canStart = count >= 4

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text) } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove()
    }
    play('coin'); setCopied(what); setTimeout(() => setCopied(null), 1800)
  }

  const seats = Array.from({ length: r.max_players }, (_, i) => s.players[i] ?? null)
  const st = r.settings

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-3">
      <Panel title="Sala de espera">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {seats.map((p, i) => p ? (
            <div key={p.id} className={`bg-ink/60 p-3 flex flex-col items-center text-center anim-pop ${p.id === s.me ? 'ring-4 ring-gold/60' : ''}`}>
              <div className="h-5">{r.leader_id === p.id && <span title="Líder" className="text-xl">👑</span>}</div>
              <SharkAvatar skin={p.avatar} size={80} className={p.is_ready ? 'anim-bob' : 'opacity-80'} />
              <div className="font-pixel text-[9px] mt-2 truncate w-full">{p.is_bot && '🤖 '}{p.nickname}</div>
              <div className="mt-1">
                {p.is_bot ? <Badge color="bg-sea text-ink">Bot {p.bot_style}</Badge>
                  : p.is_ready ? <Badge color="bg-money text-ink">Pronto</Badge> : <Badge>Aguardando</Badge>}
              </div>
              {!p.online && <div className="text-danger text-base">offline</div>}
              {isLeader && p.id !== s.me && (p.is_bot ? (
                <button className="btn btn-sm btn-ghost mt-2 !text-[8px]" disabled={busy}
                  onClick={() => void act('remove_bot', { p_target: p.id })}>Remover</button>
              ) : (
                <button className="btn btn-sm btn-red mt-2 !text-[8px]" disabled={busy}
                  onClick={() => { if (confirm(`Expulsar ${p.nickname}?`)) void act('kick_player', { p_target: p.id }) }}>Expulsar</button>
              ))}
            </div>
          ) : (
            <div key={`empty-${i}`} className="bg-ink/30 p-3 flex flex-col items-center justify-center text-center border-4 border-dashed border-line min-h-[180px]">
              <span className="text-4xl opacity-40">?</span>
              <span className="text-muted text-lg">Vaga livre</span>
              {isLeader && (
                <button className="btn btn-sm btn-blue mt-2 !text-[8px]" disabled={busy}
                  onClick={() => { play('click'); void act('add_bot') }}>＋ Bot</button>
              )}
            </div>
          ))}
        </div>
        {isLeader && count < r.max_players && (
          <p className="text-muted mt-3 text-lg">Sem gente suficiente? Complete as vagas com 🤖 bots: eles jogam sozinhos, perguntam e fazem ofertas. Dá para jogar contra 3 bots sozinho.</p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isLeader && me && (
            <button className={`btn btn-lg ${me.is_ready ? 'btn-ghost' : ''}`} disabled={busy}
              onClick={() => { play('click'); void act('set_ready', { p_ready: !me.is_ready }) }}>
              {me.is_ready ? 'Cancelar pronto' : '✔ Estou pronto'}
            </button>
          )}
          {isLeader && (
            <>
              <button className="btn btn-gold btn-lg" disabled={busy || !canStart} onClick={() => { play('deal'); void act('start_game') }}>▶ Iniciar partida</button>
              <span className="text-muted">{canStart ? `${s.players.filter((p) => p.is_ready).length}/${count} prontos` : `Mínimo de 4 Sharks (${count}/4)`}</span>
            </>
          )}
          {!isLeader && <span className="text-muted">Aguardando o líder iniciar ({count}/{r.max_players}, mínimo 4).</span>}
        </div>
      </Panel>

      <div className="space-y-3">
        <Panel title="Convite">
          <div className="text-center">
            <div className="label">Código da sala</div>
            <div className="font-pixel text-3xl text-gold tracking-[.25em] my-2 select-all">{r.code}</div>
            <div className="text-muted mb-2">{r.is_public ? '🌐 Pública — aparece na lista' : '🔒 Privada — só com link ou código'}</div>
          </div>
          <div className="flex">
            <button className="btn btn-blue flex-1" onClick={() => void copy(link, 'link')}>{copied === 'link' ? '✔ Copiado!' : '🔗 Copiar link'}</button>
            <button className="btn btn-ghost" onClick={() => void copy(r.code, 'code')}>{copied === 'code' ? '✔' : 'Código'}</button>
          </div>
          <input className="input !text-base mt-2" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link de convite" />
        </Panel>

        <Panel title="Regras da sala">
          {editing && isLeader ? (
            <>
              <RoomSettingsForm value={form} onChange={setForm} />
              <div className="flex justify-end mt-3">
                <button className="btn btn-sm btn-ghost" onClick={() => setEditing(false)}>Cancelar</button>
                <button className="btn btn-sm" disabled={busy} onClick={async () => {
                  const ok = await act('update_room', { p_name: form.name, p_is_public: form.is_public, p_max_players: form.max_players, p_settings: form.settings })
                  if (ok) setEditing(false)
                }}>Salvar</button>
              </div>
            </>
          ) : (
            <>
              <ul className="text-xl space-y-1">
                <li>💵 Capital: <b className="text-money">{brlShort(st.capital)}</b> por Shark</li>
                <li>🏢 Empresas: <b>{st.companies}</b></li>
                <li>🎤 Pitch: {st.pitch_time}s · ❓ Pergunta: {st.question_time}s</li>
                <li>💰 Leilão: {st.auction_time}s · {st.secret_bids ? '✉️ Propostas secretas' : '📢 Propostas abertas'}</li>
                <li>📈 Simulação: {st.sim_speed}</li>
                <li>👥 Até {r.max_players} jogadores</li>
              </ul>
              {isLeader && (
                <div className="flex flex-wrap mt-3">
                  <button className="btn btn-sm btn-ghost" onClick={() => { setForm({ name: r.name, is_public: r.is_public, max_players: r.max_players, settings: r.settings }); setEditing(true) }}>⚙ Configurar</button>
                  <button className="btn btn-sm btn-red" disabled={busy} onClick={() => { if (confirm('Encerrar a sala para todos?')) void act('close_room') }}>Encerrar sala</button>
                </div>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  )
}
