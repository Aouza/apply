# Painel de Vagas

PWA privada (Next.js + React + TypeScript) para acompanhar vagas e candidaturas usando o **Notion como fonte da verdade**. Lê **uma única fonte** — a base central "Vagas — base central" —, não replica dados em banco próprio e nunca envia candidaturas ou mensagens.

## Executar

```bash
pnpm install
cp .env.example .env.local
# Demonstração (dados fictícios, sem login, somente em desenvolvimento):
DEMO_MODE=true pnpm dev          # http://localhost:3000
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Jornada E2E (Playwright, contra o dev server em modo demo):
`BASE_URL=http://localhost:3000 NODE_PATH=$(npm root -g) node e2e/journey.mjs`

## Conectar o Notion (modo real)

1. Crie uma integração interna em notion.so/profile/integrations; copie o token para `NOTION_TOKEN` (somente servidor).
2. Na base central: `…` → Conexões → adicione a integração (leitura e atualização).
3. Use apenas `NOTION_DATA_SOURCE_ID` (data source ID da base central; a variável antiga `NOTION_FRONTEND_DATA_SOURCE_ID` tem o mesmo valor e segue aceita). As fontes Full Stack, Futuras, Mobile e Sênior estão vazias/aposentadas: **remova** as variáveis delas do `.env.local`; se um ID aposentado for configurado como fonte, o app recusa e avisa.
4. `pnpm schema:check` lista campos encontrados/ausentes e o plano aditivo (somente leitura).

O esquema da base central foi conferido em 18/12/2026 via Notion e coincide com o mapeamento do código (`src/lib/notion/fields.ts`), incluindo os sete campos novos (Motivos de pendência, Depende de, Detalhe da pendência, Link da pendência, Atuação web, Atuação mobile, React web na vaga). **A integração real com a API do Notion não foi exercitada ponta a ponta pelo agente** (sem token na sessão); paginação/erros são cobertos por testes com `fetch` simulado.

## Modelo de dados e regras (resumo)

- **Fonte da verdade da classificação**: `Área` (multi-seleção), `Senioridade`, `Disponibilidade da vaga`, `Etapa da candidatura`, `Fila de trabalho` e os sete campos novos. Os campos antigos (`Status`, `Nível`, `Perfil`, `Disponibilidade`, `Situação da pesquisa`, `Motivo para acompanhar`) aparecem só como histórico no detalhe e **nunca** prevalecem nem geram "dados divergentes".
- **"A confirmar" é preservado**: nunca vira ausência nem zero. Vazio e "A confirmar" são tratados como desconhecidos; para cada recorte o app calcula "N confirmadas · M para classificar" usando só os campos do predicado daquele recorte.
- **Seletores únicos** (`src/lib/domain/selectors.ts`): `canBePending`, `notSentUnblocked`, `blockedNotSent`, `sendToVerify`, `historyToReview`, `isSent`, `isClosed`. Pendentes = não enviadas + bloqueadas + envio a conferir + histórico a revisar (partição disjunta). Home, listas, filtros e testes usam o mesmo `selectJobs`; totais são calculados antes da paginação.
- **Enviadas** = somente etapa `Enviada`. `Contato recebido`, `Entrevista` e `Não avançou` não comprovam envio retroativamente. `Não reenviar` não é prova de envio. Uma vaga enviada e depois encerrada aparece em Enviadas e Encerradas, nunca em Pendências.
- **Cinco perfis** (sobrepostos; não some): Front-end web·React·Pleno; Full Stack·React·Pleno; Somente Mobile; Web e Mobile; Front-end/Mobile·Sênior. Pleno é exato; `Pleno/Sênior`, `Júnior/Pleno` e nível desconhecido ficam acessíveis pelos chips "Incluir Pleno/Sênior" e "Nível a confirmar". Recorte Sênior = Front-end ou Mobile, **sem** Full Stack, nível Sênior/Especialista/Liderança **e** (web `Exigida` com React web `Exigido`/`Alternativa aceita` **ou** mobile `Exigida` com React Native na Stack). Stack vazia conta como "a confirmar" (vai para Classificação a completar), nunca como comprovada. Título nunca classifica: só os campos.
- **Pendências**: um grupo principal por registro, com precedência Revisar histórico → Conferir envio → CAPTCHA/acesso → Confirmar e-mail → Dados/erro/outro → Completar cadastro → Mapeadas ainda não enviadas. Todos os motivos continuam visíveis como etiquetas. Bloqueio sem motivo mostra "Motivo a detalhar".

## Rotas

| Rota | Conteúdo |
| --- | --- |
| `/` | Início: "O que falta fazer", "Vagas por perfil", atalhos, inventário e "Classificação a completar" |
| `/pendencias?grupo=revisar-historico\|conferir-envio\|captcha-acesso\|confirmar-email\|dados-erro-outro\|completar-cadastro\|nao-enviadas\|bloqueadas&depende=Alison&recorte=…&nivel=…` | Pendências imediatas |
| `/enviadas`, `/encerradas` | Estritamente Enviada / Encerrada (aceitam `recorte`) |
| `/vagas?recorte=…&grupo=nao-enviadas\|bloqueadas\|enviadas\|encerradas\|todas\|confirmar-envio\|revisar-historico\|classificar\|descartadas&nivel=pleno\|pleno-senior\|a-confirmar` | Histórico completo com filtros; descartadas ficam aqui |
| `/empresas` | Agregação de registros existentes por empresa (sem base nova) |
| `/jobs/[id]`, `/settings` | Detalhe e diagnóstico |

`recorte`: `frontend-react-pleno`, `fullstack-react-pleno`, `somente-mobile`, `web-mobile`, `senior-frontend-mobile` e os amplos históricos `frontend`, `fullstack`, `mobile`, `senior`. Filtros finos (`q`, `disp`, `etapa`, `fila`, `contract`, `mode`, `level`, `tech`, `dup`, `next`, `noresend`, `sort`, `page`) vivem na URL.

**Rotas antigas** redirecionam: `/frontend`, `/fullstack`, `/mobile`, `/senior` → `/vagas?recorte=<amplo equivalente>` e `/future` → `/empresas`, preservando `q`, `page`, `sort`, `contract`, `mode`, `level`, `tech`, `dup`, `next`, `noresend`. Parâmetros antigos que mudaram de significado (`avail`, `stage`, `analysis`, `priority`) são descartados.

## Gravações

Registrar envio (exige confirmação explícita, data e evidência) grava no **mesmo** registro, de forma coerente: etapa `Enviada`, `Data de envio`, `Confirmação da candidatura`, `Não reenviar`, `Atualização do registro`, fila `Acompanhar candidatura` (exceto registros encerrados/descartados/finalizados). **Não altera a disponibilidade nem `Verificada em`**: confirmar candidatura não confirma que o anúncio está aberto. Nunca cria páginas. Depois relê o Notion para confirmar e invalida o snapshot. A etapa `Enviada` não é gravável pela edição geral. Abrir um link nunca registra candidatura.

## Configurar login (Auth.js + GitHub)

Crie um OAuth App no GitHub (callback `APP_URL/api/auth/callback/github`) e preencha `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `ALLOWED_GITHUB_USER_ID` (ID **numérico** da conta, via `https://api.github.com/user/<login>`), `APP_URL`. Sem configuração válida o acesso é negado por padrão (a tela de login lista o que falta). `DEMO_MODE=true` **nunca** dispensa login em produção.

## Esquema

O esquema de produção **já está pronto** (relatório de 18/12/2026): não há migração nem backfill a executar. Campos ausentes desabilitam apenas a edição correspondente, e os cartões de perfil dependentes mostram "—" (nunca zero).

- `pnpm schema:check` / `pnpm schema:plan` — somente leitura; o plano aditivo esperado é **vazio**.
- `pnpm schema:apply --env=.env.test --confirm` — só para bases de teste, com confirmação digitada; **recusa a base central de produção**.

## Publicar

Qualquer host Node com HTTPS (proposta: Vercel). Defina as variáveis do `.env.example` no painel do host, proteja também os previews. Cache é em memória do processo (60 s) — em serverless cada instância tem o seu; é descartável.

## Decisões e divergências da spec (registradas)

| Spec | Implementado | Motivo |
| --- | --- | --- |
| `NOTION_API_VERSION=2026-12-01` | `.env.example` usa `2025-09-03` | SDK `@notionhq/client` 5.35 é construído para essa versão com data sources; troque só se o SDK suportar a outra |
| Auth.js (v5) | `next-auth` **v4** estável | v5 ainda é beta; spec proíbe beta. Variáveis `AUTH_*` mantidas; `NEXTAUTH_URL` derivado de `APP_URL` |
| `middleware.ts` | `src/proxy.ts` | Next.js 16 renomeou; cada rota/página reautoriza no servidor |
| shadcn/ui | Tailwind v4 + componentes próprios | Poucos componentes; `<dialog>` nativo dá foco/Esc de graça |
| Rota `/:pageId` | `[pageId]` e `/jobs/[id]` | Equivalente |

Versões testadas: Next 16.5, React 19.3, TypeScript 5.9, Tailwind 4.3, next-auth 4.24, Zod 4, TanStack Query 5, Vitest 5, Node 22.

## Estrutura

`src/lib/domain` (status, seletores/recortes, duplicidade, filtros — sem SDK) · `src/lib/notion` (esquema, adapter, escrita, provedores real/demo, fila/retry) · `src/lib/server` (cache/snapshot, autorização, rotas) · `src/components` (UI) · `scripts/` (schema) · `e2e/`.

Veja `docs/LIMITACOES.md` para o relatório de limitações e o que ficou para evolução.


## Enviadas, prazo de 14 dias e arquivamento manual

- `/enviadas?grupo=recentes|sem-retorno|arquivadas|todas` (padrão: todas). **Enviadas recentes** = etapa Enviada com menos de 14 dias corridos desde `Data de envio`; ao completar 14 dias passa para **Sem retorno**; **Arquivadas** saem dessas duas listas, mas continuam em *Todas as enviadas* e no histórico completo (`/vagas?grupo=arquivadas` lista qualquer arquivada).
- "Sem retorno" é só **tempo decorrido sem atualização registrada**; não afirma ausência real de contato. Só aparece para etapa Enviada e sem arquivamento (Contato recebido, Entrevista e Não avançou ficam fora). Sem data de envio válida: "Data a confirmar", sem prazo calculado (aparece apenas em *Todas as enviadas*).
- Arquivar/Reativar é manual (botão no cartão e no detalhe; `POST /api/jobs/[id]/archive`) e independe de etapa e disponibilidade: grava só `Arquivada` e `Arquivada em`. O prazo é calculado na leitura (sem gravações diárias, sem arquivamento automático). Esses dois campos ainda **não existem** no Notion: veja `docs/ARQUIVAMENTO.md`. Sem eles o botão fica desativado ("Campo ainda não configurado") e o contador *Arquivadas* mostra "—", não zero.
- Edição: "Motivos de pendência" é editável (adicionar, remover, limpar tudo). Transições são validadas (`src/lib/domain/transitions.ts`): etapa de enviada não retrocede, `Não reenviar` não é desligado com histórico de envio, e a fila é ajustada de forma coerente quando você não a escolhe (a tela informa).
