import { useEffect, useState } from 'react'
import type { PhaseProps } from '../screens/Game'
import type { Company, GameState } from '../lib/types'
import { CompanyLogo, Panel, SharkAvatar } from '../components/pixel'
import { brl, brlShort } from '../lib/format'

const EVENT_ICON: Record<string, string> = {
  viral: '🔥', clientes: '📉', contrato: '📝', crise: '💥', expansao: '🚀', concorrente: '⚔️', custos: '💸', aquisicao: '🏦', falencia: '☠️',
}

/** Valor da empresa depois de q trimestres revelados. */
export function valueAt(c: Company, q: number) {
  if (!c.sim) return 0
  if (q <= 0) return c.sim.start_value
  const pts = c.sim.timeline.filter((p) => p.q <= q)
  return pts.length ? pts[pts.length - 1].value : c.sim.start_value
}

export function patrimonyAt(s: GameState, playerId: string, q: number) {
  const p = s.players.find((x) => x.id === playerId)
  const stakes = s.companies.filter((c) => c.winner_id === playerId)
    .reduce((a, c) => a + (q >= 4 && c.sim?.stake_value != null ? Number(c.sim.stake_value) : (valueAt(c, q) * Number(c.deal_percent)) / 100), 0)
  return Number(p?.cash ?? 0) + stakes
}

export function SimulationPhase({ s, now }: PhaseProps) {
  const start = Date.parse(s.room.phase_started_at || '')
  const end = Date.parse(s.room.phase_deadline || '')
  const [t, setT] = useState(now())
  useEffect(() => { const i = setInterval(() => setT(now()), 200); return () => clearInterval(i) }, [now])
  const progress = Math.max(0, Math.min(1, (t - start) / Math.max(1, (end - start) * 0.9)))
  const q = Math.min(4, Math.floor(progress * 4 + 0.0001))
  const sold = s.companies.filter((c) => c.status === 'sold')
  const unsold = s.companies.filter((c) => c.status !== 'sold')
  const ranking = [...s.players].sort((a, b) => patrimonyAt(s, b.id, q) - patrimonyAt(s, a.id, q))

  return (
    <div className="space-y-3">
      <Panel title={`📈 Simulação de mercado — ${q === 0 ? 'abrindo o pregão' : `${q}º trimestre`}`}>
        <div className="flex gap-1 mb-3">
          {[1, 2, 3, 4].map((k) => <div key={k} className={`h-4 flex-1 ${k <= q ? 'bg-money' : 'bg-ink'}`} />)}
        </div>
        <ul className="space-y-1">
          {ranking.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 bg-ink/50 p-1">
              <span className="font-pixel text-[10px] w-6 text-gold">{i + 1}º</span>
              <SharkAvatar skin={p.avatar} size={30} />
              <span className="flex-1">{p.is_bot && '🤖 '}{p.nickname}</span>
              <span className="text-2xl text-money">{brlShort(patrimonyAt(s, p.id, q))}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Empresas investidas">
        {sold.length === 0 && <p className="text-muted">Nenhuma empresa foi comprada nesta partida.</p>}
        <div className="space-y-2">{sold.map((c) => <SimRow key={c.idx} c={c} q={q} s={s} />)}</div>
      </Panel>
      {unsold.length > 0 && (
        <Panel title="O que ficou de fora" dark>
          <div className="space-y-2">{unsold.map((c) => <SimRow key={c.idx} c={c} q={q} s={s} />)}</div>
        </Panel>
      )}
    </div>
  )
}

function SimRow({ c, q, s }: { c: Company; q: number; s: GameState }) {
  if (!c.sim) return null
  const v = valueAt(c, q)
  const base = c.sim.start_value || 1
  const ratio = v / base
  const owner = s.players.find((p) => p.id === c.winner_id)
  const events = c.sim.timeline.filter((p) => p.q <= q && p.event)
  const max = Math.max(base, ...c.sim.timeline.map((p) => p.value)) || 1
  return (
    <div className="bg-ink/50 p-2">
      <div className="flex items-center gap-2">
        <CompanyLogo seed={c.logo_seed} color={c.logo_color} size={28} />
        <span className="flex-1 truncate">{c.name}{owner && <span className="text-muted"> · {owner.nickname} ({c.deal_percent}%){c.sim.specialist && ' ⭐'}</span>}</span>
        <span className={`text-xl ${ratio >= 1 ? 'text-money' : 'text-danger'}`}>{ratio >= 1 ? '▲' : '▼'} {Math.round((ratio - 1) * 100)}%</span>
      </div>
      <div className="flex items-end gap-1 h-10 mt-1">
        {[0, 1, 2, 3, 4].map((k) => {
          const val = k <= q ? valueAt(c, k) : 0
          return <div key={k} className={`flex-1 ${k <= q ? (val >= base ? 'bg-money' : 'bg-danger') : 'bg-panel'}`} style={{ height: `${k <= q ? Math.max(4, (val / max) * 100) : 4}%`, transition: 'height .4s steps(4)' }} />
        })}
      </div>
      <div className="text-base text-muted mt-1">Valor: {brl(v)}</div>
      {events.map((e) => <div key={e.q} className="text-lg anim-in">{EVENT_ICON[e.event!] || '•'} T{e.q}: {e.text}</div>)}
    </div>
  )
}
