// Servidor local para desenvolvimento SEM Supabase.
// Roda o mesmo SQL do servidor real num Postgres embutido (PGlite) e expõe
// a rota /rest/v1/rpc/<função> igual ao Supabase. Sem Realtime: o cliente
// detecta o modo local e sincroniza por polling.
// Uso: npm run dev:local  → API em http://localhost:54321
import http from 'node:http'
import { createDb, ALLOWED } from './db.mjs'

const PORT = Number(process.env.PORT || 54321)
const { rpc } = await createDb()

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }

  const m = req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)/)
  if (!m || !ALLOWED.has(m[1])) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"message":"não encontrado"}') }

  let body = ''
  for await (const chunk of req) body += chunk
  try {
    const args = body ? JSON.parse(body) : {}
    const out = await rpc(m[1], args)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(out))
  } catch (e) {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ message: e.message, code: e.code || 'P0001' }))
  }
})

server.listen(PORT, () => console.log(`SHARKS servidor local em http://localhost:${PORT}`))
