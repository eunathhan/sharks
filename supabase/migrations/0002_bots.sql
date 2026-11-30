-- =====================================================================
-- SHARKS — Bots (rodam no servidor, dentro do SQL)
-- Idempotente: pode ser aplicado mais de uma vez.
-- Os bots decidem só com dados públicos, respostas das perguntas e a
-- própria especialidade. Nunca leem a coluna "hidden" das empresas.
-- =====================================================================

alter table sharks.players add column if not exists is_bot boolean not null default false;
alter table sharks.players add column if not exists bot_style text;

-- bot está sempre "online"
create or replace function sharks.is_online(p sharks.players) returns boolean
language sql stable as $$ select p.is_bot or p.last_seen > now() - interval '20 seconds' $$;

create or replace function sharks.human_count(p_room uuid) returns int
language sql stable as $$
  select count(*)::int from sharks.players where room_id = p_room and not kicked and not left_room and not is_bot
$$;

-- liderança nunca vai para um bot
create or replace function sharks.fix_leader(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms; ld sharks.players; nxt sharks.players;
begin
  select * into r from sharks.rooms where id = p_room;
  select * into ld from sharks.players where id = r.leader_id;
  if ld.id is null or ld.kicked or ld.left_room or ld.last_seen < now() - interval '45 seconds' then
    select * into nxt from sharks.players p where room_id = p_room and not kicked and not left_room and not is_bot
      and p.last_seen > now() - interval '20 seconds' and p.id is distinct from r.leader_id order by seat limit 1;
    if nxt.id is not null then
      update sharks.rooms set leader_id = nxt.id where id = p_room;
      perform sharks.log(p_room, 'info', format('👑 %s agora é o líder da sala.', nxt.nickname));
    end if;
  end if;
end $$;

create or replace function public.leave_room(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; nxt uuid;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  update sharks.players set left_room = true, is_ready = false where id = pl.id;
  perform sharks.log(p_room, 'leave', format('👋 %s saiu da sala.', pl.nickname));
  if r.leader_id = pl.id then
    select id into nxt from sharks.players p where room_id = p_room and not kicked and not left_room and not is_bot
      order by sharks.is_online(p) desc, seat limit 1;
    if nxt is not null then
      update sharks.rooms set leader_id = nxt where id = p_room;
      perform sharks.log(p_room, 'info', format('👑 %s agora é o líder da sala.', (select nickname from sharks.players where id = nxt)));
    end if;
  end if;
  if sharks.human_count(p_room) = 0 then
    update sharks.rooms set status = 'closed', phase_deadline = null where id = p_room;
  end if;
  perform sharks.touch(p_room);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Adicionar / remover bots (só o líder, só no lobby)
-- ---------------------------------------------------------------------
create or replace function public.add_bot(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; v_name text; v_seat int; v_style text;
  names text[] := array['Bot Barracuda','Bot Martelo','Bot Tintureira','Bot Byte Branco','Bot Arraia','Bot Moreia','Bot Baleia Azul','Bot Piranha','Bot Megalodon','Bot Peixe-Espada'];
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode adicionar bots.'; end if;
  if r.status <> 'lobby' then raise exception 'Só é possível adicionar bots antes do início.'; end if;
  if sharks.active_count(p_room) >= r.max_players then raise exception 'A sala está cheia.'; end if;
  select n into v_name from unnest(names) n
    where n not in (select nickname from sharks.players where room_id = p_room and not kicked and not left_room)
    order by random() limit 1;
  if v_name is null then v_name := 'Bot ' || sharks.rint(100, 999); end if;
  select coalesce(min(s), 0) into v_seat from generate_series(0, 4) s
    where s not in (select seat from sharks.players where room_id = p_room and not kicked and not left_room);
  v_style := sharks.pick(array['cauteloso','equilibrado','agressivo']);
  insert into sharks.players(room_id, nickname, avatar, seat, is_ready, is_bot, bot_style)
    values (p_room, v_name, sharks.rint(0, 7), v_seat, true, true, v_style);
  perform sharks.log(p_room, 'join', format('🤖 %s (%s) entrou na sala.', v_name, v_style));
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.remove_bot(p_room uuid, p_token uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; b sharks.players;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode remover bots.'; end if;
  if r.status <> 'lobby' then raise exception 'Só é possível remover bots antes do início.'; end if;
  delete from sharks.players where id = p_target and room_id = p_room and is_bot returning * into b;
  if b.id is null then raise exception 'Bot não encontrado.'; end if;
  perform sharks.log(p_room, 'leave', format('🤖 %s saiu da sala.', b.nickname));
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

-- ---------------------------------------------------------------------
-- Cérebro dos bots
-- ---------------------------------------------------------------------
-- Leitura das respostas do empreendedor (só o texto público).
create or replace function sharks.bot_sentiment(p_room uuid, p_idx int) returns numeric
language plpgsql stable as $$
declare a text; s numeric := 0;
  good text[] := array['sob controle','pequena','quase não','experiente','fila de espera','70%','plano detalhado','patente','baixa rotatividade','risco é baixo','saudável','sondou'];
  bad text[] := array['vermelho','incêndio','saturado','pontual','sou eu que faço','não temos nada','ainda é baixa','metade entrou','contas atrasadas','de olho','a operação para','fogem do controle','consome','falta processo','promoção'];
  w text;
begin
  for a in select answer from sharks.questions where room_id = p_room and company_idx = p_idx and answer is not null loop
    foreach w in array good loop if position(w in a) > 0 then s := s + 0.07; end if; end loop;
    foreach w in array bad loop if position(w in a) > 0 then s := s - 0.09; end if; end loop;
  end loop;
  return sharks.clamp(s, -0.35, 0.3);
end $$;

-- Valor que o bot acha que a empresa vale (usando só dados públicos).
create or replace function sharks.bot_value(p_room uuid, p_idx int, p_bot sharks.players) returns numeric
language plpgsql stable as $$
declare c jsonb; rev numeric; margin numeric; mp numeric; debt_ratio numeric; q numeric; v numeric;
begin
  select pub into c from sharks.companies where room_id = p_room and idx = p_idx;
  rev := greatest((c->>'revenue')::numeric, 1);
  margin := (c->>'profit')::numeric / rev;
  mp := case c->>'market_potential' when 'Gigante' then 1 when 'Alto' then 0.75 when 'Médio' then 0.5 else 0.2 end;
  debt_ratio := (c->>'debt')::numeric / (rev * 6);
  q := 0.25 * sharks.clamp((margin + 0.1) / 0.4, 0, 1)
     + 0.25 * sharks.clamp((c->>'growth')::numeric / 25, 0, 1)
     + 0.20 * mp
     + 0.15 * (1 - sharks.clamp(debt_ratio, 0, 1))
     + 0.075
     + sharks.bot_sentiment(p_room, p_idx);
  q := sharks.clamp(q, 0, 1);
  v := (c->>'valuation')::numeric * (0.45 + 1.15 * q);
  if p_bot.specialty = c->>'segment' then v := v * 1.12; end if;
  return v;
end $$;

create or replace function sharks.bot_required(style text) returns numeric
language sql immutable as $$
  select case style when 'cauteloso' then 1.15 when 'agressivo' then 0.85 else 1.0 end
$$;

-- Executa as ações pendentes dos bots. Retorna true se algum bot agiu.
create or replace function sharks.bots_act(p_room uuid) returns boolean
language plpgsql as $$
declare
  r sharks.rooms; b sharks.players; elapsed numeric; delay numeric; c jsonb; q sharks.questions; k text;
  pref text[] := array['divida','margem','concorrencia','gestao','crescimento','risco','clientes','uso','patente','equipe','valuation','saida'];
  v_est numeric; va numeric; vo numeric; ask numeric; budget numeric; amt bigint; pct numeric; remaining int; share numeric;
  acted boolean := false; ans text; ok boolean;
  specs text[] := array['varejo','tecnologia','alimentacao','imobiliario','moda','financas'];
begin
  select * into r from sharks.rooms where id = p_room;
  if r.status in ('lobby', 'results', 'closed', 'simulation') or r.phase_started_at is null then return false; end if;
  elapsed := extract(epoch from now() - r.phase_started_at);

  for b in select * from sharks.players where room_id = p_room and is_bot and not kicked and not left_room order by seat loop
    delay := 2 + ((b.seat * 7 + r.phase_seq) % 3);
    continue when elapsed < delay;

    if r.status = 'specialty' and b.specialty is null then
      update sharks.players set specialty = (
        select s from unnest(specs) s where s not in (select coalesce(specialty, '') from sharks.players where room_id = p_room)
        order by random() limit 1) where id = b.id returning * into b;
      perform sharks.log(p_room, 'info', format('🎯 %s é especialista em %s.', b.nickname, sharks.seg_label(b.specialty)));
      acted := true;

    elsif r.status in ('pitch', 'verdict', 'portfolio') and b.ack_seq < r.phase_seq then
      update sharks.players set ack_seq = r.phase_seq where id = b.id;
      acted := true;

    elsif r.status = 'questions' and r.question_order[r.question_turn + 1] = b.id then
      select * into q from sharks.questions where room_id = p_room and company_idx = r.current_idx and player_id = b.id;
      if q.chosen is null and q.options is not null then
        select x into k from unnest(pref) with ordinality as t(x, o) where x = any(q.options) order by o limit 1;
        k := coalesce(k, q.options[1]);
        ans := sharks.question_answer(p_room, r.current_idx, k);
        update sharks.questions set chosen = k, answer = ans, asked_at = now()
          where room_id = p_room and company_idx = r.current_idx and player_id = b.id;
        select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
        perform sharks.log(p_room, 'question', format('❓ %s: "%s"', b.nickname, sharks.question_text(k)));
        perform sharks.log(p_room, 'answer', format('💬 %s: "%s"', c->>'founder', ans));
        update sharks.rooms set question_turn = question_turn + 1 where id = p_room;
        perform sharks.open_question_turn(p_room);
        return true; -- a fase mudou; a próxima ação espera o novo tempo
      end if;

    elsif r.status = 'auction' and not exists (
        select 1 from sharks.offers where room_id = p_room and company_idx = r.current_idx and player_id = b.id) then
      select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
      va := (c->>'valuation')::numeric; ask := (c->>'ask_amount')::numeric;
      v_est := sharks.bot_value(p_room, r.current_idx, b) * sharks.rnd(0.93, 1.07);
      vo := least(v_est / sharks.bot_required(b.bot_style), va * 1.05);
      select count(*) into remaining from sharks.companies where room_id = p_room and idx > r.current_idx;
      share := case b.bot_style when 'cauteloso' then 0.35 when 'agressivo' then 0.7 else 0.5 end;
      if remaining = 0 then share := 1; end if;
      budget := b.cash * share;
      amt := (floor(least(ask, budget) / 1000) * 1000)::bigint;
      if vo < va * 0.6 or amt < ask * 0.5 or amt < 1000 then
        insert into sharks.offers(room_id, company_idx, player_id, amount, percent) values (p_room, r.current_idx, b.id, 0, 0);
        perform sharks.log(p_room, 'pass', format('🙅 %s está fora.', b.nickname));
      else
        pct := round(sharks.clamp(amt * 100.0 / vo, 1, 80), 1);
        insert into sharks.offers(room_id, company_idx, player_id, amount, percent) values (p_room, r.current_idx, b.id, amt, pct);
        if coalesce((r.settings->>'secret_bids')::boolean, true) then
          perform sharks.log(p_room, 'offer', format('✉️ %s enviou uma proposta secreta.', b.nickname));
        else
          perform sharks.log(p_room, 'offer', format('💵 %s oferece %s por %s%%.', b.nickname, sharks.brl(amt), sharks.pct(pct)));
        end if;
      end if;
      acted := true;

    elsif r.status = 'counter' and (r.counter->>'player_id')::uuid = b.id then
      v_est := sharks.bot_value(p_room, r.current_idx, b);
      vo := (r.counter->>'amount')::numeric * 100 / (r.counter->>'percent')::numeric;
      ok := false;
      if v_est / sharks.bot_required(b.bot_style) * 1.05 >= vo and b.cash >= (r.counter->>'amount')::bigint then
        ok := sharks.close_deal(p_room, b.id, (r.counter->>'amount')::bigint, (r.counter->>'percent')::numeric,
          format('%s aceitou a contraproposta.', b.nickname));
      end if;
      if not ok then
        perform sharks.log(p_room, 'nodeal', format('❌ %s recusou a contraproposta.', b.nickname));
        perform sharks.no_deal(p_room, format('%s recusou a contraproposta.', b.nickname));
      end if;
      perform sharks.set_phase(p_room, 'verdict', 10);
      return true;
    end if;
  end loop;
  return acted;
end $$;

-- Avança fases vencidas e deixa os bots agirem.
create or replace function sharks.maybe_advance(p_room uuid) returns boolean
language plpgsql as $$
declare r sharks.rooms; i int := 0; moved boolean := false;
begin
  loop
    exit when i >= 16;
    i := i + 1;
    if sharks.bots_act(p_room) then moved := true; end if;
    select * into r from sharks.rooms where id = p_room;
    exit when r.status in ('lobby', 'results', 'closed');
    exit when not ((r.phase_deadline is not null and now() >= r.phase_deadline) or sharks.all_done(p_room));
    perform sharks.advance(p_room);
    moved := true;
  end loop;
  return moved;
end $$;

-- Estado: marca bots (e mostra bots sempre prontos).
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'sharks' and p.proname = 'state_json_base') then
    alter function sharks.state_json(uuid, uuid) rename to state_json_base;
  end if;
end $$;

create or replace function sharks.state_json(p_room uuid, p_me uuid) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  v := sharks.state_json_base(p_room, p_me);
  return jsonb_set(v, '{players}', coalesce((
    select jsonb_agg(case when pl.is_bot then e || jsonb_build_object('is_bot', true, 'is_ready', true, 'online', true, 'bot_style', pl.bot_style)
                          else e || jsonb_build_object('is_bot', false) end order by ord)
    from jsonb_array_elements(v->'players') with ordinality as t(e, ord)
    left join sharks.players pl on pl.id = (e->>'id')::uuid), '[]'::jsonb));
end $$;

-- Permissões
revoke all on all functions in schema sharks from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema sharks from anon, authenticated';
    execute 'grant execute on function public.add_bot(uuid,uuid), public.remove_bot(uuid,uuid,uuid), public.leave_room(uuid,uuid) to anon, authenticated';
  end if;
end $$;
