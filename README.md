# 🦈 SHARKS

Webgame multiplayer online (4 a 5 jogadores) inspirado na dinâmica de investimentos do Shark Tank.
Pixel art 16-bit, em português, jogável direto no navegador, sem cadastro.

**Jogar:** https://eunathhan.github.io/sharks/

## Dois modos de servidor

| Modo | Quando | Como funciona |
|---|---|---|
| **P2P** (padrão) | Sem variáveis do Supabase | Quem cria a sala hospeda o jogo no próprio navegador: o mesmo SQL das regras roda num Postgres em WASM (PGlite, salvo no IndexedDB). Os convidados conversam com ele via WebRTC (Trystero). A descoberta acontece por relays públicos Nostr. Não precisa de conta nem de servidor. O criador deve manter a página aberta; se recarregar, a sala volta. |
| **Supabase** | `VITE_SUPABASE_URL` definida | O servidor é o Supabase (Postgres + Realtime). A sala sobrevive mesmo se o criador fechar a página. |

No modo P2P a lista de salas públicas é feita por anúncios num canal P2P público (`lobby-v1`).

## Como funciona

1. **Tela inicial:** apelido, avatar, criar sala, entrar por código e lista de salas públicas.
2. **Sala:** pública ou privada, de 4 ou 5 jogadores, com capital, nº de empresas, tempos e velocidade da simulação configuráveis. Gera código e link de convite.
3. **Lobby:** lista ao vivo dos jogadores, status PRONTO e líder com 👑. O líder inicia (mínimo 4), expulsa, encerra e altera as regras. Se o líder sai, outro assume.
4. **Especialidades:** Varejo, Tecnologia, Alimentação, Imobiliário, Moda e Finanças. Nas empresas do seu segmento, sua oferta vale +15% para o empreendedor, a empresa cresce +4% por trimestre e as crises pesam 40% menos.
5. **Pitches:** 8 empresas (padrão), geradas aleatoriamente a cada partida. Cada uma tem nome, logo, segmento, história, números, riscos e pedido.
6. **Perguntas:** cada Shark faz 1 pergunta por empresa, na sua vez, escolhendo entre 3 opções. As respostas revelam dados escondidos (gestão, dívida, concorrência...).
7. **Leilão:** propostas de valor e participação, secretas ou abertas. O empreendedor aceita, recusa ou faz uma contraproposta. O saldo é validado no servidor.
8. **Carteiras**, depois uma **simulação** de 4 trimestres com eventos aleatórios (viralizou, crise, grande contrato, concorrente, aquisição...), e por fim o **ranking final**.

**Bots:** no lobby o líder pode completar as vagas com 🤖 bots (Cauteloso, Equilibrado ou Agressivo). Eles rodam no servidor, decidem só com dados públicos e as respostas das perguntas, e jogam a partida inteira. Dá para jogar sozinho contra 3 bots.

## Arquitetura

- **Frontend:** React + TypeScript + Vite + Tailwind CSS 4 (`src/`). Publicado no GitHub Pages.
- **Servidor:** Supabase (Postgres + Realtime). **Todas** as regras ficam em `supabase/migrations/0001_sharks.sql`, como funções RPC `SECURITY DEFINER`:
  - As tabelas do jogo ficam no schema `sharks`, que não é exposto pela API. O navegador não lê nem grava tabelas diretamente.
  - Cada jogador tem um `token` secreto, usado para sessão e reconexão. Toda ação é validada pelo token (líder, vez, saldo, fase).
  - As ações travam a sala (`FOR UPDATE`), o que serializa tudo e impede ações duplicadas.
  - Os prazos das fases são guardados no servidor. Quando o prazo vence, qualquer cliente pede `get_state` e o servidor avança a fase.
  - As propostas secretas só são enviadas ao cliente depois que o leilão fecha.
  - `public.room_signals` é o único dado lido via Realtime: só o id da sala e um contador. Ao receber o sinal, o cliente recarrega o estado.

## Configurar o Supabase (opcional — sem ele o jogo usa P2P)

1. Crie uma conta e um projeto grátis em https://supabase.com (**New project**).
2. No projeto, abra **SQL Editor → New query**, cole o conteúdo de `supabase/migrations/0001_sharks.sql` e clique em **Run**. Depois faça o mesmo com `0002_bots.sql`.
3. Confira em **Database → Publications → supabase_realtime** se a tabela `room_signals` está marcada. O script já tenta marcar; se não estiver, marque manualmente.
4. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public** (ou *publishable*). Essa chave é pública por natureza, porque as regras de segurança estão no banco.
5. No GitHub: **Settings → Secrets and variables → Actions → aba Variables → New repository variable**:
   - `VITE_SUPABASE_URL` = a Project URL
   - `VITE_SUPABASE_ANON_KEY` = a chave anon
6. Em **Actions → "Testar e publicar no GitHub Pages" → Run workflow**. Em ~1 minuto o link acima funciona.

Pelo terminal (com o `gh` instalado):

```powershell
gh variable set VITE_SUPABASE_URL --body "https://SEU-PROJETO.supabase.co" --repo eunathhan/sharks
```

```powershell
gh variable set VITE_SUPABASE_ANON_KEY --body "SUA-CHAVE-ANON" --repo eunathhan/sharks
```

```powershell
gh workflow run deploy.yml --repo eunathhan/sharks
```

## Rodar localmente

**Modo P2P** (igual ao site publicado):

```powershell
npm run dev
```

Abra http://localhost:5173 em várias abas. Cada aba é um jogador.

**Modo servidor local** (simula o Supabase com o mesmo SQL no PGlite, sincronizando por polling):

```powershell
npm install
```

```powershell
npm run dev:api
```

Em outro terminal:

```powershell
npm run dev:local
```

Abra http://localhost:5173 em 4 abas. Cada aba é um jogador.

## Testes

```powershell
npm run test:rpc
```

Os testes rodam as regras reais do servidor e cobrem: sala privada fora da lista, entrada por código, apelido repetido, sala cheia, mínimo de 4, só o líder inicia, expulsa e configura, reconexão, especialidade única, ordem das perguntas e 1 pergunta por Shark, perda de vez por tempo, oferta acima do saldo, propostas secretas, contraproposta, simulação, saldo nunca negativo, transferência de liderança e funções internas não expostas.
