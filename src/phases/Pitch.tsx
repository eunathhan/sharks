import type { PhaseProps } from '../screens/Game'
import type { Company } from '../lib/types'
import { FounderSprite, Panel, Typewriter } from '../components/pixel'
import { CompanyCard } from '../components/CompanyCard'
import { brl, num } from '../lib/format'

const OPENERS = ['Olá, Sharks!', 'Boa noite, Sharks!', 'Sharks, preparem os talões de cheque!', 'E aí, Sharks, tudo certo?', 'Sharks, eu trouxe o futuro!']
const CLOSERS = ['Quem vai entrar nessa comigo?', 'Quem topa mergulhar nesse negócio?', 'Essa é a chance de vocês!', 'Vamos fazer história juntos?']

export function pitchText(c: Company) {
  const h = c.logo_seed
  return `${OPENERS[h % OPENERS.length]} Meu nome é ${c.founder} e esta é a ${c.name}: ${c.product}. ` +
    `Já temos ${num(c.customers)} clientes, faturamos ${brl(c.revenue)} por mês e crescemos ${c.growth}% ao mês. ` +
    `Estou pedindo ${brl(c.ask_amount)} por ${c.ask_percent}% da empresa. ${CLOSERS[h % CLOSERS.length]}`
}

export function Stage({ c, children }: { c: Company; children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden bg-gradient-to-b from-[#0e1a3a] to-[#0b1020] p-4 min-h-[220px]">
      {/* cenário: janelas de escritório */}
      <div className="absolute inset-x-0 top-0 h-24 opacity-30 pixel" style={{ background: 'repeating-linear-gradient(90deg, #3aa0ff 0 18px, transparent 18px 26px), repeating-linear-gradient(0deg, transparent 0 14px, #0b1020 14px 18px)' }} />
      <div className="absolute inset-x-0 bottom-0 h-10 bg-[#3b2a1a]" style={{ boxShadow: 'inset 0 4px 0 #5a4127' }} />
      <div className="relative flex items-end gap-4">
        <FounderSprite variant={c.founder_avatar} size={120} className="anim-bob shrink-0" />
        <div className="flex-1 pb-12">{children}</div>
      </div>
    </div>
  )
}

export function PitchPhase({ s, act, busy }: PhaseProps) {
  const c = s.companies[s.room.current_idx]
  if (!c) return null
  const me = s.players.find((p) => p.id === s.me)
  const acked = s.players.filter((p) => p.acked).length
  return (
    <div className="space-y-3">
      <Panel title={`🎤 Pitch ${s.room.current_idx + 1}/${s.room.total_companies}`} className="!p-0 overflow-hidden">
        <Stage c={c}>
          <div className="bubble text-xl leading-tight"><Typewriter text={pitchText(c)} /></div>
        </Stage>
      </Panel>
      <Panel>
        <CompanyCard c={c} />
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <button className="btn" disabled={busy || me?.acked} onClick={() => void act('ack_phase', { p_seq: s.room.phase_seq })}>
            {me?.acked ? '✔ Aguardando os outros' : 'Pronto para perguntas'}
          </button>
          <span className="text-muted">{acked}/{s.players.filter((p) => p.online).length} prontos</span>
        </div>
      </Panel>
    </div>
  )
}
