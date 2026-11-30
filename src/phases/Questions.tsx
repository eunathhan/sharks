import type { PhaseProps } from '../screens/Game'
import type { GameState } from '../lib/types'
import { Panel, SharkAvatar, Typewriter } from '../components/pixel'
import { CompanyCard } from '../components/CompanyCard'
import { Stage } from './Pitch'
import { play } from '../lib/sound'

export function QAList({ s, idx }: { s: GameState; idx: number }) {
  const qs = s.questions.filter((q) => q.company_idx === idx).sort((a, b) => a.turn - b.turn)
  const done = qs.filter((q) => q.question || q.turn < s.room.question_turn || s.room.status !== 'questions')
  if (!done.length) return <p className="text-muted">Nenhuma pergunta ainda.</p>
  return (
    <ul className="space-y-3">
      {done.map((q) => {
        const p = s.players.find((x) => x.id === q.player_id)
        return (
          <li key={q.player_id} className="anim-in">
            <div className="flex items-center gap-2">
              <SharkAvatar skin={p?.avatar ?? 0} size={28} />
              <b>{p?.nickname}:</b>
              <span className={q.question ? '' : 'text-muted italic'}>{q.question ? `"${q.question}"` : 'perdeu a vez'}</span>
            </div>
            {q.answer && <div className="ml-9 text-gold">💬 {q.answer}</div>}
          </li>
        )
      })}
    </ul>
  )
}

export function QuestionsPhase({ s, act, busy }: PhaseProps) {
  const idx = s.room.current_idx
  const c = s.companies[idx]
  if (!c) return null
  const turnId = s.room.question_order[s.room.question_turn]
  const turnPlayer = s.players.find((p) => p.id === turnId)
  const mine = s.questions.find((q) => q.company_idx === idx && q.player_id === s.me)
  const myTurn = turnId === s.me && mine?.options
  const last = s.questions.filter((q) => q.company_idx === idx && q.answer).sort((a, b) => b.turn - a.turn)[0]

  return (
    <div className="space-y-3">
      <Panel title={`❓ Rodada de perguntas — ${s.room.question_turn + 1}/${s.room.question_order.length}`} className="!p-0 overflow-hidden">
        <Stage c={c}>
          <div className="bubble text-xl leading-tight">
            {last ? <Typewriter key={last.player_id} text={last.answer!} /> : 'Podem perguntar, Sharks!'}
          </div>
        </Stage>
      </Panel>

      <Panel>
        <div className="flex items-center gap-3 mb-3">
          {turnPlayer && <SharkAvatar skin={turnPlayer.avatar} size={48} className="anim-bob" />}
          <div className="font-pixel text-[11px]">
            {myTurn ? <span className="text-gold">Sua vez! Escolha UMA pergunta:</span> : <>Vez de <span className="text-gold">{turnPlayer?.nickname}</span>...</>}
          </div>
        </div>
        {myTurn && (
          <div className="grid gap-2 mb-4">
            {mine!.options!.map((o) => (
              <button key={o.key} className="btn btn-blue !text-left !normal-case !font-term !text-2xl" disabled={busy}
                onClick={() => { play('click'); void act('ask_question', { p_key: o.key }) }}>
                ❓ {o.text}
              </button>
            ))}
          </div>
        )}
        <QAList s={s} idx={idx} />
      </Panel>

      <Panel dark><CompanyCard c={c} compact /></Panel>
    </div>
  )
}
