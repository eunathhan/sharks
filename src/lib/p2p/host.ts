// O navegador de quem cria a sala vira o servidor do jogo:
// roda o MESMO SQL do Supabase num Postgres embutido (PGlite, salvo no IndexedDB)
// e atende os pedidos dos convidados via WebRTC (Trystero).
import { joinRoom } from 'trystero'
import migration from '../../../supabase/migrations/0001_sharks.sql?raw'
import botsMigration from '../../../supabase/migrations/0002_bots.sql?raw'
import { APP_ID, READ_ONLY, REMOTE_ALLOWED, type RpcRequest, type RpcResponse } from './common'
import { getLobby } from './lobby'
import { GameError, type Transport } from '../transport'
import type { PublicRoom } from '../types'

const ROLES = `do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;`

const NAME = /^[a-z_]+$/

export interface Host extends Transport { dbId: string; listen: (code: string) => void }

const hosts = new Map<string, Promise<Host>>()
export function getHost(dbId: string): Promise<Host> {
  let h = hosts.get(dbId)
  if (!h) { h = createHost(dbId); hosts.set(dbId, h); h.catch(() => hosts.delete(dbId)) }
  return h
}

async function createHost(dbId: string): Promise<Host> {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = await PGlite.create(`idb://sharks-${dbId}`)
  const ready = (await db.query<{ ok: boolean }>(`select to_regclass('sharks.rooms') is not null as ok`)).rows[0].ok
  if (!ready) { await db.exec(ROLES); await db.exec(migration) }
  await db.exec(botsMigration) // idempotente: atualiza salas antigas também

  // uma chamada por vez = transações serializadas, como no servidor
  let chain: Promise<unknown> = Promise.resolve()
  const call = <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const run = async () => {
      if (!NAME.test(fn)) throw new GameError('Função inválida.')
      const keys = Object.keys(args).filter((k) => /^p_[a-z_]+$/.test(k))
      const params = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v })
      try {
        const res = await db.query<{ r: T }>(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, params)
        return res.rows[0].r
      } catch (e) { throw new GameError((e as Error).message) }
    }
    const p = chain.then(run, run)
    chain = p.catch(() => {})
    return p as Promise<T>
  }

  const listeners = new Set<() => void>()
  const signalers = new Set<() => void>()
  const notify = () => { listeners.forEach((f) => f()); signalers.forEach((f) => f()) }

  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const out = await call<T>(fn, args)
    if (!READ_ONLY.has(fn)) notify()
    return out
  }

  const listening = new Set<string>()
  function listen(code: string) {
    if (listening.has(code)) return
    listening.add(code)
    const room = joinRoom({ appId: APP_ID, identity: 'none' }, `room-${code}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rpcA = room.makeAction<any, any>('rpc', { kind: 'request' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hi = room.makeAction<any>('hi')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sig = room.makeAction<any>('sig')
    rpcA.onRequest(async (d: RpcRequest): Promise<RpcResponse> => {
      if (!d || !REMOTE_ALLOWED.has(d.fn)) return { ok: false, error: 'Ação não permitida.' }
      try { return { ok: true, data: await rpc(d.fn, d.args || {}) } } catch (e) { return { ok: false, error: (e as Error).message } }
    })
    room.onPeerJoin(({ peerId }) => { void hi.send({ code }, { target: peerId }).catch(() => {}) })
    void hi.send({ code }).catch(() => {})
    let pending = false
    signalers.add(() => {
      if (pending) return
      pending = true
      setTimeout(() => { pending = false; void sig.send(Date.now()).catch(() => {}) }, 60)
    })
  }

  // anuncia as salas públicas deste navegador no canal público
  getLobby().announce(() => call<PublicRoom[]>('list_public_rooms'))

  return {
    kind: 'host',
    dbId,
    listen,
    rpc,
    onSignal: (_roomId, cb) => { listeners.add(cb); return () => { listeners.delete(cb) } },
    onStatus: (cb) => { cb('online'); return () => {} },
  }
}
