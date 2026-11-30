import type { PhaseProps } from '../screens/Game'
import { Panel, SharkAvatar } from '../components/pixel'
import { SEGMENTS, SEGMENT_LIST } from '../lib/format'
import { play } from '../lib/sound'

export function SpecialtyPhase({ s, act, busy }: PhaseProps) {
  const me = s.players.find((p) => p.id === s.me)
  return (
    <Panel title="Escolha sua especialidade">
      <p className="text-xl text-muted mb-4">
        Empresas do seu segmento valorizam sua oferta em <b className="text-gold">+15%</b>, crescem <b className="text-money">+4% por trimestre</b> com você
        e sofrem <b className="text-money">40% menos</b> com crises. Cada especialidade só pode ter um Shark.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {SEGMENT_LIST.map((k) => {
          const seg = SEGMENTS[k]
          const owner = s.players.find((p) => p.specialty === k)
          const mine = owner?.id === s.me
          return (
            <button key={k} disabled={busy || !!owner || !!me?.specialty}
              onClick={() => { play('coin'); void act('choose_specialty', { p_specialty: k }) }}
              className={`panel text-left p-3 transition ${mine ? '!bg-gold/25' : owner ? 'opacity-60' : 'hover:!bg-panel2 cursor-pointer'} disabled:cursor-default`}>
              <div className="text-4xl">{seg.icon}</div>
              <div className="font-pixel text-[11px] my-2" style={{ color: seg.color }}>{seg.label}</div>
              <div className="text-lg text-muted leading-tight">{seg.desc}</div>
              {owner && (
                <div className="flex items-center gap-2 mt-2">
                  <SharkAvatar skin={owner.avatar} size={28} />
                  <span className={mine ? 'text-gold' : ''}>{mine ? 'Você' : owner.nickname}</span>
                </div>
              )}
            </button>
          )
        })}
      </div>
      <p className="text-muted mt-3">Quem não escolher a tempo recebe uma especialidade livre por sorteio.</p>
    </Panel>
  )
}
