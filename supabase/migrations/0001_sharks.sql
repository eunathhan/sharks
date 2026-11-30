-- =====================================================================
-- SHARKS — schema e regras do servidor (Supabase / Postgres)
-- Toda regra de jogo roda aqui, em funções SECURITY DEFINER.
-- As tabelas do jogo ficam no schema "sharks", que NÃO é exposto pela API.
-- O navegador só chama as funções RPC públicas abaixo e escuta
-- public.room_signals (Realtime) para saber quando recarregar o estado.
-- =====================================================================

create schema if not exists sharks;
revoke all on schema sharks from public;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists sharks.rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  name             text not null,
  is_public        boolean not null default true,
  max_players      int not null default 5 check (max_players in (4,5)),
  settings         jsonb not null,
  status           text not null default 'lobby',
  leader_id        uuid,
  current_idx      int not null default 0,
  question_turn    int not null default 0,
  question_order   uuid[] not null default '{}',
  counter          jsonb,
  verdict          jsonb,
  phase_seq        int not null default 0,
  phase_started_at timestamptz,
  phase_deadline   timestamptz,
  game_no          int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists sharks.players (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references sharks.rooms(id) on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  nickname   text not null,
  avatar     int not null default 0,
  seat       int not null,
  is_ready   boolean not null default false,
  specialty  text,
  cash       bigint not null default 0,
  ack_seq    int not null default -1,
  kicked     boolean not null default false,
  left_room  boolean not null default false,
  last_seen  timestamptz not null default now(),
  joined_at  timestamptz not null default now()
);
create index if not exists players_room_idx on sharks.players(room_id);

create table if not exists sharks.companies (
  room_id      uuid not null references sharks.rooms(id) on delete cascade,
  idx          int not null,
  pub          jsonb not null,
  hidden       jsonb not null,
  status       text not null default 'pending', -- pending | sold | unsold
  winner_id    uuid,
  deal_amount  bigint,
  deal_percent numeric,
  sim          jsonb,
  primary key (room_id, idx)
);

create table if not exists sharks.questions (
  room_id     uuid not null references sharks.rooms(id) on delete cascade,
  company_idx int not null,
  player_id   uuid not null,
  turn        int not null,
  options     text[] not null,
  chosen      text,
  answer      text,
  asked_at    timestamptz,
  primary key (room_id, company_idx, player_id)
);

create table if not exists sharks.offers (
  room_id     uuid not null references sharks.rooms(id) on delete cascade,
  company_idx int not null,
  player_id   uuid not null,
  amount      bigint not null,        -- 0 = passou
  percent     numeric not null,
  updated_at  timestamptz not null default now(),
  primary key (room_id, company_idx, player_id)
);

create table if not exists sharks.feed (
  id         bigserial primary key,
  room_id    uuid not null references sharks.rooms(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind       text not null,
  text       text not null
);
create index if not exists feed_room_idx on sharks.feed(room_id, id);

-- Sinal público para o Realtime: só contém id da sala e um contador.
create table if not exists public.room_signals (
  room_id    uuid primary key,
  version    bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.room_signals enable row level security;
drop policy if exists "sinais visiveis" on public.room_signals;
create policy "sinais visiveis" on public.room_signals for select using (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.room_signals;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Utilitários internos
-- ---------------------------------------------------------------------
create or replace function sharks.rnd(a numeric, b numeric) returns numeric
language sql volatile as $$ select a + (b - a) * random()::numeric $$;

create or replace function sharks.rint(a int, b int) returns int
language sql volatile as $$ select a + floor(random() * (b - a + 1))::int $$;

create or replace function sharks.pick(arr text[]) returns text
language sql volatile as $$ select arr[1 + floor(random() * array_length(arr, 1))::int] $$;

create or replace function sharks.clamp(v numeric, lo numeric, hi numeric) returns numeric
language sql immutable as $$ select greatest(lo, least(hi, v)) $$;

create or replace function sharks.brl(v numeric) returns text
language sql immutable as $$
  select 'R$ ' || replace(to_char(round(v), 'FM999G999G999G990'), ',', '.')
$$;

create or replace function sharks.pct(v numeric) returns text
language sql immutable as $$ select trim_scale(round(v, 1))::text $$;

create or replace function sharks.touch(p_room uuid) returns void
language sql as $$
  update sharks.rooms set updated_at = now() where id = p_room;
  insert into public.room_signals(room_id, version, updated_at) values (p_room, 1, now())
  on conflict (room_id) do update set version = public.room_signals.version + 1, updated_at = now();
$$;

create or replace function sharks.log(p_room uuid, p_kind text, p_text text) returns void
language sql as $$ insert into sharks.feed(room_id, kind, text) values (p_room, p_kind, p_text) $$;

create or replace function sharks.seg_label(s text) returns text
language sql immutable as $$
  select case s
    when 'varejo' then 'Varejo' when 'tecnologia' then 'Tecnologia'
    when 'alimentacao' then 'Alimentação' when 'imobiliario' then 'Imobiliário'
    when 'moda' then 'Moda' when 'financas' then 'Finanças' else s end
$$;

-- Jogador autenticado pelo token secreto. Lança erro se inválido.
create or replace function sharks.auth(p_room uuid, p_token uuid) returns sharks.players
language plpgsql as $$
declare pl sharks.players;
begin
  select * into pl from sharks.players where room_id = p_room and token = p_token;
  if not found then raise exception 'Sessão inválida para esta sala.'; end if;
  if pl.kicked then raise exception 'Você foi removido desta sala pelo líder.'; end if;
  if pl.left_room then raise exception 'Você saiu desta sala.'; end if;
  update sharks.players set last_seen = now() where id = pl.id;
  return pl;
end $$;

create or replace function sharks.active_count(p_room uuid) returns int
language sql stable as $$
  select count(*)::int from sharks.players where room_id = p_room and not kicked and not left_room
$$;

create or replace function sharks.is_online(p sharks.players) returns boolean
language sql stable as $$ select p.last_seen > now() - interval '20 seconds' $$;

create or replace function sharks.set_phase(p_room uuid, p_status text, p_seconds numeric) returns void
language sql as $$
  update sharks.rooms set status = p_status, phase_seq = phase_seq + 1,
    phase_started_at = now(),
    phase_deadline = case when p_seconds is null then null else now() + make_interval(secs => p_seconds::double precision) end
  where id = p_room;
$$;

create or replace function sharks.default_settings() returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'capital', 1000000, 'companies', 8, 'pitch_time', 45, 'question_time', 25,
    'auction_time', 45, 'sim_speed', 'normal', 'secret_bids', true)
$$;

create or replace function sharks.clean_settings(p jsonb) returns jsonb
language plpgsql immutable as $$
declare d jsonb := sharks.default_settings(); s jsonb := coalesce(p, '{}'::jsonb);
begin
  return jsonb_build_object(
    'capital', sharks.clamp(coalesce((s->>'capital')::numeric, (d->>'capital')::numeric), 100000, 100000000)::bigint,
    'companies', sharks.clamp(coalesce((s->>'companies')::int, 8), 3, 12)::int,
    'pitch_time', sharks.clamp(coalesce((s->>'pitch_time')::int, 45), 10, 180)::int,
    'question_time', sharks.clamp(coalesce((s->>'question_time')::int, 25), 10, 120)::int,
    'auction_time', sharks.clamp(coalesce((s->>'auction_time')::int, 45), 15, 180)::int,
    'sim_speed', case when s->>'sim_speed' in ('lenta','normal','rapida') then s->>'sim_speed' else 'normal' end,
    'secret_bids', coalesce((s->>'secret_bids')::boolean, true));
end $$;

create or replace function sharks.sim_seconds(p_settings jsonb) returns int
language sql immutable as $$
  select case p_settings->>'sim_speed' when 'lenta' then 48 when 'rapida' then 16 else 30 end
$$;

-- ---------------------------------------------------------------------
-- Geração das empresas
-- ---------------------------------------------------------------------
create or replace function sharks.gen_company(p_room uuid, p_idx int, p_segment text, p_capital bigint)
returns void language plpgsql as $$
declare
  pre text[]; suf text[]; prod text[]; cust_lo int; cust_hi int;
  v_name text; v_tries int := 0;
  founders text[] := array['Ana','Bruno','Carla','Diego','Elisa','Fábio','Gabi','Heitor','Iara','João','Karina','Lucas','Marina','Nando','Olívia','Paulo','Rafa','Sofia','Tiago','Vivi','Wesley','Yasmin','Zeca','Lia'];
  surnames text[] := array['Souza','Lima','Ferreira','Rocha','Alves','Martins','Barbosa','Ribeiro','Costa','Nunes','Teixeira','Moura','Pires','Campos','Duarte'];
  cities text[] := array['São Paulo','Recife','Curitiba','Belo Horizonte','Salvador','Porto Alegre','Manaus','Fortaleza','Goiânia','Florianópolis','Belém','Campinas','Natal','Vitória','Cuiabá'];
  starts text[] := array['na garagem de casa','com a rescisão do antigo emprego','vendendo para os vizinhos','depois de uma viagem ao exterior','com um empréstimo da família','numa feira universitária','durante a pandemia','com R$ 500 e muita coragem'];
  goals text[] := array['expandir para outros estados','contratar um time de vendas','montar uma fábrica própria','investir pesado em marketing','ganhar escala nacional','abrir novas unidades','lançar um aplicativo próprio','exportar para a América Latina'];
  risks_all text[] := array['Dependência de um único fornecedor','Margens apertadas','Concorrência de grandes redes','Regulação do setor','Sazonalidade nas vendas','Fundador centraliza tudo','Inadimplência de clientes','Produto fácil de copiar','Custo alto para conquistar clientes','Alta rotatividade da equipe','Câmbio afeta os custos','Dívida bancária cara'];
  mgmt int; fin int; grow int; risk int; comp int; q numeric; fair numeric; flex numeric; acq int;
  ask_amount bigint; ask_pct int; va numeric; revenue bigint; margin numeric; profit bigint;
  growth_pct int; debt bigint; customers int; mp text; mp_score numeric; founder text; city text; product text;
  r1 text; r2 text; story text; colors text[] := array['#2bd97c','#f5c542','#3aa0ff','#ff5d73','#b06bff','#ff9f43','#23d5d5','#e8e8e8'];
begin
  case p_segment
    when 'varejo' then
      pre := array['Mega','Super','Clube','Rede','Mercado','Empório','Loja','Casa','Ponto','Bazar'];
      suf := array['Bairro','Já','Total','Fácil','Popular','Express','do Povo','Center','Mais','Brasil'];
      prod := array['mercadinho autônomo em condomínios','loja de utilidades com entrega em 1 hora','rede de minimercados de bairro','marketplace de produtos usados','máquina de venda automática de itens de farmácia','loja de pet shop com assinatura de ração'];
      cust_lo := 800; cust_hi := 40000;
    when 'tecnologia' then
      pre := array['Byte','Nuvem','Pixel','Quantum','Code','Data','Robo','Neo','Giga','Logic'];
      suf := array['Lab','Hub','Flow','Soft','IA','Stack','Mind','Sync','Tech','Ware'];
      prod := array['app que agenda consultas médicas','IA que corrige redações do ENEM','plataforma de gestão para salões de beleza','software de controle de frota','robô de atendimento via WhatsApp','sistema de ponto eletrônico por reconhecimento facial'];
      cust_lo := 50; cust_hi := 120000;
    when 'alimentacao' then
      pre := array['Sabor','Grão','Fit','Brasa','Tempero','Doce','Horta','Café','Forno','Raiz'];
      suf := array['da Vó','Natural','Burger','Bowl','Gourmet','Express','Mineiro','Delivery','& Cia','do Sertão'];
      prod := array['hambúrguer artesanal em food truck','marmitas saudáveis por assinatura','sorvete de frutas do cerrado','café especial em cápsulas','pão de queijo congelado gourmet','cerveja artesanal sem glúten'];
      cust_lo := 500; cust_hi := 60000;
    when 'imobiliario' then
      pre := array['Casa','Lar','Teto','Vila','Prédio','Chave','Morar','Terra','Bloco','Quadra'];
      suf := array['Prime','Smart','Fácil','Urbano','Já','Invest','Office','Club','Moderno','Lofts'];
      prod := array['coliving para estudantes','plataforma de aluguel sem fiador','construtora de casas modulares','gestão de imóveis para temporada','escritórios compartilhados no interior','reforma de apartamentos por assinatura'];
      cust_lo := 30; cust_hi := 8000;
    when 'moda' then
      pre := array['Estilo','Trama','Fio','Look','Moda','Agulha','Vibe','Ponto','Corte','Tecido'];
      suf := array['Urbano','Brasil','Eco','Street','Chic','Atelier','Fit','Retrô','Tropical','Lab'];
      prod := array['tênis feitos de garrafa PET','aluguel de roupas de festa','moda plus size sob medida','camisetas com estampas da cultura nordestina','brechó online com curadoria','biquínis de tecido reciclado'];
      cust_lo := 300; cust_hi := 50000;
    else
      pre := array['Cofre','Moeda','Crédito','Banco','Conta','Pix','Cash','Grana','Lucro','Poupa'];
      suf := array['Fácil','Seguro','Digital','Jovem','Pay','Bank','Mais','Livre','Já','Certo'];
      prod := array['cartão pré-pago para adolescentes','crédito para pequenos agricultores','app de controle de gastos para casais','maquininha de cartão para ambulantes','seguro de celular por assinatura','consórcio digital para motos'];
      cust_lo := 200; cust_hi := 90000;
  end case;

  loop
    v_name := sharks.pick(pre) || ' ' || sharks.pick(suf);
    exit when not exists (select 1 from sharks.companies where room_id = p_room and pub->>'name' = v_name) or v_tries > 15;
    v_tries := v_tries + 1;
  end loop;

  mgmt := sharks.rint(15, 95); fin := sharks.rint(10, 95); grow := sharks.rint(10, 98);
  risk := sharks.rint(5, 90); comp := sharks.rint(5, 95);
  q := (mgmt + fin + grow + (100 - risk) + (100 - comp)) / 5.0;
  fair := round(sharks.clamp(0.40 + q / 100.0 * 1.15 + sharks.rnd(-0.18, 0.18), 0.25, 1.9), 3);
  flex := round(sharks.rnd(0.70, 0.95), 3);
  acq := sharks.rint(0, 60);

  ask_amount := (round(p_capital * sharks.rnd(0.12, 0.42) / 10000) * 10000)::bigint;
  ask_pct := sharks.rint(5, 35);
  va := ask_amount * 100.0 / ask_pct;
  revenue := (round(va * sharks.rnd(0.010, 0.035) / 100) * 100)::bigint;
  margin := sharks.clamp((fin - 40) / 260.0 + sharks.rnd(-0.06, 0.06), -0.25, 0.35);
  profit := (round(revenue * margin / 100) * 100)::bigint;
  growth_pct := sharks.clamp(round(grow / 6.0 + sharks.rnd(-4, 4)), 0, 30)::int;
  debt := (round(revenue * sharks.rnd(0, 7) * (1 - fin / 120.0) / 1000) * 1000)::bigint;
  customers := sharks.rint(cust_lo, cust_hi);
  mp_score := grow + sharks.rnd(-20, 20);
  mp := case when mp_score < 35 then 'Baixo' when mp_score < 60 then 'Médio' when mp_score < 82 then 'Alto' else 'Gigante' end;
  founder := sharks.pick(founders) || ' ' || sharks.pick(surnames);
  city := sharks.pick(cities);
  product := sharks.pick(prod);
  r1 := sharks.pick(risks_all);
  loop r2 := sharks.pick(risks_all); exit when r2 <> r1; end loop;
  story := format('%s, de %s, criou a %s: %s. Começou %s e hoje busca um Shark para %s.',
                  founder, city, v_name, product, sharks.pick(starts), sharks.pick(goals));

  insert into sharks.companies(room_id, idx, pub, hidden) values (p_room, p_idx,
    jsonb_build_object(
      'name', v_name, 'segment', p_segment, 'segment_label', sharks.seg_label(p_segment),
      'founder', founder, 'founder_avatar', sharks.rint(0, 7), 'city', city, 'product', product,
      'story', story, 'revenue', revenue, 'profit', profit, 'customers', customers,
      'growth', growth_pct, 'debt', debt, 'risks', jsonb_build_array(r1, r2),
      'market_potential', mp, 'ask_amount', ask_amount, 'ask_percent', ask_pct,
      'valuation', round(va), 'logo_color', sharks.pick(colors), 'logo_seed', sharks.rint(1, 999999)),
    jsonb_build_object('mgmt', mgmt, 'fin', fin, 'grow', grow, 'risk', risk, 'comp', comp,
      'quality', round(q, 1), 'fair', fair, 'flex', flex, 'acq', acq));
end $$;

create or replace function sharks.gen_companies(p_room uuid) returns void
language plpgsql as $$
declare
  r sharks.rooms; n int; segs text[] := array['varejo','tecnologia','alimentacao','imobiliario','moda','financas'];
  chosen text[] := '{}'; i int;
begin
  select * into r from sharks.rooms where id = p_room;
  n := (r.settings->>'companies')::int;
  delete from sharks.companies where room_id = p_room;
  -- garante variedade: cada segmento aparece antes de repetir
  select array_agg(s order by random()) into chosen from unnest(segs) s;
  while array_length(chosen, 1) < n loop
    chosen := chosen || (select array_agg(s order by random()) from unnest(segs) s);
  end loop;
  chosen := (select array_agg(x order by random()) from unnest(chosen[1:n]) x);
  for i in 1..n loop
    perform sharks.gen_company(p_room, i - 1, chosen[i], (r.settings->>'capital')::bigint);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Perguntas
-- ---------------------------------------------------------------------
create or replace function sharks.question_text(k text) returns text
language sql immutable as $$
  select case k
    when 'margem' then 'Qual é a sua margem de lucro de verdade?'
    when 'divida' then 'Como vocês vão pagar essas dívidas?'
    when 'concorrencia' then 'Quem são seus concorrentes e por que você ganha deles?'
    when 'gestao' then 'Quem toca o dia a dia da empresa?'
    when 'crescimento' then 'Esse crescimento é sustentável?'
    when 'risco' then 'Qual é o maior risco do seu negócio?'
    when 'clientes' then 'Seus clientes voltam a comprar?'
    when 'valuation' then 'Por que sua empresa vale tudo isso?'
    when 'uso' then 'O que exatamente você vai fazer com o dinheiro?'
    when 'patente' then 'Vocês têm algo que ninguém consegue copiar?'
    when 'equipe' then 'Como é a sua equipe hoje?'
    when 'saida' then 'Alguém já quis comprar a sua empresa?'
    else k end
$$;

create or replace function sharks.tier3(v numeric, good text, mid text, bad text) returns text
language sql immutable as $$ select case when v >= 66 then good when v >= 38 then mid else bad end $$;

create or replace function sharks.question_answer(p_room uuid, p_idx int, k text) returns text
language plpgsql as $$
declare c sharks.companies; h jsonb; p jsonb; mg numeric;
begin
  select * into c from sharks.companies where room_id = p_room and idx = p_idx;
  h := c.hidden; p := c.pub;
  case k
    when 'margem' then
      mg := case when (p->>'revenue')::numeric > 0 then round((p->>'profit')::numeric * 100 / (p->>'revenue')::numeric) else 0 end;
      return format('Hoje a margem está em %s%%. ', mg) || sharks.tier3((h->>'fin')::numeric,
        'E os custos estão sob controle: negociamos bem com fornecedores.',
        'Dá para melhorar, mas ainda pagamos caro em alguns insumos.',
        'Confesso que alguns meses fecham no vermelho... os custos fogem do controle.');
    when 'divida' then
      return sharks.tier3((h->>'fin')::numeric,
        'A dívida é pequena e já está renegociada com juros baixos. Caixa saudável.',
        'Temos parcelas em dia, mas a dívida consome parte do caixa todo mês.',
        'Sendo honesto... parte do investimento iria para apagar incêndio com o banco.');
    when 'concorrencia' then
      return sharks.tier3(100 - (h->>'comp')::numeric,
        'Quase não temos concorrentes diretos. Chegamos primeiro nesse nicho.',
        'Tem concorrência, sim, mas nosso atendimento faz a diferença.',
        'Os grandes do mercado estão de olho e já lançaram algo parecido...');
    when 'gestao' then
      return sharks.tier3((h->>'mgmt')::numeric,
        'Temos um time de gestão experiente, com metas e indicadores semanais.',
        'Eu e meu sócio dividimos tudo. Funciona, mas falta processo.',
        'Sou eu que faço tudo: vendas, financeiro, entrega... não sobra tempo.');
    when 'crescimento' then
      return sharks.tier3((h->>'grow')::numeric,
        'Sim! A demanda está reprimida, temos fila de espera de clientes.',
        'Crescemos bem, mas parte veio de uma promoção que não vai se repetir.',
        'O crescimento recente foi pontual. O mercado está meio saturado.');
    when 'risco' then
      return sharks.tier3(100 - (h->>'risk')::numeric,
        'O risco é baixo: operação simples, vários fornecedores, contratos longos.',
        'Nosso risco é: ' || lower(p->'risks'->>0) || '. Estamos trabalhando nisso.',
        'Se algo der errado com ' || lower(p->'risks'->>1) || ', a operação para.');
    when 'clientes' then
      return sharks.tier3(((h->>'mgmt')::numeric + (h->>'grow')::numeric) / 2,
        'Muito! Mais de 70% dos clientes compram de novo todo mês.',
        'Cerca de metade volta. Estamos criando um programa de fidelidade.',
        'A recompra ainda é baixa, a maioria compra uma vez só.');
    when 'valuation' then
      return case when (h->>'flex')::numeric < 0.8
        then 'Esse valor é uma referência. Estou aberto a negociar se o Shark certo aparecer.'
        else 'Fiz as contas com um consultor. Não vou entregar minha empresa barato.' end;
    when 'uso' then
      return sharks.tier3(((h->>'mgmt')::numeric + (h->>'grow')::numeric) / 2,
        'Tenho um plano detalhado: 40% em marketing, 30% em produção e 30% em equipe.',
        'Quero investir em marketing e ver o que funciona.',
        'Ainda estou pensando... primeiro preciso pagar umas contas atrasadas.');
    when 'patente' then
      return sharks.tier3(100 - (h->>'comp')::numeric,
        'Temos patente registrada e uma marca forte. Copiar não é fácil.',
        'Nosso segredo é o processo, mas não temos patente ainda.',
        'Não temos nada protegido. Qualquer um pode fazer igual.');
    when 'equipe' then
      return sharks.tier3((h->>'mgmt')::numeric,
        format('Somos %s pessoas, com baixa rotatividade e muito engajadas.', sharks.rint(18, 60)),
        format('Somos %s pessoas. Contratar gente boa está difícil.', sharks.rint(6, 20)),
        format('Somos %s pessoas, mas metade entrou este mês.', sharks.rint(2, 8)));
    when 'saida' then
      return case when (h->>'acq')::int >= 35
        then 'Sim, uma empresa grande do setor já sondou a gente. Recusamos... por enquanto.'
        else 'Ainda não. Nosso foco é crescer primeiro.' end;
    else return 'Boa pergunta, Shark!';
  end case;
end $$;

create or replace function sharks.open_question_turn(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms; pid uuid; keys text[] := array['margem','divida','concorrencia','gestao','crescimento','risco','clientes','valuation','uso','patente','equipe','saida'];
  used text[]; opts text[];
begin
  select * into r from sharks.rooms where id = p_room;
  -- pula jogadores que já saíram
  loop
    if r.question_turn >= coalesce(array_length(r.question_order, 1), 0) then
      perform sharks.open_auction(p_room);
      return;
    end if;
    pid := r.question_order[r.question_turn + 1];
    exit when exists (select 1 from sharks.players where id = pid and not kicked and not left_room);
    update sharks.rooms set question_turn = question_turn + 1 where id = p_room returning * into r;
  end loop;
  select coalesce(array_agg(chosen), '{}') into used from sharks.questions
    where room_id = p_room and company_idx = r.current_idx and chosen is not null;
  select array_agg(k) into opts from (select k from unnest(keys) k where k <> all(used) order by random() limit 3) s;
  insert into sharks.questions(room_id, company_idx, player_id, turn, options)
    values (p_room, r.current_idx, pid, r.question_turn, opts)
    on conflict (room_id, company_idx, player_id) do nothing;
  perform sharks.set_phase(p_room, 'questions', (r.settings->>'question_time')::numeric);
end $$;

-- ---------------------------------------------------------------------
-- Fases
-- ---------------------------------------------------------------------
create or replace function sharks.open_pitch(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms; c jsonb;
begin
  select * into r from sharks.rooms where id = p_room;
  update sharks.rooms set counter = null, verdict = null, question_turn = 0,
    question_order = (select coalesce(array_agg(id order by ((seat - r.current_idx) % 10 + 10) % 10), '{}')
                      from sharks.players where room_id = p_room and not kicked and not left_room)
    where id = p_room;
  select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  perform sharks.log(p_room, 'pitch', format('🎤 %s entra no tanque com a %s (%s).', c->>'founder', c->>'name', c->>'segment_label'));
  perform sharks.set_phase(p_room, 'pitch', (r.settings->>'pitch_time')::numeric);
end $$;

create or replace function sharks.open_auction(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room;
  perform sharks.log(p_room, 'auction', '💰 Leilão aberto! Façam suas ofertas.');
  perform sharks.set_phase(p_room, 'auction', (r.settings->>'auction_time')::numeric);
end $$;

-- Fecha um negócio. Revalida saldo no momento do fechamento.
create or replace function sharks.close_deal(p_room uuid, p_player uuid, p_amount bigint, p_percent numeric, p_note text)
returns boolean language plpgsql as $$
declare r sharks.rooms; pl sharks.players; c jsonb;
begin
  select * into r from sharks.rooms where id = p_room;
  select * into pl from sharks.players where id = p_player for update;
  select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  if pl.cash < p_amount or pl.kicked or pl.left_room then
    return false;
  end if;
  update sharks.players set cash = cash - p_amount where id = p_player;
  update sharks.companies set status = 'sold', winner_id = p_player, deal_amount = p_amount, deal_percent = p_percent
    where room_id = p_room and idx = r.current_idx;
  update sharks.rooms set verdict = jsonb_build_object('result', 'deal', 'player_id', p_player,
    'nickname', pl.nickname, 'amount', p_amount, 'percent', p_percent, 'note', p_note) where id = p_room;
  perform sharks.log(p_room, 'deal', format('🤝 NEGÓCIO FECHADO! %s investe %s por %s%% da %s.',
    pl.nickname, sharks.brl(p_amount), sharks.pct(p_percent), c->>'name'));
  return true;
end $$;

create or replace function sharks.no_deal(p_room uuid, p_note text) returns void
language plpgsql as $$
declare r sharks.rooms; c jsonb;
begin
  select * into r from sharks.rooms where id = p_room;
  select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  update sharks.companies set status = 'unsold' where room_id = p_room and idx = r.current_idx;
  update sharks.rooms set verdict = jsonb_build_object('result', 'none', 'note', p_note) where id = p_room;
  perform sharks.log(p_room, 'nodeal', format('🚪 %s sai do tanque sem acordo. %s', c->>'name', p_note));
end $$;

-- Empreendedor avalia as ofertas recebidas.
create or replace function sharks.resolve_auction(p_room uuid) returns void
language plpgsql as $$
declare
  r sharks.rooms; c sharks.companies; va numeric; ask bigint; flex numeric; o record; best record;
  n_offers int; c_amount bigint; c_pct numeric; target_v numeric; pl sharks.players;
begin
  select * into r from sharks.rooms where id = p_room;
  select * into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  va := (c.pub->>'valuation')::numeric; ask := (c.pub->>'ask_amount')::bigint; flex := (c.hidden->>'flex')::numeric;

  select count(*) into n_offers from sharks.offers where room_id = p_room and company_idx = r.current_idx and amount > 0;
  if n_offers = 0 then
    perform sharks.no_deal(p_room, 'Nenhum Shark fez oferta.');
    perform sharks.set_phase(p_room, 'verdict', 10);
    return;
  end if;

  -- melhor oferta: valuation efetivo (especialista do segmento vale +15%)
  select ofr.*, pl2.nickname, pl2.cash,
         (ofr.amount * 100.0 / ofr.percent) * case when pl2.specialty = c.pub->>'segment' then 1.15 else 1 end as eff
    into best
    from sharks.offers ofr join sharks.players pl2 on pl2.id = ofr.player_id
   where ofr.room_id = p_room and ofr.company_idx = r.current_idx and ofr.amount > 0
     and not pl2.kicked and not pl2.left_room and pl2.cash >= ofr.amount
   order by eff desc, ofr.amount desc, ofr.updated_at asc
   limit 1;

  if not found then
    perform sharks.no_deal(p_room, 'As ofertas não cabiam no saldo dos Sharks.');
    perform sharks.set_phase(p_room, 'verdict', 10);
    return;
  end if;

  if best.eff >= flex * va and best.amount >= ask * 0.5 then
    perform sharks.close_deal(p_room, best.player_id, best.amount, best.percent,
      format('%s aceitou a oferta de %s.', c.pub->>'founder', best.nickname));
    perform sharks.set_phase(p_room, 'verdict', 10);
    return;
  end if;

  if best.eff >= 0.55 * va then
    -- contraproposta: mais dinheiro (se o Shark tiver) e/ou menos participação
    c_amount := greatest(best.amount, (ceil(ask * 0.5 / 1000) * 1000)::bigint);
    if c_amount > best.cash then c_amount := best.amount; end if;
    target_v := va * (flex + 1) / 2;
    c_pct := round(sharks.clamp(c_amount * 100.0 / target_v, 1, best.percent), 1);
    update sharks.rooms set counter = jsonb_build_object('player_id', best.player_id, 'nickname', best.nickname,
      'offer_amount', best.amount, 'offer_percent', best.percent, 'amount', c_amount, 'percent', c_pct) where id = p_room;
    perform sharks.log(p_room, 'counter', format('🔁 %s faz uma contraproposta a %s: %s por %s%%.',
      c.pub->>'founder', best.nickname, sharks.brl(c_amount), sharks.pct(c_pct)));
    perform sharks.set_phase(p_room, 'counter', greatest(20, (r.settings->>'auction_time')::int / 2));
    return;
  end if;

  perform sharks.no_deal(p_room, format('%s achou as ofertas baixas demais.', c.pub->>'founder'));
  perform sharks.set_phase(p_room, 'verdict', 10);
end $$;

-- Simulação financeira de todas as empresas.
create or replace function sharks.run_simulation(p_room uuid) returns void
language plpgsql as $$
declare
  c sharks.companies; v numeric; v0 numeric; q numeric; base numeric; eff numeric; spec boolean;
  qt int; tl jsonb; ev text; evtxt text; roll numeric; stopped text; winner sharks.players; stake numeric;
begin
  for c in select * from sharks.companies where room_id = p_room order by idx loop
    q := (c.hidden->>'quality')::numeric;
    v0 := (c.pub->>'valuation')::numeric * (c.hidden->>'fair')::numeric;
    v := v0; tl := '[]'::jsonb; stopped := null; spec := false;
    if c.winner_id is not null then
      select * into winner from sharks.players where id = c.winner_id;
      spec := winner.specialty = c.pub->>'segment';
    end if;
    for qt in 1..4 loop
      base := (q - 50) / 450.0 + sharks.rnd(-0.06, 0.06) + case when spec then 0.04 else 0 end;
      ev := null; evtxt := null; eff := 0;
      roll := random();
      if roll < (c.hidden->>'acq')::numeric / 450.0 then
        ev := 'aquisicao'; eff := sharks.rnd(0.3, 1.0);
        evtxt := 'Proposta de aquisição aceita! Uma gigante comprou a empresa.';
      elsif random() < 0.42 then
        roll := random();
        if roll < 0.13 then ev := 'viral'; eff := sharks.rnd(0.25, 0.6); evtxt := 'A empresa viralizou nas redes!';
        elsif roll < 0.26 then ev := 'clientes'; eff := -sharks.rnd(0.10, 0.25); evtxt := 'Perda de clientes importantes.';
        elsif roll < 0.40 then ev := 'contrato'; eff := sharks.rnd(0.15, 0.35); evtxt := 'Fechou um grande contrato!';
        elsif roll < 0.40 + (100 - (c.hidden->>'fin')::numeric) / 600.0 then ev := 'crise'; eff := -sharks.rnd(0.20, 0.45); evtxt := 'Crise financeira no caixa.';
        elsif roll < 0.62 then ev := 'expansao'; eff := sharks.rnd(0.10, 0.30) * (c.hidden->>'grow')::numeric / 60.0; evtxt := 'Expansão para novas cidades.';
        elsif roll < 0.62 + (c.hidden->>'comp')::numeric / 400.0 then ev := 'concorrente'; eff := -sharks.rnd(0.10, 0.30); evtxt := 'Um concorrente forte entrou no mercado.';
        else ev := 'custos'; eff := -sharks.rnd(0.05, 0.15); evtxt := 'Aumento de custos dos insumos.';
        end if;
        if spec and eff < 0 then eff := eff * 0.6; evtxt := evtxt || ' (o Shark especialista segurou o impacto)'; end if;
        if spec and eff > 0 then eff := eff * 1.1; end if;
      end if;
      v := v * (1 + base + eff);
      if v < (c.pub->>'valuation')::numeric * 0.08 then
        v := 0; stopped := 'falencia';
        tl := tl || jsonb_build_object('q', qt, 'value', 0, 'event', 'falencia', 'text', 'A empresa quebrou e fechou as portas.', 'change', -1);
        exit;
      end if;
      tl := tl || jsonb_build_object('q', qt, 'value', round(v), 'event', ev, 'text', evtxt, 'change', round(base + eff, 3));
      if ev = 'aquisicao' then stopped := 'aquisicao'; exit; end if;
    end loop;
    stake := case when c.winner_id is not null then round(v * c.deal_percent / 100.0) else null end;
    update sharks.companies set sim = jsonb_build_object('start_value', round(v0), 'final_value', round(v),
      'timeline', tl, 'outcome', coalesce(stopped, 'normal'), 'specialist', spec,
      'stake_value', stake, 'profit', case when stake is null then null else stake - c.deal_amount end)
      where room_id = c.room_id and idx = c.idx;
  end loop;
end $$;

-- Avança a fase atual (chamado quando o prazo vence ou todos agiram).
create or replace function sharks.advance(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms; pl sharks.players; specs text[] := array['varejo','tecnologia','alimentacao','imobiliario','moda','financas']; n int;
begin
  select * into r from sharks.rooms where id = p_room;
  case r.status
    when 'specialty' then
      for pl in select * from sharks.players where room_id = p_room and not kicked and not left_room and specialty is null loop
        update sharks.players set specialty = (
          select s from unnest(specs) s where s not in (select coalesce(specialty, '') from sharks.players where room_id = p_room and not kicked and not left_room)
          order by random() limit 1) where id = pl.id;
      end loop;
      perform sharks.gen_companies(p_room);
      update sharks.rooms set current_idx = 0 where id = p_room;
      perform sharks.log(p_room, 'info', '🦈 Os Sharks estão prontos. Que comecem os pitches!');
      perform sharks.open_pitch(p_room);
    when 'pitch' then
      perform sharks.open_question_turn(p_room);
    when 'questions' then
      -- tempo esgotado: jogador perde a vez
      update sharks.questions set answer = null where room_id = p_room and company_idx = r.current_idx
        and player_id = r.question_order[r.question_turn + 1] and chosen is null;
      update sharks.rooms set question_turn = question_turn + 1 where id = p_room;
      perform sharks.open_question_turn(p_room);
    when 'auction' then
      perform sharks.resolve_auction(p_room);
    when 'counter' then
      perform sharks.log(p_room, 'nodeal', 'O tempo da contraproposta acabou.');
      perform sharks.no_deal(p_room, 'A contraproposta não foi respondida a tempo.');
      perform sharks.set_phase(p_room, 'verdict', 10);
    when 'verdict' then
      select count(*) into n from sharks.companies where room_id = p_room;
      if r.current_idx + 1 >= n then
        perform sharks.log(p_room, 'info', '📊 Fim dos pitches! Confiram as carteiras.');
        perform sharks.set_phase(p_room, 'portfolio', 45);
      else
        update sharks.rooms set current_idx = current_idx + 1 where id = p_room;
        perform sharks.open_pitch(p_room);
      end if;
    when 'portfolio' then
      perform sharks.run_simulation(p_room);
      perform sharks.log(p_room, 'info', '📈 O mercado está rodando... 4 trimestres de simulação.');
      perform sharks.set_phase(p_room, 'simulation', sharks.sim_seconds(r.settings));
    when 'simulation' then
      perform sharks.log(p_room, 'info', '🏆 Resultado final!');
      perform sharks.set_phase(p_room, 'results', null);
    else
      null;
  end case;
end $$;

create or replace function sharks.all_done(p_room uuid) returns boolean
language plpgsql as $$
declare r sharks.rooms; pending int;
begin
  select * into r from sharks.rooms where id = p_room;
  if r.status = 'specialty' then
    select count(*) into pending from sharks.players where room_id = p_room and not kicked and not left_room and specialty is null;
    return pending = 0;
  elsif r.status in ('pitch', 'verdict', 'portfolio') then
    select count(*) into pending from sharks.players p where room_id = p_room and not kicked and not left_room
      and sharks.is_online(p) and ack_seq < r.phase_seq;
    return pending = 0;
  elsif r.status = 'auction' then
    select count(*) into pending from sharks.players p where room_id = p_room and not kicked and not left_room
      and sharks.is_online(p)
      and not exists (select 1 from sharks.offers o where o.room_id = p_room and o.company_idx = r.current_idx and o.player_id = p.id);
    return pending = 0;
  end if;
  return false;
end $$;

-- Avança enquanto houver fase vencida. Precisa ser chamado com a sala travada.
create or replace function sharks.maybe_advance(p_room uuid) returns boolean
language plpgsql as $$
declare r sharks.rooms; i int := 0; moved boolean := false;
begin
  loop
    select * into r from sharks.rooms where id = p_room;
    exit when r.status in ('lobby', 'results', 'closed') or i >= 12;
    exit when not ((r.phase_deadline is not null and now() >= r.phase_deadline) or sharks.all_done(p_room));
    perform sharks.advance(p_room);
    moved := true; i := i + 1;
  end loop;
  return moved;
end $$;

-- Transfere liderança se o líder saiu ou sumiu.
create or replace function sharks.fix_leader(p_room uuid) returns void
language plpgsql as $$
declare r sharks.rooms; ld sharks.players; nxt sharks.players;
begin
  select * into r from sharks.rooms where id = p_room;
  select * into ld from sharks.players where id = r.leader_id;
  if ld.id is null or ld.kicked or ld.left_room or ld.last_seen < now() - interval '45 seconds' then
    select * into nxt from sharks.players p where room_id = p_room and not kicked and not left_room
      and sharks.is_online(p) and p.id is distinct from r.leader_id order by seat limit 1;
    if nxt.id is not null then
      update sharks.rooms set leader_id = nxt.id where id = p_room;
      perform sharks.log(p_room, 'info', format('👑 %s agora é o líder da sala.', nxt.nickname));
    end if;
  end if;
end $$;

create or replace function sharks.new_code() returns text
language plpgsql as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from sharks.rooms where code = c);
  end loop;
  return c;
end $$;

create or replace function sharks.clean_nick(p text) returns text
language plpgsql immutable as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if length(n) < 2 then raise exception 'O apelido precisa ter pelo menos 2 letras.'; end if;
  return left(n, 16);
end $$;

-- ---------------------------------------------------------------------
-- Estado visível para um jogador
-- ---------------------------------------------------------------------
create or replace function sharks.state_json(p_room uuid, p_me uuid) returns jsonb
language plpgsql as $$
declare r sharks.rooms; secret boolean; show_offers boolean; v_out jsonb;
begin
  select * into r from sharks.rooms where id = p_room;
  secret := coalesce((r.settings->>'secret_bids')::boolean, true);
  show_offers := not (secret and r.status = 'auction');

  v_out := jsonb_build_object(
    'server_now', now(),
    'room', jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'is_public', r.is_public,
      'max_players', r.max_players, 'settings', r.settings, 'status', r.status, 'leader_id', r.leader_id,
      'current_idx', r.current_idx, 'question_turn', r.question_turn, 'question_order', to_jsonb(r.question_order),
      'counter', r.counter, 'verdict', r.verdict, 'phase_seq', r.phase_seq,
      'phase_started_at', r.phase_started_at, 'phase_deadline', r.phase_deadline,
      'total_companies', (select count(*) from sharks.companies where room_id = p_room)),
    'me', p_me,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'avatar', p.avatar,
        'seat', p.seat, 'is_ready', p.is_ready, 'specialty', p.specialty, 'cash', p.cash,
        'online', sharks.is_online(p), 'acked', p.ack_seq >= r.phase_seq, 'left', p.left_room) order by p.seat), '[]')
      from sharks.players p where p.room_id = p_room and not p.kicked and (not p.left_room or r.status <> 'lobby')),
    'companies', (select coalesce(jsonb_agg(c.pub || jsonb_build_object('idx', c.idx, 'status', c.status,
        'winner_id', c.winner_id, 'deal_amount', c.deal_amount, 'deal_percent', c.deal_percent,
        'sim', case when r.status in ('simulation', 'results') then c.sim end) order by c.idx), '[]')
      from sharks.companies c where c.room_id = p_room
        and (c.idx <= r.current_idx or r.status in ('portfolio', 'simulation', 'results'))),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('company_idx', q.company_idx, 'player_id', q.player_id,
        'turn', q.turn, 'question', case when q.chosen is not null then sharks.question_text(q.chosen) end,
        'answer', q.answer,
        'options', case when q.player_id = p_me and q.chosen is null and r.status = 'questions'
                        then (select jsonb_agg(jsonb_build_object('key', k, 'text', sharks.question_text(k))) from unnest(q.options) k) end)
        order by q.company_idx, q.turn), '[]')
      from sharks.questions q where q.room_id = p_room),
    'offers', (select coalesce(jsonb_agg(jsonb_build_object('player_id', o.player_id, 'company_idx', o.company_idx,
        'submitted', true,
        'amount', case when show_offers or o.player_id = p_me then o.amount end,
        'percent', case when show_offers or o.player_id = p_me then o.percent end)), '[]')
      from sharks.offers o where o.room_id = p_room and o.company_idx = r.current_idx),
    'feed', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'text', f.text, 'at', f.created_at) order by f.id), '[]')
      from (select * from sharks.feed where room_id = p_room order by id desc limit 40) f)
  );
  return v_out;
end $$;

-- =====================================================================
-- API pública (RPC)
-- =====================================================================

create or replace function public.list_public_rooms() returns jsonb
language sql security definer set search_path = sharks, public as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('code', r.code, 'name', r.name, 'max_players', r.max_players,
      'players', (select count(*) from sharks.players p where p.room_id = r.id and not p.kicked and not p.left_room),
      'leader', (select nickname from sharks.players where id = r.leader_id),
      'capital', r.settings->'capital', 'created_at', r.created_at) as x
    from sharks.rooms r
    where r.is_public and r.status = 'lobby' and r.updated_at > now() - interval '2 hours'
      and exists (select 1 from sharks.players p where p.room_id = r.id and not p.kicked and not p.left_room
                  and p.last_seen > now() - interval '60 seconds')
      and (select count(*) from sharks.players p where p.room_id = r.id and not p.kicked and not p.left_room) < r.max_players
    limit 50) s
$$;

create or replace function public.create_room(p_nickname text, p_avatar int, p_name text, p_is_public boolean,
  p_max_players int, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare rid uuid; pl sharks.players; v_code text; v_name text;
begin
  v_name := left(btrim(coalesce(p_name, '')), 32);
  if length(v_name) < 3 then raise exception 'O nome da sala precisa ter pelo menos 3 letras.'; end if;
  if p_max_players not in (4, 5) then raise exception 'A sala deve ter 4 ou 5 jogadores.'; end if;
  v_code := sharks.new_code();
  insert into sharks.rooms(code, name, is_public, max_players, settings)
    values (v_code, v_name, coalesce(p_is_public, true), p_max_players, sharks.clean_settings(p_settings))
    returning id into rid;
  insert into sharks.players(room_id, nickname, avatar, seat, is_ready)
    values (rid, sharks.clean_nick(p_nickname), coalesce(p_avatar, 0) % 8, 0, true) returning * into pl;
  update sharks.rooms set leader_id = pl.id where id = rid;
  perform sharks.log(rid, 'info', format('🏢 Sala criada por %s.', pl.nickname));
  perform sharks.touch(rid);
  return jsonb_build_object('room_id', rid, 'code', v_code, 'token', pl.token, 'player_id', pl.id);
end $$;

create or replace function public.join_room(p_code text, p_nickname text, p_avatar int, p_token uuid default null)
returns jsonb language plpgsql security definer set search_path = sharks, public as $$
declare r sharks.rooms; pl sharks.players; n int; v_nick text; v_seat int;
begin
  select * into r from sharks.rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Sala não encontrada. Confira o código.'; end if;
  if r.status = 'closed' then raise exception 'Esta sala foi encerrada.'; end if;

  -- reconexão
  if p_token is not null then
    select * into pl from sharks.players where room_id = r.id and token = p_token;
    if found then
      if pl.kicked then raise exception 'Você foi removido desta sala pelo líder.'; end if;
      update sharks.players set left_room = false, last_seen = now() where id = pl.id and (not left_room or r.status <> 'lobby');
      if pl.left_room and r.status = 'lobby' then
        -- saiu do lobby: entra de novo como novo jogador abaixo
        null;
      else
        perform sharks.touch(r.id);
        return jsonb_build_object('room_id', r.id, 'code', r.code, 'token', pl.token, 'player_id', pl.id, 'reconnected', true);
      end if;
    end if;
  end if;

  if r.status <> 'lobby' then raise exception 'A partida já começou. Só quem já estava na sala pode reconectar.'; end if;
  n := sharks.active_count(r.id);
  if n >= r.max_players then raise exception 'A sala está cheia.'; end if;
  v_nick := sharks.clean_nick(p_nickname);
  if exists (select 1 from sharks.players where room_id = r.id and not kicked and not left_room and lower(nickname) = lower(v_nick)) then
    raise exception 'Já existe um Shark com esse apelido na sala.';
  end if;
  select coalesce(min(s), 0) into v_seat from generate_series(0, 4) s
    where s not in (select seat from sharks.players where room_id = r.id and not kicked and not left_room);
  insert into sharks.players(room_id, nickname, avatar, seat) values (r.id, v_nick, coalesce(p_avatar, 0) % 8, v_seat) returning * into pl;
  perform sharks.log(r.id, 'join', format('🦈 %s entrou na sala.', pl.nickname));
  perform sharks.touch(r.id);
  return jsonb_build_object('room_id', r.id, 'code', r.code, 'token', pl.token, 'player_id', pl.id, 'reconnected', false);
end $$;

-- Sincroniza: marca presença, avança fases vencidas e devolve o estado.
create or replace function public.get_state(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; moved boolean;
begin
  select * into r from sharks.rooms where id = p_room for update;
  if not found then raise exception 'Sala não encontrada.'; end if;
  select * into pl from sharks.players where room_id = p_room and token = p_token;
  if not found then raise exception 'Sessão inválida para esta sala.'; end if;
  if pl.kicked then return jsonb_build_object('kicked', true, 'room', jsonb_build_object('name', r.name, 'status', r.status)); end if;
  update sharks.players set last_seen = now() where id = pl.id;
  if r.status = 'closed' then return sharks.state_json(p_room, pl.id); end if;
  perform sharks.fix_leader(p_room);
  moved := sharks.maybe_advance(p_room);
  if moved then perform sharks.touch(p_room); end if;
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.set_ready(p_room uuid, p_token uuid, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.status <> 'lobby' then raise exception 'A partida já começou.'; end if;
  update sharks.players set is_ready = coalesce(p_ready, false) where id = pl.id;
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.update_room(p_room uuid, p_token uuid, p_name text, p_is_public boolean,
  p_max_players int, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; v_name text;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode alterar as configurações.'; end if;
  if r.status <> 'lobby' then raise exception 'Não dá para mudar as regras depois do início.'; end if;
  v_name := left(btrim(coalesce(p_name, r.name)), 32);
  if length(v_name) < 3 then raise exception 'O nome da sala precisa ter pelo menos 3 letras.'; end if;
  if p_max_players not in (4, 5) then raise exception 'A sala deve ter 4 ou 5 jogadores.'; end if;
  if p_max_players < sharks.active_count(p_room) then raise exception 'Já há mais jogadores do que esse limite.'; end if;
  update sharks.rooms set name = v_name, is_public = coalesce(p_is_public, is_public), max_players = p_max_players,
    settings = sharks.clean_settings(p_settings) where id = p_room;
  -- mudou a regra: todos precisam confirmar de novo
  update sharks.players set is_ready = (id = pl.id) where room_id = p_room;
  perform sharks.log(p_room, 'info', '⚙️ O líder alterou as configurações da sala.');
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.kick_player(p_room uuid, p_token uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; t sharks.players;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode expulsar jogadores.'; end if;
  if r.status <> 'lobby' then raise exception 'Só é possível expulsar antes do início.'; end if;
  if p_target = pl.id then raise exception 'Você não pode expulsar a si mesmo.'; end if;
  update sharks.players set kicked = true where id = p_target and room_id = p_room returning * into t;
  if t.id is null then raise exception 'Jogador não encontrado.'; end if;
  perform sharks.log(p_room, 'kick', format('🚫 %s foi removido pelo líder.', t.nickname));
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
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
    select id into nxt from sharks.players p where room_id = p_room and not kicked and not left_room
      order by sharks.is_online(p) desc, seat limit 1;
    if nxt is null then
      update sharks.rooms set status = 'closed', phase_deadline = null where id = p_room;
    else
      update sharks.rooms set leader_id = nxt where id = p_room;
      perform sharks.log(p_room, 'info', format('👑 %s agora é o líder da sala.', (select nickname from sharks.players where id = nxt)));
    end if;
  end if;
  if sharks.active_count(p_room) = 0 then
    update sharks.rooms set status = 'closed', phase_deadline = null where id = p_room;
  end if;
  perform sharks.touch(p_room);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.close_room(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode encerrar a sala.'; end if;
  update sharks.rooms set status = 'closed', phase_deadline = null where id = p_room;
  perform sharks.log(p_room, 'info', '🔒 O líder encerrou a sala.');
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.start_game(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; n int;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode iniciar a partida.'; end if;
  if r.status <> 'lobby' then raise exception 'A partida já começou.'; end if;
  n := sharks.active_count(p_room);
  if n < 4 then raise exception 'São necessários pelo menos 4 jogadores (agora: %).', n; end if;
  delete from sharks.players where room_id = p_room and (kicked or left_room);
  update sharks.players set cash = (r.settings->>'capital')::bigint, specialty = null, ack_seq = -1 where room_id = p_room;
  delete from sharks.questions where room_id = p_room;
  delete from sharks.offers where room_id = p_room;
  delete from sharks.companies where room_id = p_room;
  update sharks.rooms set current_idx = 0, counter = null, verdict = null, game_no = game_no + 1 where id = p_room;
  perform sharks.log(p_room, 'info', '🚀 A partida começou! Escolham suas especialidades.');
  perform sharks.set_phase(p_room, 'specialty', 45);
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.choose_specialty(p_room uuid, p_token uuid, p_specialty text) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.status <> 'specialty' then raise exception 'Não é hora de escolher especialidade.'; end if;
  if p_specialty not in ('varejo','tecnologia','alimentacao','imobiliario','moda','financas') then
    raise exception 'Especialidade inválida.'; end if;
  if pl.specialty is not null then raise exception 'Você já escolheu sua especialidade.'; end if;
  if exists (select 1 from sharks.players where room_id = p_room and specialty = p_specialty and id <> pl.id) then
    raise exception 'Outro Shark já escolheu essa especialidade.'; end if;
  update sharks.players set specialty = p_specialty where id = pl.id;
  perform sharks.log(p_room, 'info', format('🎯 %s é especialista em %s.', pl.nickname, sharks.seg_label(p_specialty)));
  perform sharks.maybe_advance(p_room);
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.ack_phase(p_room uuid, p_token uuid, p_seq int) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if p_seq = r.phase_seq and r.status in ('pitch', 'verdict', 'portfolio') then
    update sharks.players set ack_seq = r.phase_seq where id = pl.id;
    perform sharks.maybe_advance(p_room);
    perform sharks.touch(p_room);
  end if;
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.ask_question(p_room uuid, p_token uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; q sharks.questions; ans text; c jsonb;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.status <> 'questions' then raise exception 'Não é hora de perguntas.'; end if;
  if r.question_order[r.question_turn + 1] is distinct from pl.id then raise exception 'Não é a sua vez de perguntar.'; end if;
  select * into q from sharks.questions where room_id = p_room and company_idx = r.current_idx and player_id = pl.id for update;
  if q.chosen is not null then raise exception 'Você já fez sua pergunta para esta empresa.'; end if;
  if not (p_key = any(q.options)) then raise exception 'Pergunta inválida.'; end if;
  ans := sharks.question_answer(p_room, r.current_idx, p_key);
  update sharks.questions set chosen = p_key, answer = ans, asked_at = now()
    where room_id = p_room and company_idx = r.current_idx and player_id = pl.id;
  select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  perform sharks.log(p_room, 'question', format('❓ %s: "%s"', pl.nickname, sharks.question_text(p_key)));
  perform sharks.log(p_room, 'answer', format('💬 %s: "%s"', c->>'founder', ans));
  update sharks.rooms set question_turn = question_turn + 1 where id = p_room;
  perform sharks.open_question_turn(p_room);
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

-- p_amount = 0 significa "estou fora".
create or replace function public.place_offer(p_room uuid, p_token uuid, p_amount bigint, p_percent numeric) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; c jsonb; secret boolean; prev sharks.offers;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.status <> 'auction' then raise exception 'O leilão não está aberto.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Valor inválido.'; end if;
  select pub into c from sharks.companies where room_id = p_room and idx = r.current_idx;
  secret := coalesce((r.settings->>'secret_bids')::boolean, true);
  select * into prev from sharks.offers where room_id = p_room and company_idx = r.current_idx and player_id = pl.id;
  if p_amount > 0 then
    if p_amount > pl.cash then raise exception 'Saldo insuficiente: você tem %.', sharks.brl(pl.cash); end if;
    if p_amount < 1000 then raise exception 'A oferta mínima é R$ 1.000.'; end if;
    if p_percent is null or p_percent < 1 or p_percent > 80 then raise exception 'A participação deve ficar entre 1%% e 80%%.'; end if;
  end if;
  insert into sharks.offers(room_id, company_idx, player_id, amount, percent)
    values (p_room, r.current_idx, pl.id, p_amount, case when p_amount > 0 then round(p_percent, 1) else 0 end)
    on conflict (room_id, company_idx, player_id) do update set amount = excluded.amount, percent = excluded.percent, updated_at = now();
  if p_amount = 0 then
    perform sharks.log(p_room, 'pass', format('🙅 %s está fora.', pl.nickname));
  elsif secret then
    perform sharks.log(p_room, 'offer', format('✉️ %s enviou uma proposta secreta.', pl.nickname));
  else
    perform sharks.log(p_room, 'offer', format('💵 %s oferece %s por %s%%.', pl.nickname, sharks.brl(p_amount), sharks.pct(p_percent)));
  end if;
  perform sharks.maybe_advance(p_room);
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.respond_counter(p_room uuid, p_token uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms; ok boolean;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.status <> 'counter' then raise exception 'Não há contraproposta aberta.'; end if;
  if (r.counter->>'player_id')::uuid <> pl.id then raise exception 'A contraproposta não é para você.'; end if;
  if p_accept then
    ok := sharks.close_deal(p_room, pl.id, (r.counter->>'amount')::bigint, (r.counter->>'percent')::numeric,
      format('%s aceitou a contraproposta.', pl.nickname));
    if not ok then raise exception 'Saldo insuficiente para aceitar.'; end if;
  else
    perform sharks.log(p_room, 'nodeal', format('❌ %s recusou a contraproposta.', pl.nickname));
    perform sharks.no_deal(p_room, format('%s recusou a contraproposta.', pl.nickname));
  end if;
  perform sharks.set_phase(p_room, 'verdict', 10);
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

create or replace function public.play_again(p_room uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = sharks, public as $$
declare pl sharks.players; r sharks.rooms;
begin
  select * into r from sharks.rooms where id = p_room for update;
  pl := sharks.auth(p_room, p_token);
  if r.leader_id <> pl.id then raise exception 'Só o líder pode reiniciar.'; end if;
  if r.status <> 'results' then raise exception 'A partida ainda não terminou.'; end if;
  delete from sharks.players where room_id = p_room and (kicked or left_room);
  update sharks.players set is_ready = (id = pl.id), specialty = null, cash = 0, ack_seq = -1 where room_id = p_room;
  delete from sharks.questions where room_id = p_room;
  delete from sharks.offers where room_id = p_room;
  delete from sharks.companies where room_id = p_room;
  update sharks.rooms set status = 'lobby', current_idx = 0, counter = null, verdict = null,
    phase_deadline = null, phase_seq = phase_seq + 1 where id = p_room;
  perform sharks.log(p_room, 'info', '🔄 Nova partida! Voltando ao lobby.');
  perform sharks.touch(p_room);
  return sharks.state_json(p_room, pl.id);
end $$;

-- ---------------------------------------------------------------------
-- Permissões: só as RPCs públicas ficam acessíveis.
-- ---------------------------------------------------------------------
revoke all on all tables in schema sharks from public;
revoke all on all functions in schema sharks from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema sharks from anon, authenticated';
    execute 'revoke all on all functions in schema sharks from anon, authenticated';
    execute 'grant select on public.room_signals to anon, authenticated';
    execute 'revoke insert, update, delete on public.room_signals from anon, authenticated';
    execute 'grant execute on function public.list_public_rooms(), public.create_room(text,int,text,boolean,int,jsonb),
      public.join_room(text,text,int,uuid), public.get_state(uuid,uuid), public.set_ready(uuid,uuid,boolean),
      public.update_room(uuid,uuid,text,boolean,int,jsonb), public.kick_player(uuid,uuid,uuid),
      public.leave_room(uuid,uuid), public.close_room(uuid,uuid), public.start_game(uuid,uuid),
      public.choose_specialty(uuid,uuid,text), public.ack_phase(uuid,uuid,int), public.ask_question(uuid,uuid,text),
      public.place_offer(uuid,uuid,bigint,numeric), public.respond_counter(uuid,uuid,boolean), public.play_again(uuid,uuid)
      to anon, authenticated';
  end if;
end $$;
