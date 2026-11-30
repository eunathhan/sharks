// Testes das regras do servidor (rodam o SQL real no PGlite).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb } from '../local/db.mjs'

const { db, rpc } = await createDb()
const expire = (room) => db.query(`update sharks.rooms set phase_deadline = now() - interval '1 second' where id = $1`, [room])
const rejects = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true })

let room, code, leader
const players = []

test('cria sala privada e não aparece na lista pública', async () => {
  const r = await rpc('create_room', { p_nickname: 'Lider', p_avatar: 1, p_name: 'Sala Teste', p_is_public: false, p_max_players: 4, p_settings: { capital: 1000000 } })
  room = r.room_id; code = r.code; leader = r.token
  assert.match(code, /^[A-Z2-9]{6}$/)
  const list = await rpc('list_public_rooms')
  assert.equal(list.length, 0)
})

test('sala pública aparece na lista com vagas', async () => {
  const r = await rpc('create_room', { p_nickname: 'Outro', p_avatar: 2, p_name: 'Publica', p_is_public: true, p_max_players: 5, p_settings: {} })
  const list = await rpc('list_public_rooms')
  assert.equal(list.length, 1)
  assert.equal(list[0].code, r.code)
  assert.equal(list[0].players, 1)
})

test('entra pelo código, bloqueia apelido repetido e código errado', async () => {
  for (const n of ['Bia', 'Caio']) {
    players.push(await rpc('join_room', { p_code: code.toLowerCase(), p_nickname: n, p_avatar: 3, p_token: null }))
  }
  await rejects(rpc('join_room', { p_code: code, p_nickname: 'bia', p_avatar: 0, p_token: null }), /apelido/)
  await rejects(rpc('join_room', { p_code: 'ZZZZZ9', p_nickname: 'Xis', p_avatar: 0, p_token: null }), /não encontrada/)
})

test('só o líder inicia e exige 4 jogadores; sala cheia recusa', async () => {
  await rejects(rpc('start_game', { p_room: room, p_token: players[0].token }), /Só o líder/)
  await rejects(rpc('start_game', { p_room: room, p_token: leader }), /pelo menos 4/)
  players.push(await rpc('join_room', { p_code: code, p_nickname: 'Duda', p_avatar: 4, p_token: null }))
  await rejects(rpc('join_room', { p_code: code, p_nickname: 'Eva', p_avatar: 4, p_token: null }), /cheia/)
})

test('reconexão devolve o mesmo jogador; líder expulsa', async () => {
  const again = await rpc('join_room', { p_code: code, p_nickname: 'qualquer', p_avatar: 0, p_token: players[2].token })
  assert.equal(again.player_id, players[2].player_id)
  assert.equal(again.reconnected, true)
  await rejects(rpc('kick_player', { p_room: room, p_token: players[0].token, p_target: players[1].player_id }), /Só o líder/)
  await rpc('kick_player', { p_room: room, p_token: leader, p_target: players[2].player_id })
  const k = await rpc('get_state', { p_room: room, p_token: players[2].token })
  assert.equal(k.kicked, true)
  await rejects(rpc('join_room', { p_code: code, p_nickname: 'Duda', p_avatar: 0, p_token: players[2].token }), /removido/)
  players.pop()
  players.push(await rpc('join_room', { p_code: code, p_nickname: 'Duda2', p_avatar: 4, p_token: null }))
})

test('líder altera configurações; outros não', async () => {
  const s = await rpc('update_room', { p_room: room, p_token: leader, p_name: 'Tanque', p_is_public: false, p_max_players: 5, p_settings: { capital: 1000000, companies: 3, secret_bids: true } })
  assert.equal(s.room.name, 'Tanque')
  assert.equal(s.room.settings.companies, 3)
  await rejects(rpc('update_room', { p_room: room, p_token: players[0].token, p_name: 'Xyz', p_is_public: true, p_max_players: 5, p_settings: {} }), /Só o líder/)
})

let leaderObj
const all = () => [(leaderObj ??= { token: leader }), ...players]

test('partida completa: especialidade, pitch, perguntas, leilão e simulação', async () => {
  let s = await rpc('start_game', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'specialty')
  await rpc('choose_specialty', { p_room: room, p_token: leader, p_specialty: 'tecnologia' })
  await rejects(rpc('choose_specialty', { p_room: room, p_token: players[0].token, p_specialty: 'tecnologia' }), /Outro Shark/)
  await rejects(rpc('choose_specialty', { p_room: room, p_token: leader, p_specialty: 'moda' }), /já escolheu/)
  await rpc('choose_specialty', { p_room: room, p_token: players[0].token, p_specialty: 'moda' })
  await expire(room)
  s = await rpc('get_state', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'pitch')
  assert.ok(s.players.every((p) => p.specialty))
  assert.equal(new Set(s.players.map((p) => p.specialty)).size, 4)
  assert.equal(s.room.total_companies, 3)
  assert.equal(s.companies.length, 1, 'só a empresa atual é revelada')

  const byId = {}
  for (const p of all()) { const st = await rpc('get_state', { p_room: room, p_token: p.token }); byId[st.me] = p; p.id = st.me }

  for (let idx = 0; idx < 3; idx++) {
    s = await rpc('get_state', { p_room: room, p_token: leader })
    assert.equal(s.room.status, 'pitch')
    assert.equal(s.room.current_idx, idx)
    for (const p of all()) s = await rpc('ack_phase', { p_room: room, p_token: p.token, p_seq: s.room.phase_seq })
    assert.equal(s.room.status, 'questions')

    for (let t = 0; t < 4; t++) {
      s = await rpc('get_state', { p_room: room, p_token: leader })
      assert.equal(s.room.status, 'questions')
      const turnId = s.room.question_order[s.room.question_turn]
      const p = byId[turnId]
      const other = all().find((x) => x.id !== turnId)
      await rejects(rpc('ask_question', { p_room: room, p_token: other.token, p_key: 'margem' }), /vez/)
      if (t === 3) { await expire(room); continue } // último perde a vez por tempo
      const mine = await rpc('get_state', { p_room: room, p_token: p.token })
      const q = mine.questions.find((x) => x.company_idx === idx && x.player_id === turnId)
      assert.equal(q.options.length, 3)
      await rpc('ask_question', { p_room: room, p_token: p.token, p_key: q.options[0].key })
      await rejects(rpc('ask_question', { p_room: room, p_token: p.token, p_key: q.options[1].key }), /vez|já fez/)
    }
    s = await rpc('get_state', { p_room: room, p_token: leader })
    assert.equal(s.room.status, 'auction')
    assert.equal(s.questions.filter((q) => q.company_idx === idx && q.answer).length, 3)
    const comp = s.companies[idx]

    await rejects(rpc('place_offer', { p_room: room, p_token: leader, p_amount: 999999999, p_percent: 10 }), /Saldo insuficiente/)
    await rejects(rpc('place_offer', { p_room: room, p_token: leader, p_amount: 50000, p_percent: 95 }), /entre 1%/)
    const myCash = s.players.find((p) => p.id === byId[s.me].id).cash
    const amt = Math.min(Number(comp.ask_amount), Number(myCash))
    await rpc('place_offer', { p_room: room, p_token: leader, p_amount: amt, p_percent: comp.ask_percent })
    await rpc('place_offer', { p_room: room, p_token: players[0].token, p_amount: Math.round(Number(comp.ask_amount) * 0.6), p_percent: comp.ask_percent })
    const peek = await rpc('get_state', { p_room: room, p_token: players[1].token })
    assert.ok(peek.offers.every((o) => o.amount === null), 'propostas ficam secretas')
    assert.equal(peek.offers.length, 2)
    await rpc('place_offer', { p_room: room, p_token: players[1].token, p_amount: 0, p_percent: 0 })
    s = await rpc('place_offer', { p_room: room, p_token: players[2].token, p_amount: 0, p_percent: 0 })
    assert.ok(['verdict', 'counter'].includes(s.room.status), s.room.status)
    assert.ok(s.offers.some((o) => o.amount !== null), 'reveladas ao fim da rodada')
    if (s.room.status === 'counter') {
      const target = all().find((p) => p.id === s.room.counter.player_id)
      await rejects(rpc('respond_counter', { p_room: room, p_token: all().find((p) => p !== target).token, p_accept: true }), /não é para você/)
      s = await rpc('respond_counter', { p_room: room, p_token: target.token, p_accept: idx % 2 === 0 })
    }
    assert.equal(s.room.status, 'verdict')
    for (const p of all()) s = await rpc('ack_phase', { p_room: room, p_token: p.token, p_seq: s.room.phase_seq })
  }
  assert.equal(s.room.status, 'portfolio')
  assert.equal(s.companies.length, 3)
  for (const p of all()) s = await rpc('ack_phase', { p_room: room, p_token: p.token, p_seq: s.room.phase_seq })
  assert.equal(s.room.status, 'simulation')
  assert.ok(s.companies.every((c) => c.sim && c.sim.timeline.length > 0))
  await expire(room)
  s = await rpc('get_state', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'results')

  for (const p of s.players) {
    assert.ok(Number(p.cash) >= 0)
    const inv = s.companies.filter((c) => c.winner_id === p.id).reduce((a, c) => a + Number(c.deal_amount), 0)
    assert.equal(Number(p.cash) + inv, 1000000)
  }
  s = await rpc('play_again', { p_room: room, p_token: leader })
  assert.equal(s.room.status, 'lobby')
})

test('líder sai e a liderança é transferida; token falso é recusado', async () => {
  await rpc('leave_room', { p_room: room, p_token: leader })
  const s = await rpc('get_state', { p_room: room, p_token: players[0].token })
  assert.equal(s.room.leader_id, players[0].player_id)
  await rejects(rpc('get_state', { p_room: room, p_token: '00000000-0000-0000-0000-000000000000' }), /Sessão inválida/)
})

test('funções internas não ficam expostas ao papel anon', async () => {
  const r = await db.query(`select has_function_privilege('anon', 'sharks.advance(uuid)', 'execute') as ok,
    has_table_privilege('anon', 'sharks.players', 'select') as t`)
  assert.equal(r.rows[0].ok, false)
  assert.equal(r.rows[0].t, false)
})
