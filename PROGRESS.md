# Progresso — SHARKS

## 2026-11-30 — v0.1

**Feito e verificado**
- Regras completas do servidor em SQL (`supabase/migrations/0001_sharks.sql`): salas, lobby, líder, especialidades, empresas aleatórias, perguntas, leilão secreto/aberto, contraproposta, simulação, ranking, jogar de novo.
- `npm run test:rpc`: 9 testes passando, repetidos 8x, com caminhos aleatórios.
- `npm run build`: sem erros de tipo.
- Partida ponta a ponta com 4 abas no servidor local (PGlite): criar sala, entrar pelo link, configurar, pronto, iniciar, especialidades, pitch, perguntas (com perda de vez), leilão secreto, negócio fechado, carteiras, simulação e ranking.

**Pendente**
- Criar o projeto Supabase e definir as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no GitHub (ver README). Sem isso, o link publicado mostra o aviso "servidor não conectado".
- Testar no Supabase real (Realtime + RLS) depois da configuração.

**Ideias para próximas versões**
- Ofertas conjuntas de 2 Sharks na mesma empresa.
- Chat/emotes na mesa.
- Limpeza automática de salas antigas (pg_cron).
- Mais variedade de perguntas e eventos.
