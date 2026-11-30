import { useEffect, useState } from 'react'
import type { PhaseProps } from '../screens/Game'
import { Panel, SharkAvatar, Stat } from '../components/pixel'
import { CompanyHeader } from '../components/CompanyCard'
import { QAList } from './Questions'
import { brl, SEGMENTS } from '../lib/format'
import { play } from '../lib/sound'

export function AuctionPhase({ s, act, busy }: PhaseProps) {
  const idx = s.room.current_idx
  const c = s.companies[idx]
  const me = s.players.find((p) => p.id === s.me)
  const myOffer = s.offers.find((o) => o.player_id === s.me)
  const [amount, setAmount] = useState<number>(() => Math.min(c?.ask_amount ?? 0, me?.cash ?? 0))
  const [percent, setPercent] = useState<number>(c?.ask_percent ?? 10)

  useEffect(() => {
    if (myOffer?.amount) { setAmount(myOffer.amount); setPercent(Number(myOffer.percent)) }
  }, [myOffer?.amount, myOffer?.percent])

  if (!c || !me) return null
  const secret = s.room.settings.secret_bids
  const counter = s.room.status === 'counter' ? s.room.counter : null
  const valuation = percent > 0 ? (amount * 100) / percent : 0
  const over = amount > me.cash
  const specialist = me.specialty === c.segment
  const step = Math.max(1000, Math.round(c.ask_amount / 50 / 1000) * 1000)

  return (
    <div className="space-y-3">
      <Panel title={counter ? '🔁 Contraproposta do empreendedor' : `💰 Leilão — ${secret ? 'propostas secretas' : 'propostas abertas'}`}>
        <CompanyHeader c={c} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 mt-3">
          <Stat label="Pedido" value={brl(c.ask_amount)} tone="gold" />
          <Stat label="Participação" value={`${c.ask_percent}%`} tone="gold" />
          <Stat label="Valuation pedido" value={brl(c.valuation)} />
          <Stat label="Seu saldo" value={brl(me.cash)} tone="good" />
        </div>
        {specialist && <p className="mt-2 text-money">⭐ Você é especialista em {SEGMENTS[c.segment].label}: o empreendedor valoriza sua oferta em +15%.</p>}
      </Panel>

      {counter ? (
        <Panel className="anim-pop">
          <p className="text-2xl mb-2">
            {c.founder} gostou da proposta de <b className="text-gold">{counter.nickname}</b> ({brl(counter.offer_amount)} por {counter.offer_percent}%), mas quer:
          </p>
          <div className="font-pixel text-lg text-gold my-3">{brl(counter.amount)} por {counter.percent}%</div>
          {counter.player_id === s.me ? (
            <div className="flex flex-wrap">
              <button className="btn btn-lg" disabled={busy || me.cash < counter.amount} onClick={() => { void act('respond_counter', { p_accept: true }) }}>🤝 Aceitar</button>
              <button className="btn btn-lg btn-red" disabled={busy} onClick={() => { play('fail'); void act('respond_counter', { p_accept: false }) }}>✖ Recusar</button>
            </div>
          ) : <p className="text-muted anim-blink">Aguardando {counter.nickname} decidir...</p>}
        </Panel>
      ) : (
        <Panel title="Sua proposta">
          <div className="grid sm:grid-cols-2 gap-4">
            <label>
              <span className="label">Valor: {brl(amount)}</span>
              <input type="range" min={0} max={me.cash} step={step} value={Math.min(amount, me.cash)} onChange={(e) => setAmount(Number(e.target.value))} />
              <input className="input mt-2" type="number" min={1000} max={me.cash} step={1000} value={amount} onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))} aria-label="Valor da oferta" />
            </label>
            <label>
              <span className="label">Participação: {percent}%</span>
              <input type="range" min={1} max={80} step={0.5} value={percent} onChange={(e) => setPercent(Number(e.target.value))} />
              <input className="input mt-2" type="number" min={1} max={80} step={0.5} value={percent} onChange={(e) => setPercent(Math.max(1, Math.min(80, Number(e.target.value) || 1)))} aria-label="Participação" />
            </label>
          </div>
          <p className="mt-2 text-xl">
            Valuation da sua oferta: <b className={valuation >= c.valuation ? 'text-money' : 'text-gold'}>{brl(valuation)}</b>
            <span className="text-muted"> ({c.valuation ? Math.round((valuation / c.valuation) * 100) : 0}% do pedido)</span>
          </p>
          {over && <p className="text-danger">Valor acima do seu saldo.</p>}
          <div className="flex flex-wrap items-center mt-3">
            <button className="btn btn-gold btn-lg" disabled={busy || over || amount < 1000}
              onClick={() => { play('coin'); void act('place_offer', { p_amount: amount, p_percent: percent }) }}>
              {myOffer?.amount ? '↻ Atualizar oferta' : '✉ Enviar oferta'}
            </button>
            <button className="btn btn-ghost" disabled={busy || myOffer?.amount === 0} onClick={() => void act('place_offer', { p_amount: 0, p_percent: 0 })}>
              🙅 Estou fora
            </button>
            {myOffer && <span className="text-money ml-2">{myOffer.amount ? `Sua oferta: ${brl(myOffer.amount)} por ${myOffer.percent}%` : 'Você está fora desta.'}</span>}
          </div>
          <p className="text-muted mt-2 text-lg">Você pode mudar sua oferta até o leilão fechar. O leilão fecha quando o tempo acaba ou todos enviam.</p>
        </Panel>
      )}

      <Panel title="Mesa de ofertas">
        <ul className="grid sm:grid-cols-2 gap-2">
          {s.players.map((p) => {
            const o = s.offers.find((x) => x.player_id === p.id)
            return (
              <li key={p.id} className="flex items-center gap-2 bg-ink/50 p-2">
                <SharkAvatar skin={p.avatar} size={32} />
                <span className="flex-1 truncate">{p.nickname}</span>
                {!o ? <span className="text-muted anim-blink">pensando...</span>
                  : o.amount === null ? <span className="text-gold">✉ proposta secreta</span>
                  : o.amount === 0 ? <span className="text-muted">fora</span>
                  : <span className="text-money">{brl(o.amount)} · {o.percent}%</span>}
              </li>
            )
          })}
        </ul>
      </Panel>

      <Panel title="O que o empreendedor respondeu" dark><QAList s={s} idx={idx} /></Panel>
    </div>
  )
}
