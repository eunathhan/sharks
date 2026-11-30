import type { PhaseProps } from '../screens/Game'
import type { Company, GameState } from '../lib/types'
import { CompanyLogo, Panel, SharkAvatar } from '../components/pixel'
import { brl, SEGMENTS } from '../lib/format'

function riskLabel(c: Company) {
  let score = 0
  if (c.profit < 0) score += 2
  if (c.debt > c.revenue * 3) score += 2
  if (c.market_potential === 'Baixo') score += 1
  if (c.growth < 5) score += 1
  return score >= 4 ? { t: 'Alto', cls: 'text-danger' } : score >= 2 ? { t: 'Médio', cls: 'text-gold' } : { t: 'Baixo', cls: 'text-money' }
}

export function PortfolioTables({ s }: { s: GameState }) {
  return (
    <div className="grid md:grid-cols-2 gap-3">
      {s.players.map((p) => {
        const hold = s.companies.filter((c) => c.winner_id === p.id)
        const invested = hold.reduce((a, c) => a + Number(c.deal_amount), 0)
        return (
          <Panel key={p.id} className={p.id === s.me ? '!bg-panel2' : ''}>
            <div className="flex items-center gap-2 mb-2">
              <SharkAvatar skin={p.avatar} size={44} />
              <div className="flex-1">
                <div className="font-pixel text-[10px]">{p.nickname}</div>
                <div className="text-muted text-lg">{p.specialty && `${SEGMENTS[p.specialty].icon} ${SEGMENTS[p.specialty].label}`}</div>
              </div>
              <div className="text-right text-lg">
                <div>Investido <b className="text-gold">{brl(invested)}</b></div>
                <div>Saldo <b className="text-money">{brl(p.cash)}</b></div>
              </div>
            </div>
            {hold.length === 0 ? <p className="text-muted">Nenhuma empresa adquirida.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-lg">
                  <thead><tr className="text-muted text-left"><th>Empresa</th><th>Part.</th><th>Investido</th><th>Lucro proj./ano</th><th>Risco</th></tr></thead>
                  <tbody>
                    {hold.map((c) => {
                      const r = riskLabel(c)
                      const proj = (c.profit * 12 * Number(c.deal_percent)) / 100
                      return (
                        <tr key={c.idx} className="border-t border-line">
                          <td className="py-1"><div className="flex items-center gap-1"><CompanyLogo seed={c.logo_seed} color={c.logo_color} size={22} /><span className="truncate max-w-[110px]">{c.name}</span></div>
                            <div className="text-base text-muted">{SEGMENTS[c.segment].icon} {c.segment_label}{p.specialty === c.segment && ' ⭐'}</div></td>
                          <td>{c.deal_percent}%</td>
                          <td>{brl(c.deal_amount)}</td>
                          <td className={proj >= 0 ? 'text-money' : 'text-danger'}>{brl(proj)}</td>
                          <td className={r.cls}>{r.t}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )
      })}
    </div>
  )
}

export function PortfolioPhase({ s, act, busy }: PhaseProps) {
  const me = s.players.find((p) => p.id === s.me)
  return (
    <div className="space-y-3">
      <Panel title="📊 Carteiras de investimento">
        <p className="text-xl text-muted">Todos os pitches terminaram. Confira quem comprou o quê antes de o mercado decidir.</p>
        <button className="btn btn-gold mt-3" disabled={busy || me?.acked} onClick={() => void act('ack_phase', { p_seq: s.room.phase_seq })}>
          {me?.acked ? '✔ Aguardando os outros...' : '📈 Rodar simulação'}
        </button>
      </Panel>
      <PortfolioTables s={s} />
    </div>
  )
}
