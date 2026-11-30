import { useCallback, useEffect, useRef, useState } from 'react'
import { rpc, realtimeClient, GameError } from './api'
import type { GameState, Session } from './types'

/**
 * Sincroniza o estado da sala com o servidor.
 * - Realtime (Supabase): recebe um sinal a cada mudança e recarrega.
 * - Polling de segurança (mais rápido quando não há Realtime).
 * - Ao vencer o prazo da fase, pede ao servidor para avançar.
 */
export function useRoom(session: Session) {
  const [state, setState] = useState<GameState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState(false)
  const offset = useRef(0) // servidor - cliente (ms)
  const seq = useRef(0)
  const applied = useRef(0)

  const apply = useCallback((s: GameState, reqId: number) => {
    if (reqId < applied.current) return
    applied.current = reqId
    if (s.server_now) offset.current = Date.parse(s.server_now) - Date.now()
    setState(s)
  }, [])

  const sync = useCallback(async () => {
    const id = ++seq.current
    try {
      const s = await rpc<GameState>('get_state', { p_room: session.roomId, p_token: session.token })
      apply(s, id)
      setError(null)
    } catch (e) {
      const msg = (e as Error).message
      if (/Sessão inválida|não encontrada/.test(msg)) setFatal(msg)
      else setError(msg)
    }
  }, [session.roomId, session.token, apply])

  const act = useCallback(async (fn: string, args: Record<string, unknown> = {}) => {
    const id = ++seq.current
    setBusy(true)
    try {
      const s = await rpc<GameState>(fn, { p_room: session.roomId, p_token: session.token, ...args })
      if (s && (s as GameState).room) apply(s, id)
      setError(null)
      return true
    } catch (e) {
      setError(e instanceof GameError ? e.message : (e as Error).message)
      void sync()
      return false
    } finally {
      setBusy(false)
    }
  }, [session.roomId, session.token, apply, sync])

  // realtime
  useEffect(() => {
    const sb = realtimeClient()
    if (!sb) return
    const ch = sb.channel(`room:${session.roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_signals', filter: `room_id=eq.${session.roomId}` }, () => { void sync() })
      .subscribe((st) => setLive(st === 'SUBSCRIBED'))
    return () => { void sb.removeChannel(ch) }
  }, [session.roomId, sync])

  // polling
  useEffect(() => {
    void sync()
    const t = setInterval(() => { if (!document.hidden || !live) void sync() }, live ? 4000 : 1500)
    return () => clearInterval(t)
  }, [sync, live])

  // prazo vencido → pede avanço
  const deadline = state?.room?.phase_deadline
  useEffect(() => {
    if (!deadline) return
    const ms = Date.parse(deadline) - (Date.now() + offset.current) + 250
    const t = setTimeout(() => void sync(), Math.max(200, ms))
    return () => clearTimeout(t)
  }, [deadline, sync])

  const now = useCallback(() => Date.now() + offset.current, [])
  return { state, error, setError, fatal, busy, act, sync, now, live }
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
