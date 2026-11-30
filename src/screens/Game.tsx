import { useEffect, useRef, useState } from 'react'
import { useCountdown, useRoom } from '../lib/useRoom'
import type { GameState, Session } from '../lib/types'
import { brlShort, SEGMENTS, STATUS_LABEL } from '../lib/format'
import { Logo, Panel, SharkAvatar, Timer } from '../components/pixel'
import { isMuted, play, setMuted } from '../lib/sound'
import { Lobby } from '../phases/Lobby'
import { SpecialtyPhase } from '../phases/Specialty'
import { PitchPhase } from '../phases/Pitch'
import { QuestionsPhase } from '../phases/Questions'
import { AuctionPhase } from '../phases/Auction'
import { VerdictPhase } from '../phases/Verdict'
import { PortfolioPhase } from '../phases/Portfolio'
import { SimulationPhase } from '../phases/Simulation'
import { ResultsPhase } from '../phases/Results'

export interface PhaseProps {
  s: GameState
  act: (fn: string, args?: Record<string, unknown>) => Promise<boolean>
  busy: boolean
  now: () => number
  left: number
  isLeader: boolean
}

const PHASE_TOTAL = (s: GameState) => {
  const st = s.room.settings
  switch (s.room.status) {
    case 'pitch': return st.pitch_time
    case 'questions': return st.question_time
    case 'auction': return st.auction_time
    case 'counter': return Math.max(20, Math.floor(st.auction_time / 2))
    case 'specialty': return 45
    case 'verdict': return 10
    case 'portfolio': return 45
    default: return 0
  }
}

export function Game({ session, onLeave }: { session: Session; onLeave: (forget: boolean) => void }) {
  const { state: s, error, setError, fatal, busy, act, now, live, status, kind } = useRoom(session)
  const left = useCountdown(s?.room?.phase_deadline, now)
  const [muted, setM] = useState(isMuted())
  const lastStatus = useRef<string>('')
  const lastFeed = useRef<number>(0)

  useEffect(() => { if (fatal) onLeave(false) }, [fatal, onLeave])

  useEffect(() => {
    if (!s?.room) return
    const key = `${s.room.status}:${s.room.current_idx}`
    if (lastStatus.current && lastStatus.current !== key) play('phase')
    lastStatus.current = key
    const top = s.feed.at(-1)
    if (top && top.id > lastFeed.current) {
      if (lastFeed.current) {
        if (top.kind === 'deal') play('deal')
        else if (top.kind === 'nodeal') play('fail')
        else if (top.kind === 'offer') play('coin')
      }
      lastFeed.current = top.id
    }
  }, [s])

  useEffect(() => { if (left > 0 && left <= 5) play('tick') }, [left])

  if (!s) {
    return <div className="min-h-screen grid place-items-center"><div className="text-center"><SharkAvatar size={96} className="anim-bob mx-auto" /><p className="font-pixel text-xs mt-4 anim-blink">Conectando ao tanque...</p>{error && <p className="text-danger mt-2">{error}</p>}</div></div>
  }
  if (s.kicked) {
    return <CenterMsg title="Você foi removido" text={`O líder removeu você da sala "${s.room.name}".`} onBack={() => onLeave(true)} />
  }
  if (s.room.status === 'closed') {
    return <CenterMsg title="Sala encerrada" text={`A sala "${s.room.name}" foi encerrada.`} onBack={() => onLeave(true)} />
  }

  const me = s.players.find((p) => p.id === s.me)
  const isLeader = s.room.leader_id === s.me
  const props: PhaseProps = { s, act, busy, now, left, isLeader }
  const inGame = s.room.status !== 'lobby'

  async function leave() {
    const msg = inGame ? 'Sair da partida? Você poderá reconectar pelo link enquanto ela durar.' : 'Sair da sala?'
    if (!confirm(msg)) return
    if (!inGame) await act('leave_room')
    onLeave(!inGame)
  }

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-4 py-3">
      <header className="panel panel-dark px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
        <a href="#/" title="Início"><Logo size="sm" /></a>
        <div className="min-w-0">
          <div className="font-pixel text-[10px] truncate max-w-[220px]">{s.room.name}</div>
          <div className="text-base text-muted">Sala <b className="text-gold">{s.room.code}</b> · {STATUS_LABEL[s.room.status]}
            {['pitch', 'questions', 'auction', 'counter', 'verdict'].includes(s.room.status) && ` · Empresa ${Math.min(s.room.current_idx + 1, s.room.total_companies)}/${s.room.total_companies}`}
          </div>
        </div>
        <div className="flex-1" />
        {s.room.phase_deadline && <Timer seconds={left} total={PHASE_TOTAL(s)} />}
        {inGame && me && <div className="font-pixel text-[11px] text-money" title="Seu saldo">💵 {brlShort(me.cash)}</div>}
        <span className={`text-base ${live ? 'text-money' : 'text-muted'}`} title={kind === 'host' ? 'Você hospeda esta sala' : live ? 'Conectado' : 'Sincronizando'}>● {kind === 'host' ? 'host' : kind === 'peer' ? (live ? 'p2p' : 'conectando') : live ? 'ao vivo' : 'sync'}</span>
        <button className="btn btn-sm btn-ghost" onClick={() => { setMuted(!muted); setM(!muted) }} aria-label="Som">{muted ? '🔇' : '🔊'}</button>
        <button className="btn btn-sm btn-red" onClick={() => void leave()}>Sair</button>
      </header>

      {kind === 'host' && (
        <div className="panel panel-dark px-3 py-2 mb-3 text-lg text-gold">🖥 Você hospeda esta sala no seu navegador. <b>Não feche esta página</b> enquanto jogam (recarregar não tem problema).</div>
      )}
      {kind === 'peer' && status === 'lost' && (
        <div className="panel !bg-danger/20 px-3 py-2 mb-3 text-danger anim-blink">📡 Conexão com o criador da sala perdida. Aguardando ele voltar...</div>
      )}
      {error && (
        <div className="panel !bg-danger/20 p-2 mb-3 text-danger flex items-center gap-2 anim-shake" role="alert">
          <span className="flex-1">⚠ {error}</span>
          <button className="btn btn-sm btn-ghost" onClick={() => setError(null)}>OK</button>
        </div>
      )}

      {s.room.status === 'lobby' ? (
        <Lobby {...props} />
      ) : (
        <div className="grid lg:grid-cols-[1fr_300px] gap-3">
          <main className="min-w-0" key={`${s.room.status}-${s.room.current_idx}`}>
            <div className="anim-in"><PhaseView {...props} /></div>
          </main>
          <aside className="space-y-3">
            <SharksList s={s} />
            <Feed s={s} />
          </aside>
        </div>
      )}
    </div>
  )
}

function PhaseView(p: PhaseProps) {
  switch (p.s.room.status) {
    case 'specialty': return <SpecialtyPhase {...p} />
    case 'pitch': return <PitchPhase {...p} />
    case 'questions': return <QuestionsPhase {...p} />
    case 'auction':
    case 'counter': return <AuctionPhase {...p} />
    case 'verdict': return <VerdictPhase {...p} />
    case 'portfolio': return <PortfolioPhase {...p} />
    case 'simulation': return <SimulationPhase {...p} />
    case 'results': return <ResultsPhase {...p} />
    default: return null
  }
}

function SharksList({ s }: { s: GameState }) {
  return (
    <Panel title="Sharks" className="!p-3">
      <ul className="space-y-1">
        {s.players.map((p) => {
          const holdings = s.companies.filter((c) => c.winner_id === p.id).length
          return (
            <li key={p.id} className={`flex items-center gap-2 p-1 ${p.id === s.me ? 'bg-panel2' : ''}`}>
              <SharkAvatar skin={p.avatar} size={36} />
              <div className="flex-1 min-w-0">
                <div className="truncate">
                  {s.room.leader_id === p.id && '👑 '}{p.is_bot && '🤖 '}{p.nickname}{p.id === s.me && ' (você)'}
                  {!p.online && <span className="text-danger text-base"> · offline</span>}
                  {p.left && <span className="text-danger text-base"> · saiu</span>}
                </div>
                <div className="text-base text-muted">
                  {p.specialty ? `${SEGMENTS[p.specialty].icon} ${SEGMENTS[p.specialty].label}` : '—'} · {holdings} empresa(s)
                </div>
              </div>
              <div className="text-money text-lg">{brlShort(p.cash)}</div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function Feed({ s }: { s: GameState }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }) }, [s.feed.length, s.feed.at(-1)?.id])
  return (
    <Panel title="Mesa" className="!p-3" dark>
      <div ref={ref} className="max-h-64 overflow-auto scroll-thin text-lg leading-tight space-y-1 pr-1">
        {s.feed.map((f) => <div key={f.id} className={f.kind === 'deal' ? 'text-money' : f.kind === 'nodeal' ? 'text-danger' : f.kind === 'answer' ? 'text-muted' : ''}>{f.text}</div>)}
      </div>
    </Panel>
  )
}

function CenterMsg({ title, text, onBack }: { title: string; text: string; onBack: () => void }) {
  return (
    <div className="min-h-screen grid place-items-center px-3">
      <Panel title={title} className="max-w-md text-center">
        <p className="mb-4">{text}</p>
        <button className="btn" onClick={onBack}>Voltar ao início</button>
      </Panel>
    </div>
  )
}
