# Relatório de limitações

## Entregue (MVP, spec §4)
Login privado (ID GitHub imutável); leitura paginada da fonte única com snapshot completo/stale (erro explícito, nunca zero); seletores compartilhados (pendências, enviadas, encerradas, cinco perfis); Home com contadores clicáveis; listas por visão com busca (sem acentos), filtros combináveis em URL, ordenação e paginação de 25; Empresas; detalhe com corpo sob demanda (somente leitura); edição de propriedades com 409 otimista, reconciliação de timeout e proteção "Não reenviar"; registrar envio com confirmação/data/anotação; duplicidade assistida; diagnóstico; PWA (manifest, ícones, SW só estático, tela offline).

## Limitações conhecidas
- **Notion real não testado ponta a ponta** (sem credenciais na sessão). Testado: esquemas reais lidos via Notion (campos conferem), provider real com `fetch` simulado (paginação 250 registros, erro 403 no meio), provider demo com payloads no formato Notion.
- **Concorrência é otimista**, não atômica: Claude/Codex podem gravar entre a releitura e o PATCH. Mitigado enviando só campos alterados e nunca tocando no corpo.
- **Cache em memória do processo**: reinício/serverless perdem o snapshot (e o limite de `/api/sync` é por instância). Sem lock distribuído.
- A edição geral valida transições (`src/lib/domain/transitions.ts`): não regride etapa após envio, não desliga `Não reenviar` com histórico, ajusta/valida a fila. Combinações que o Notion permite mas o app não deriva continuam livres. `Enviada` só via Registrar envio.
- **Recorte Sênior**: exige React web comprovado (web `Exigida` + React web `Exigido`/`Alternativa aceita`) ou React Native na Stack (mobile `Exigida`), sem Full Stack. A conferência "47 no Notion × seletor" depende dos dados reais e deve ser feita por você; o campo Stack vazio fica em "a confirmar".
- **Arquivamento** depende de dois campos propostos (`Arquivada`, `Arquivada em`) que ainda não foram criados; sem eles a ação é bloqueada. Veja `docs/ARQUIVAMENTO.md`.
- **Totais de referência do relatório de 18/12** (302/213/146/…) não são fixados no código nem nos testes; devem ser conferidos pela Alison contra o Notion real. Diferenças esperadas: nenhuma na partição; qualquer diferença deve ser investigada, não ajustada.
- **Empresas**: agrupa só por nome idêntico (sem acento/caixa); aliases entre nomes diferentes não são inferidos. A busca de novas vagas abre uma pesquisa rotulada, não a página oficial.
- Mapeamento `Fila de trabalho = Pronta para candidatar` nunca é inferido: "Mapeadas ainda não enviadas" não significa pronta nem aberta.
- Corpo da página: só parágrafo, títulos, listas, to-do, citação/callout, divisor; até 2 níveis e 15 chamadas extras; demais blocos → link ao Notion.
- Busca/filtros rodam em memória no servidor sobre as propriedades (suficiente para o volume atual).
- `Fonte`/`Stack` são lidos como texto genérico; `Stack` vira lista separando por `, ; / |`.
- iOS: instalação via "Adicionar à Tela de Início"; sem notificações. Testes de instalação em navegador real não foram feitos aqui (manifest e ícones validados por carregamento).
- Acessibilidade: foco visível, alvos ≥44px, rótulos, `<dialog>`; sem auditoria com leitor de tela real nem medição automática de contraste.
- Dados de demonstração são fictícios; `schema:apply` não foi (nem deve ser) executado contra a produção.

## Fora do MVP (evolução)
Cadastro de vagas; mover páginas entre bases (investigar endpoint oficial em bases descartáveis); lembretes/push; histórico de alterações; importação por link; webhooks; Kanban; cache persistente compartilhado.
