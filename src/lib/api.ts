import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') || ''
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || ''
export const configured = Boolean(SUPABASE_URL)
/** Servidor local (npm run dev:local) não tem Realtime: usa polling. */
export const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(SUPABASE_URL)

let client: SupabaseClient | null = null
export function realtimeClient(): SupabaseClient | null {
  if (!configured || isLocal || !SUPABASE_ANON_KEY) return null
  if (!client) client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  return client
}

export class GameError extends Error {}

/** Chama uma função RPC do servidor. Todas as regras são validadas lá. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!configured) throw new GameError('Servidor não configurado.')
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
