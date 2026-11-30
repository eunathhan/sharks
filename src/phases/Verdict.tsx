import type { PhaseProps } from '../screens/Game'
import { Panel, SharkAvatar } from '../components/pixel'
import { CompanyHeader } from '../components/CompanyCard'
import { Stage } from './Pitch'
import { brl } from '../lib/format'

export function VerdictPhase({ s, act, busy }: PhaseProps) {
  const c = s.companies[s.room.current_idx]
  const v = s.room.verdict
  if (!c || !v) return null
  const me = s.players.find((p) => p.id === s.me)
  const winner = s.players.find((p) => p.id === v.player_id)
  const last = s.room.current_idx + 1 >= s.room.total_companies
  return (
    <div className="space-y-3">
      <Panel className="!p-0 overflow-hidden">
        <Stage c={c}>
          <div className="bubble text-xl">{v.result === 'deal' ? `Fechado! Obrigado, ${v.nickname}! Vamos juntos!` : 'Não foi dessa vez... obrigado, Sharks.'}</div>
        </Stage>
      </Panel>
      <Panel className="text-center anim-pop">
        <CompanyHeader c={c} />
        {v.result === 'deal' ? (
          <div className="my-4">
            <div className="font-pixel text-2xl text-money">🤝 NEGÓCIO FECHADO!</div>
            <div className="flex items-center justify-center gap-3 mt-3">
              {winner && <SharkAvatar skin={winner.avatar} size={64} className="anim-bob" />}
              <div className="text-2xl"><b className="text-gold">{v.nickname}</b> investiu <b className="text-money">{brl(v.amount)}</b> por <b>{v.percent}%</b></div>
            </div>
          </div>
        ) : (
          <div className="font-pixel text-xl text-danger my-4">🚪 SEM ACORDO</div>
        )}
        <p className="text-muted text-xl">{v.note}</p>
      </Panel>
      <Panel title="Ofertas reveladas">
        {s.offers.length === 0 ? <p className="text-muted">Ninguém fez oferta.</p> : (
          <ul className="space-y-1">
            {s.offers.map((o) => {
              const p = s.players.find((x) => x.id === o.player_id)
              return (
                <li key={o.player_id} className="flex items-center gap-2">
                  <SharkAvatar skin={p?.avatar ?? 0} size={28} />
                  <span className="flex-1">{p?.nickname}</span>
                  <span className={o.amount ? 'text-money' : 'text-muted'}>{o.amount ? `${brl(o.amount)} por ${o.percent}% (valuation ${brl((Number(o.amount) * 100) / Number(o.percent))})` : 'fora'}</span>
                </li>
              )
            })}
          </ul>
        )}
        <button className="btn mt-4" disabled={busy || me?.acked} onClick={() => void act('ack_phase', { p_seq: s.room.phase_seq })}>
          {me?.acked ? '✔ Aguardando...' : last ? 'Ver carteiras ▶' : 'Próximo pitch ▶'}
        </button>
      </Panel>
    </div>
  )
}
