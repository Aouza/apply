# Relatório de limitações

## Entregue (MVP, spec §4)
Login privado (ID GitHub imutável); leitura paginada das 3 fontes com snapshot completo/parcial/stale; normalização conservadora em três dimensões; dashboard com escopo e completude; listas com busca (sem acentos), filtros combináveis em URL, ordenação e paginação de 25; detalhe com corpo sob demanda (somente leitura); edição de propriedades com 409 otimista, reconciliação de timeout e proteção "Não reenviar"; registrar envio com confirmação/data/anotação; duplicidade assistida; diagnóstico; PWA (manifest, ícones, SW só estático, tela offline).

## Limitações conhecidas
- **Notion real não testado ponta a ponta** (sem credenciais na sessão). Testado: esquemas reais lidos via Notion (campos conferem), provider real com `fetch` simulado (paginação 250 registros, erro 403 no meio), provider demo com payloads no formato Notion.
- **Concorrência é otimista**, não atômica: Claude/Codex podem gravar entre a releitura e o PATCH. Mitigado enviando só campos alterados e nunca tocando no corpo.
- **Cache em memória do processo**: reinício/serverless perdem o snapshot (e o limite de `/api/sync` é por instância). Sem lock distribuído.
- **Registrar envio e etiquetas estruturadas** dependem do plano de esquema (não aplicado em produção). Em modo legado, edição de `Status` legado, próxima ação/notas e `Não reenviar` funcionam onde o campo existe.
- Editar `Status` legado ou etiquetas estruturadas é livre entre as opções existentes; o app não impõe consistência entre campos (divergências viram alerta).
- Corpo da página: só parágrafo, títulos, listas, to-do, citação/callout, divisor; até 2 níveis e 15 chamadas extras; demais blocos → link ao Notion.
- Busca/filtros rodam em memória no servidor sobre as propriedades (suficiente para o volume atual).
- `Fonte`/`Stack` são lidos como texto genérico; `Stack` vira lista separando por `, ; / |`.
- iOS: instalação via "Adicionar à Tela de Início"; sem notificações. Testes de instalação em navegador real não foram feitos aqui (manifest e ícones validados por carregamento).
- Acessibilidade: foco visível, alvos ≥44px, rótulos, `<dialog>`; sem auditoria com leitor de tela real nem medição automática de contraste.
- Dados de demonstração são fictícios; `schema:apply` não foi executado contra nenhuma base.

## Fora do MVP (evolução)
Cadastro de vagas; mover páginas entre bases (investigar endpoint oficial em bases descartáveis); lembretes/push; histórico de alterações; importação por link; webhooks; Kanban; cache persistente compartilhado.
