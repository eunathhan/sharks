import type { Company } from '../lib/types'
import { brl, num, SEGMENTS } from '../lib/format'
import { CompanyLogo, Stat } from './pixel'

export function CompanyHeader({ c, small }: { c: Company; small?: boolean }) {
  const seg = SEGMENTS[c.segment]
  return (
    <div className="flex items-center gap-3">
      <CompanyLogo seed={c.logo_seed} color={c.logo_color} size={small ? 36 : 56} />
      <div className="min-w-0">
        <div className={`font-pixel ${small ? 'text-[10px]' : 'text-sm'} text-white truncate`}>{c.name}</div>
        <div className="text-lg" style={{ color: seg.color }}>{seg.icon} {seg.label} · {c.city}</div>
      </div>
    </div>
  )
}

export function CompanyCard({ c, compact }: { c: Company; compact?: boolean }) {
  const margin = c.revenue ? Math.round((c.profit / c.revenue) * 100) : 0
  return (
    <div className="space-y-3">
      <CompanyHeader c={c} />
      {!compact && <p className="text-xl text-muted leading-tight">{c.story}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
        <Stat label="Faturamento/mês" value={brl(c.revenue)} />
        <Stat label="Lucro/mês" value={brl(c.profit)} tone={c.profit >= 0 ? 'good' : 'bad'} />
        <Stat label="Margem" value={`${margin}%`} tone={margin >= 10 ? 'good' : margin < 0 ? 'bad' : undefined} />
        <Stat label="Clientes" value={num(c.customers)} />
        <Stat label="Crescimento" value={`+${c.growth}%/mês`} tone={c.growth >= 10 ? 'good' : undefined} />
        <Stat label="Dívidas" value={brl(c.debt)} tone={c.debt > c.revenue * 3 ? 'bad' : undefined} />
        <Stat label="Potencial" value={c.market_potential} tone={c.market_potential === 'Gigante' || c.market_potential === 'Alto' ? 'good' : undefined} />
        <Stat label="Pede" value={brl(c.ask_amount)} tone="gold" />
        <Stat label="Por" value={`${c.ask_percent}%`} tone="gold" />
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <span className="label !mb-0">Riscos:</span>
        {c.risks.map((r) => <span key={r} className="text-lg bg-danger/20 text-danger px-2">⚠ {r}</span>)}
      </div>
      <div className="text-lg text-muted">Valuation pedido: <span className="text-gold">{brl(c.valuation)}</span></div>
    </div>
  )
}
