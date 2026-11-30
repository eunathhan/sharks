// Escolhe como falar com o "servidor" do jogo:
// - Supabase (se configurado) ou servidor local de desenvolvimento;
// - P2P: o navegador do criador é o servidor (host) e os convidados conversam com ele.
import type { Status } from './p2p/common'

export class GameError extends Error {}

export interface Transport {
  kind: 'supabase' | 'host' | 'peer'
  rpc: <T = unknown>(fn: string, args?: Record<string, unknown>) => Promise<T>
  onSignal: (roomId: string, cb: () => void) => () => void
  onStatus: (cb: (s: Status) => void) => () => void
}

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') || ''
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || ''
/** Sem Supabase configurado o jogo usa o modo P2P. */
export const P2P = !SUPABASE_URL
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(SUPABASE_URL)

async function httpRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        ...(SUPABASE_ANON_KEY ? { authorization: `Bearer ${SUPABASE_ANON_KEY}` } : {}),
      },
      body: JSON.stringify(args),
    })
  } catch {
    throw new GameError('Sem conexão com o servidor. Tentando de novo...')
  }
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new GameError(data?.message || `Erro ${res.status}`)
  return data as T
}

let supa: Transport | null = null
function supabaseTransport(): Transport {
  if (supa) return supa
  supa = {
    kind: 'supabase',
    rpc: httpRpc,
    onSignal: (roomId, cb) => {
      if (isLocal || !SUPABASE_ANON_KEY) return () => {}
      let cleanup = () => {}
      let dead = false
      void import('@supabase/supabase-js').then(({ createClient }) => {
        if (dead) return
        const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } })
        const ch = sb.channel(`room:${roomId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'room_signals', filter: `room_id=eq.${roomId}` }, () => cb())
          .subscribe()
        cleanup = () => { void sb.removeChannel(ch) }
      })
      return () => { dead = true; cleanup() }
    },
    onStatus: (cb) => { cb(isLocal ? 'connecting' : 'online'); return () => {} },
  }
  return supa
}

/** Transporte para uma sala. `hostDb` existe quando este navegador é o criador (P2P). */
export async function transportFor(code: string, hostDb?: string): Promise<Transport> {
  if (!P2P) return supabaseTransport()
  if (hostDb) {
    const { getHost } = await import('./p2p/host')
    const h = await getHost(hostDb)
    h.listen(code)
    return h
  }
  const { getClient } = await import('./p2p/client')
  return getClient(code)
}

/** Cria uma sala. No modo P2P, este navegador passa a hospedar o jogo. */
export async function createRoom(args: Record<string, unknown>) {
  type R = { room_id: string; code: string; token: string; player_id: string }
  if (!P2P) return { ...(await httpRpc<R>('create_room', args)), hostDb: undefined as string | undefined }
  const { getHost } = await import('./p2p/host')
  const dbId = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  const h = await getHost(dbId)
  const r = await h.rpc<R>('create_room', args)
  h.listen(r.code)
  return { ...r, hostDb: dbId }
}

/** Lista de salas públicas (Supabase: consulta; P2P: anúncios no canal público). */
export function watchPublicRooms(cb: (rooms: import('./types').PublicRoom[]) => void): () => void {
  if (!P2P) {
    let alive = true
    const load = () => httpRpc<import('./types').PublicRoom[]>('list_public_rooms').then((r) => alive && cb(r)).catch(() => alive && cb([]))
    void load()
    const t = setInterval(load, 5000)
    return () => { alive = false; clearInterval(t) }
  }
  let stop = () => {}
  let dead = false
  void import('./p2p/lobby').then(({ getLobby }) => { if (!dead) stop = getLobby().watch(cb) })
  return () => { dead = true; stop() }
}
