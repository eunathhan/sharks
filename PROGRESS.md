# Progresso — SHARKS

## 2026-11-30 — v0.1

**Feito e verificado**
- Regras completas do servidor em SQL (`supabase/migrations/0001_sharks.sql`): salas, lobby, líder, especialidades, empresas aleatórias, perguntas, leilão secreto/aberto, contraproposta, simulação, ranking, jogar de novo.
- `npm run test:rpc`: 9 testes passando, repetidos 8x, com caminhos aleatórios.
- `npm run build`: sem erros de tipo.
- Partida ponta a ponta com 4 abas no servidor local (PGlite): criar sala, entrar pelo link, configurar, pronto, iniciar, especialidades, pitch, perguntas (com perda de vez), leilão secreto, negócio fechado, carteiras, simulação e ranking.

## 2026-11-30 — v0.2: modo P2P

- Sem Supabase o jogo roda em P2P: o criador hospeda o mesmo SQL no PGlite (IndexedDB) e os convidados falam com ele via WebRTC (Trystero/Nostr).
- Verificado no build de produção local com 4 abas e relays públicos reais: criar sala, entrar pelo link, entrar pela lista pública, criador recarregando no lobby (a sala volta), partida completa até o ranking.
- Limitação: se o criador fechar a página de vez, a sala para até ele voltar (Reconectar).

## 2026-11-30 — v0.3: bots

- Líder adiciona/remove 🤖 bots no lobby (`0002_bots.sql`, idempotente; o host P2P aplica sozinho).
- Bots no servidor: especialidade, perguntas, ofertas (por personalidade) e contrapropostas, sem ler dados escondidos.
- Verificado: 13 testes (5x), 6 partidas simuladas (bots compraram 32 de 48 empresas), e 1 aba contra 3 bots até o ranking no build de produção P2P.

**Pendente**
- Testado no link publicado (eunathhan.github.io/sharks) com 2 abas na mesma máquina: criar sala privada e entrar pelo convite. Falta um teste entre máquinas/redes diferentes (ex.: celular no 4G).
- Supabase continua opcional; não foi testado num projeto real.

**Ideias para próximas versões**
- Ofertas conjuntas de 2 Sharks na mesma empresa.
- Chat/emotes na mesa.
- Limpeza automática de salas antigas (pg_cron).
- Mais variedade de perguntas e eventos.
