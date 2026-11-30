// Bots: adicionados pelo líder e controlados pelo servidor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDb } from '../local/db.mjs'

const { db, rpc } = await createDb()
// faz a fase atual "envelhecer" para os bots poderem agir (eles esperam 2–4 s)
const age = (room) => db.query(`update sharks.rooms set phase_started_at = now() - interval '10 seconds' where id = $1`, [room])
const expire = (room) => db.query(`update sharks.rooms set phase_deadline = now() - interval '1 second' where id = $1`, [room])
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true })

let room, leader, guest

test('só o líder adiciona e remove bots; sala cheia recusa', async () => {
  const r = await rpc('create_room', { p_nickname: 'Solo', p_avatar: 1, p_name: 'Contra Bots', p_is_public: false, p_max_players: 5, p_settings: { companies: 4 } })
  room = r.room_id; leader = r.token
  guest = await rpc('join_room', { p_code: r.code, p_nickname: 'Visita', p_avatar: 2, p_token: null })
  await rejects(rpc('add_bot', { p_room: room, p_token: guest.token }), /Só o líder/)
  let s
  for (let i = 0; i < 3; i++) s = await rpc('add_bot', { p_room: room, p_token: leader })
  assert.equal(s.players.length, 5)
  assert.equal(s.players.filter((p) => p.is_bot).length, 3)
  assert.ok(s.players.filter((p) => p.is_bot).every((p) => p.is_ready && p.online && p.bot_style))
  await rejects(rpc('add_bot', { p_room: room, p_token: leader }), /cheia/)
  const bot = s.players.find((p) => p.is_bot)
  await rejects(rpc('remove_bot', { p_room: room, p_token: guest.token, p_target: bot.id }), /Só o líder/)
  await rejects(rpc('remove_bot', { p_room: room, p_token: leader, p_target: guest.player_id }), /Bot não encontrado/)
  s = await rpc('remove_bot', { p_room: room, p_token: leader, p_target: bot.id })
  assert.equal(s.players.length, 4)
  // o visitante sai: fica 1 humano + 2 bots; completa com mais 1 bot
  await rpc('leave_room', { p_room: room, p_token: guest.token })
  s = await rpc('add_bot', { p_room: room, p_token: leader })
  assert.equal(s.players.filter((p) => !p.left).length, 4)
})

test('partida completa: 1 humano + 3 bots, bots jogam sozinhos', async () => {
  let s = await rpc('start_game', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'specialty')
  await rpc('choose_specialty', { p_room: room, p_token: leader, p_specialty: 'tecnologia' })
  await age(room)
  s = await rpc('get_state', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'pitch', 'bots escolheram especialidade e a partida avançou')
  assert.equal(new Set(s.players.map((p) => p.specialty)).size, 4)

  let botQuestions = 0, botOffers = 0
  for (let guard = 0; guard < 200 && s.room.status !== 'results'; guard++) {
    const st = s.room.status
    if (st === 'pitch' || st === 'verdict' || st === 'portfolio') {
      s = await rpc('ack_phase', { p_room: room, p_token: leader, p_seq: s.room.phase_seq })
    } else if (st === 'questions') {
      const turn = s.room.question_order[s.room.question_turn]
      if (turn === s.me) {
        const q = s.questions.find((x) => x.company_idx === s.room.current_idx && x.player_id === s.me)
        s = await rpc('ask_question', { p_room: room, p_token: leader, p_key: q.options[0].key })
      }
    } else if (st === 'auction') {
      if (!s.offers.some((o) => o.player_id === s.me)) s = await rpc('place_offer', { p_room: room, p_token: leader, p_amount: 0, p_percent: 0 })
    } else if (st === 'counter') {
      if (s.room.counter.player_id === s.me) s = await rpc('respond_counter', { p_room: room, p_token: leader, p_accept: false })
    } else if (st === 'simulation') {
      await expire(room)
    }
    await age(room)
    s = await rpc('get_state', { p_room: room, p_token: leader })
  }
  assert.equal(s.room.status, 'results')

  const botIds = new Set(s.players.filter((p) => p.is_bot).map((p) => p.id))
  botQuestions = s.questions.filter((q) => botIds.has(q.player_id) && q.answer).length
  const offers = (await db.query(`select count(*)::int n from sharks.offers o join sharks.players p on p.id = o.player_id where p.is_bot and o.room_id = $1`, [room])).rows[0].n
  botOffers = offers
  assert.equal(botQuestions, 3 * 4, 'cada bot perguntou em todas as empresas')
  assert.equal(botOffers, 3 * 4, 'cada bot decidiu (ofertar ou passar) em todas as empresas')
  for (const p of s.players) {
    assert.ok(Number(p.cash) >= 0, 'saldo nunca negativo')
    const inv = s.companies.filter((c) => c.winner_id === p.id).reduce((a, c) => a + Number(c.deal_amount), 0)
    assert.equal(Number(p.cash) + inv, 1000000)
  }
})

test('bots não leem dados escondidos das empresas', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0002_bots.sql', import.meta.url), 'utf8')
  const brain = sql.slice(sql.indexOf('Cérebro dos bots'), sql.indexOf('Avança fases vencidas'))
  assert.ok(!/hidden/.test(brain.replace(/coluna "hidden"/g, '')), 'o cérebro dos bots não pode usar companies.hidden')
})

test('se só sobrarem bots, a sala é encerrada', async () => {
  const r = await rpc('create_room', { p_nickname: 'Dono', p_avatar: 1, p_name: 'Vai fechar', p_is_public: true, p_max_players: 4, p_settings: {} })
  await rpc('add_bot', { p_room: r.room_id, p_token: r.token })
  await rpc('leave_room', { p_room: r.room_id, p_token: r.token })
  const st = (await db.query(`select status from sharks.rooms where id = $1`, [r.room_id])).rows[0].status
  assert.equal(st, 'closed')
})
