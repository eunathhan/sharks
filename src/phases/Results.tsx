import type { PhaseProps } from '../screens/Game'
import { CompanyLogo, Panel, SharkAvatar } from '../components/pixel'
import { brl } from '../lib/format'
import { patrimonyAt } from './Simulation'

export function ResultsPhase({ s, act, busy, isLeader }: PhaseProps) {
  const capital = s.room.settings.capital
  const rows = s.players.map((p) => {
    const hold = s.companies.filter((c) => c.winner_id === p.id)
    const invested = hold.reduce((a, c) => a + Number(c.deal_amount), 0)
    const final = patrimonyAt(s, p.id, 4)
    return { p, hold, invested, final, pl: final - capital }
  }).sort((a, b) => b.final - a.final)
  const winner = rows[0]

  return (
    <div className="space-y-3">
      <Panel className="text-center anim-pop">
        <div className="font-pixel text-[11px] text-muted">🏆 SHARK VENCEDOR</div>
        <SharkAvatar skin={winner?.p.avatar ?? 0} size={128} className="anim-bob mx-auto my-3" />
        <div className="font-pixel text-2xl text-gold">{winner?.p.is_bot && '🤖 '}{winner?.p.nickname}</div>
        <div className="text-3xl text-money mt-2">{brl(winner?.final)}</div>
        <div className={`text-xl ${winner && winner.pl >= 0 ? 'text-money' : 'text-danger'}`}>{winner && (winner.pl >= 0 ? '+' : '')}{brl(winner?.pl)} sobre o capital inicial</div>
      </Panel>

      <Panel title="Ranking final">
        <div className="overflow-x-auto">
          <table className="w-full text-xl">
            <thead>
              <tr className="text-muted text-left text-lg"><th>#</th><th>Shark</th><th>Patrimônio inicial</th><th>Total investido</th><th>Saldo restante</th><th>Lucro/prejuízo</th><th>Patrimônio final</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.p.id} className={`border-t border-line ${r.p.id === s.me ? 'bg-panel2' : ''}`}>
                  <td className="font-pixel text-[10px] text-gold py-2">{i + 1}º</td>
                  <td><div className="flex items-center gap-2"><SharkAvatar skin={r.p.avatar} size={28} />{r.p.is_bot && '🤖 '}{r.p.nickname}</div></td>
                  <td>{brl(capital)}</td>
                  <td>{brl(r.invested)}</td>
                  <td>{brl(r.p.cash)}</td>
                  <td className={r.pl >= 0 ? 'text-money' : 'text-danger'}>{r.pl >= 0 ? '+' : ''}{brl(r.pl)}</td>
                  <td className="text-gold">{brl(r.final)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Lucros e prejuízos das empresas">
        <div className="overflow-x-auto">
          <table className="w-full text-lg">
            <thead><tr className="text-muted text-left"><th>Empresa</th><th>Shark</th><th>Investido</th><th>Valor da participação</th><th>Resultado</th><th>Desfecho</th></tr></thead>
            <tbody>
              {s.companies.map((c) => {
                const owner = s.players.find((p) => p.id === c.winner_id)
                const profit = c.sim?.profit
                const outcome = c.sim?.outcome === 'falencia' ? '☠️ Faliu' : c.sim?.outcome === 'aquisicao' ? '🏦 Vendida' : (c.sim && c.sim.final_value >= c.sim.start_value ? '📈 Empresa cresceu' : '📉 Empresa encolheu')
                return (
                  <tr key={c.idx} className="border-t border-line">
                    <td className="py-1"><div className="flex items-center gap-1"><CompanyLogo seed={c.logo_seed} color={c.logo_color} size={22} />{c.name}</div></td>
                    <td>{owner ? `${owner.nickname} (${c.deal_percent}%)` : <span className="text-muted">ninguém</span>}</td>
                    <td>{owner ? brl(c.deal_amount) : '—'}</td>
                    <td>{owner ? brl(c.sim?.stake_value) : '—'}</td>
                    <td className={profit == null ? 'text-muted' : profit >= 0 ? 'text-money' : 'text-danger'}>{profit == null ? '—' : `${profit >= 0 ? '+' : ''}${brl(profit)}`}</td>
                    <td>{outcome}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="flex flex-wrap justify-center">
        {isLeader ? <button className="btn btn-gold btn-lg" disabled={busy} onClick={() => void act('play_again')}>🔄 Jogar de novo</button>
          : <p className="text-muted">O líder pode iniciar uma nova partida com a mesma sala.</p>}
        <a className="btn btn-ghost btn-lg" href="#/">Início</a>
      </div>
    </div>
  )
}
