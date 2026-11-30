// Banco Postgres embutido (PGlite) para testes e para o servidor local.
// Executa exatamente o mesmo SQL que vai para o Supabase.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
export const ALLOWED = new Set([
  'list_public_rooms', 'create_room', 'join_room', 'get_state', 'set_ready', 'update_room',
  'kick_player', 'leave_room', 'close_room', 'start_game', 'choose_specialty', 'ack_phase',
  'ask_question', 'place_offer', 'respond_counter', 'play_again', 'add_bot', 'remove_bot',
])

export async function createDb() {
  const db = new PGlite()
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    end $$;`)
  for (const f of ['0001_sharks.sql', '0002_bots.sql']) await db.exec(readFileSync(join(root, 'supabase/migrations', f), 'utf8'))

  // fila: uma chamada por vez, como transações serializadas
  let chain = Promise.resolve()
  function rpc(fn, args = {}) {
    const run = async () => {
      if (!ALLOWED.has(fn)) throw Object.assign(new Error(`Função ${fn} não existe`), { status: 404 })
      const keys = Object.keys(args)
      const params = keys.map((k) => {
        const v = args[k]
        return v !== null && typeof v === 'object' ? JSON.stringify(v) : v
      })
      const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`
      const res = await db.query(sql, params)
      return res.rows[0].r
    }
    const p = chain.then(run, run)
    chain = p.catch(() => {})
    return p
  }
  return { db, rpc }
}
