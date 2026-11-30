// Canal público P2P onde os criadores anunciam suas salas públicas.
import { joinRoom } from 'trystero'
import { APP_ID } from './common'
import type { PublicRoom } from '../types'

type Lobby = {
  announce: (getList: () => Promise<PublicRoom[]>) => void
  watch: (cb: (rooms: PublicRoom[]) => void) => () => void
}

let lobby: Lobby | null = null

export function getLobby(): Lobby {
  if (lobby) return lobby
  const room = joinRoom({ appId: APP_ID, identity: 'none' }, 'lobby-v1')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ann = room.makeAction<any>('ann')
  const seen = new Map<string, { list: PublicRoom[]; at: number }>()
  const watchers = new Set<(r: PublicRoom[]) => void>()
  const announcers: (() => Promise<PublicRoom[]>)[] = []

  const ownLists = async () => (await Promise.all(announcers.map((f) => f().catch(() => [])))).flat()
  const emit = async () => {
    const now = Date.now()
    for (const [k, v] of seen) if (now - v.at > 16000) seen.delete(k)
    const all = [...(await ownLists()), ...[...seen.values()].flatMap((v) => v.list)]
    const uniq = [...new Map(all.map((r) => [r.code, r])).values()]
    watchers.forEach((w) => w(uniq))
  }
  const broadcast = async (target?: string) => {
    if (!announcers.length) return
    const list = await ownLists()
    await ann.send(list, target ? { target } : undefined).catch(() => {})
  }

  ann.onMessage((list: PublicRoom[], { peerId }) => {
    if (Array.isArray(list)) { seen.set(peerId, { list, at: Date.now() }); void emit() }
  })
  room.onPeerJoin(({ peerId }) => { void broadcast(peerId) })
  room.onPeerLeave(({ peerId }) => { seen.delete(peerId); void emit() })
  setInterval(() => { void broadcast(); if (watchers.size) void emit() }, 5000)

  lobby = {
    announce: (getList) => { announcers.push(getList); void broadcast() },
    watch: (cb) => { watchers.add(cb); void emit(); return () => { watchers.delete(cb) } },
  }
  return lobby
}
