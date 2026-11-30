import { useCallback, useEffect, useRef, useState } from 'react'
import { transportFor, type Transport } from './transport'
import type { Status } from './p2p/common'
import type { GameState, Session } from './types'

/**
 * Sincroniza o estado da sala com o servidor (Supabase ou navegador do criador).
 * - Sinal de mudança (Realtime ou P2P) → recarrega.
 * - Polling de segurança.
 * - Ao vencer o prazo da fase, pede ao servidor para avançar.
 */
export function useRoom(session: Session) {
  const [transport, setTransport] = useState<Transport | null>(null)
  const [state, setState] = useState<GameState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>('connecting')
  const offset = useRef(0) // servidor - cliente (ms)
  const seq = useRef(0)
  const applied = useRef(0)

  useEffect(() => {
    let alive = true
    transportFor(session.code, session.hostDb)
      .then((t) => { if (alive) setTransport(t) })
      .catch((e) => { if (alive) setFatal((e as Error).message) })
    return () => { alive = false }
  }, [session.code, session.hostDb])

  const apply = useCallback((s: GameState, reqId: number) => {
    if (reqId < applied.current) return
    applied.current = reqId
    if (s.server_now) offset.current = Date.parse(s.server_now) - Date.now()
    setState(s)
  }, [])

  const sync = useCallback(async () => {
    if (!transport) return
    const id = ++seq.current
    try {
      const s = await transport.rpc<GameState>('get_state', { p_room: session.roomId, p_token: session.token })
      apply(s, id)
      setError(null)
    } catch (e) {
      const msg = (e as Error).message
      if (/Sessão inválida|Sala não encontrada/.test(msg)) setFatal(msg)
      else setError(msg)
    }
  }, [transport, session.roomId, session.token, apply])

  const act = useCallback(async (fn: string, args: Record<string, unknown> = {}) => {
    if (!transport) return false
    const id = ++seq.current
    setBusy(true)
    try {
      const s = await transport.rpc<GameState>(fn, { p_room: session.roomId, p_token: session.token, ...args })
      if (s && (s as GameState).room) apply(s, id)
      setError(null)
      return true
    } catch (e) {
      setError((e as Error).message)
      void sync()
      return false
    } finally {
      setBusy(false)
    }
  }, [transport, session.roomId, session.token, apply, sync])

  // sinais de mudança + status da conexão
  useEffect(() => {
    if (!transport) return
    const a = transport.onSignal(session.roomId, () => { void sync() })
    const b = transport.onStatus(setStatus)
    return () => { a(); b() }
  }, [transport, session.roomId, sync])

  // polling de segurança
  const live = status === 'online'
  useEffect(() => {
    if (!transport) return
    void sync()
    const ms = transport.kind === 'host' ? 1000 : live ? 3000 : 1500
    const t = setInterval(() => void sync(), ms)
    return () => clearInterval(t)
  }, [transport, sync, live])

  // prazo vencido → pede avanço
  const deadline = state?.room?.phase_deadline
  useEffect(() => {
    if (!deadline) return
    const ms = Date.parse(deadline) - (Date.now() + offset.current) + 250
    const t = setTimeout(() => void sync(), Math.max(200, ms))
    return () => clearTimeout(t)
  }, [deadline, sync])

  const now = useCallback(() => Date.now() + offset.current, [])
  return { state, error, setError, fatal, busy, act, sync, now, live, status, kind: transport?.kind }
}

export function useCountdown(deadline: string | null | undefined, now: () => number) {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!deadline) { setLeft(0); return }
    const tick = () => setLeft(Math.max(0, Math.ceil((Date.parse(deadline) - now()) / 1000)))
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [deadline, now])
  return left
}
