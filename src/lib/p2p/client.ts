// Convidado: conversa com o navegador do criador da sala via WebRTC.
import { joinRoom } from 'trystero'
import { APP_ID, type RpcResponse, type Status } from './common'
import { GameError, type Transport } from '../transport'

const clients = new Map<string, Transport>()

export function getClient(code: string): Transport {
  let c = clients.get(code)
  if (!c) { c = createClient(code); clients.set(code, c) }
  return c
}

function createClient(code: string): Transport {
  const room = joinRoom({ appId: APP_ID, identity: 'none' }, `room-${code}`)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rpcA = room.makeAction<any, any>('rpc', { kind: 'request' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hi = room.makeAction<any>('hi')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sig = room.makeAction<any>('sig')

  let host: string | null = null
  let status: Status = 'connecting'
  const statusCbs = new Set<(s: Status) => void>()
  const signalCbs = new Set<() => void>()
  let waiters: ((id: string) => void)[] = []
  const setStatus = (s: Status) => { status = s; statusCbs.forEach((f) => f(s)) }

  hi.onMessage((_d, { peerId }) => {
    host = peerId
    setStatus('online')
    waiters.forEach((w) => w(peerId)); waiters = []
    signalCbs.forEach((f) => f())
  })
  sig.onMessage((_d, { peerId }) => { if (peerId === host) signalCbs.forEach((f) => f()) })
  room.onPeerLeave(({ peerId }) => { if (peerId === host) { host = null; setStatus('lost') } })

  const waitHost = (ms: number) => new Promise<string>((resolve, reject) => {
    if (host) return resolve(host)
    const t = setTimeout(() => {
      waiters = waiters.filter((w) => w !== ok)
      reject(new GameError('Não consegui falar com o criador da sala. Ele precisa estar com o jogo aberto. Tentando de novo...'))
    }, ms)
    const ok = (id: string) => { clearTimeout(t); resolve(id) }
    waiters.push(ok)
  })

  return {
    kind: 'peer',
    async rpc<T>(fn: string, args: Record<string, unknown> = {}) {
      const target = await waitHost(25000)
      let res: RpcResponse
      try {
        res = await rpcA.request({ fn, args }, { target, timeoutMs: 12000 })
      } catch {
        throw new GameError('O criador da sala não respondeu. Tentando de novo...')
      }
      if (!res.ok) throw new GameError(res.error)
      return res.data as T
    },
    onSignal: (_roomId, cb) => { signalCbs.add(cb); return () => { signalCbs.delete(cb) } },
    onStatus: (cb) => { statusCbs.add(cb); cb(status); return () => { statusCbs.delete(cb) } },
  }
}
