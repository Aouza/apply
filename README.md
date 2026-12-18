# Painel de Vagas

PWA privada (Next.js + React + TypeScript) para acompanhar vagas e candidaturas usando o **Notion como fonte da verdade**. Lê as três bases existentes (Front-end, Full Stack, Futuras), não replica dados em banco próprio e nunca envia candidaturas ou mensagens.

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
2. Em cada uma das três bases: `…` → Conexões → adicione a integração (leitura e atualização).
3. Os IDs em `.env.example` são os **data source IDs** da spec (a API usa data sources, não o database ID).
4. `pnpm schema:check` lista campos encontrados/ausentes (somente leitura).
5. As tabelas **Mobile** e **Sênior** usam `NOTION_MOBILE_DATA_SOURCE_ID` e `NOTION_SENIOR_DATA_SOURCE_ID` (opcionais: sem elas aparecem como "não configuradas"). São tabelas de mapeamento: sem etapa de candidatura, sem "Registrar envio" e fora do plano de esquema. Mostram `Backend obrigatório`, `Também exige web` e `Restrições e lacunas`.
6. **Nova tabela no futuro:** exige mudança no código (as 5 coleções são fixas). Veja `src/lib/domain/types.ts`.

Os esquemas reais das três fontes foram conferidos em 17/12/2026 via Notion e coincidem com o mapeamento do código (`src/lib/notion/fields.ts`). **A integração real com a API do Notion não foi exercitada ponta a ponta** (sem token nesta sessão); a paginação/erros são cobertos por testes com `fetch` simulado.

## Configurar login (Auth.js + GitHub)

Crie um OAuth App no GitHub (callback `APP_URL/api/auth/callback/github`) e preencha `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `ALLOWED_GITHUB_USER_ID` (ID **numérico** da conta, via `https://api.github.com/user/<login>`), `APP_URL`. Sem configuração válida o acesso é negado por padrão (a tela de login lista o que falta). `DEMO_MODE=true` **nunca** dispensa login em produção.

## Etiquetas completas: preparação aditiva do esquema

O app funciona em **modo legado** (só com os campos de hoje). Campos ausentes desabilitam apenas a edição correspondente ("Campo ainda não configurado no Notion").

- `pnpm schema:plan` — imprime o plano **somente de acréscimos** (spec §10). Não escreve.
- `pnpm schema:apply --env=.env.test --confirm` — aplica só em bases de teste, com confirmação digitada; recusa as fontes de produção. Em produção, entregue o plano a Alison para revisão.
- "Registrar envio" só é habilitado após existirem `Data de envio`, `Confirmação da candidatura` e uma etapa com a opção "Enviada".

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

`src/lib/domain` (status, duplicidade, filtros — sem SDK) · `src/lib/notion` (esquema, adapter, escrita, provedores real/demo, fila/retry) · `src/lib/server` (cache/snapshot, autorização, rotas) · `src/components` (UI) · `scripts/` (schema) · `e2e/`.

Veja `docs/LIMITACOES.md` para o relatório de limitações e o que ficou para evolução.
