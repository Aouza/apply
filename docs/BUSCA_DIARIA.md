# Busca diária de vagas

Comando independente de Next.js, sem IA, navegador, cadastro ou envio de candidaturas. Usa APIs públicas de Ashby, Lever e Greenhouse. Implementação própria baseada nos contratos públicos; nenhum código do job-tracker-v2 foi copiado.

## Executar

```sh
pnpm vagas:buscar                  # dry-run por padrão; não grava
pnpm vagas:buscar --dry-run        # explícito
pnpm vagas:buscar --write          # cria apenas novidades na base central
pnpm vagas:buscar --env=.env.local
pnpm vagas:test
```

Node 24. Lê `.env.local` quando existir, ou variáveis do ambiente. Nunca publica valores de credenciais ou conteúdo do histórico pessoal nos relatórios.

## GitHub Actions

Workflow `.github/workflows/daily-jobs.yml`: diariamente às **11:17 UTC / 08:17 Brasília**, na branch padrão. O GitHub pode atrasar ou deixar de executar um cron; não é um SLA de horário. Concorrência serializada para não sobrepor execuções. Execução manual em Actions → Busca diaria de vagas → Run workflow; `dry_run=true` é o padrão manual. No cron, gravação é habilitada.

Secrets do repositório:
- `NOTION_TOKEN`: token da integração já autorizada à base central.
- `NOTION_DATA_SOURCE_ID`: ID da fonte central, não o ID do database nem de bases aposentadas.

Sem secrets, a gravação falha de forma explícita. Não há token no código. O coletor não altera esquema, páginas existentes, etapas de candidaturas antigas, arquivamento ou bloqueios de reenvio.

## Fontes e triagem

`scripts/discovery/sources.json` contém empresas e boards; adicionar empresas por configuração, sem duplicar adaptadores. Fontes iniciais são um piloto, não uma busca em toda a internet ou todo LinkedIn. Ashby/Greenhouse devolvem o board; Lever é paginado em lotes de 100. Limites, timeout e falhas são reportados por fonte; nenhuma fonte falha é contabilizada como zero anúncios.

Exige menção React/Next e localização Brasil/LATAM/Américas/global. Exclui júnior, estágio, backend, liderança e sênior sem frontend/mobile explícito. Títulos genéricos permanecem A confirmar. Menção no texto pode ser diferencial, alternativa ou até requisito secundário: precisa de leitura humana. Limitações geográficas, idioma, remuneração, backend e React Native profissional ainda exigem revisão. Remoto sem localização elegível não é aceito automaticamente.

Todo anúncio novo entra como **Não iniciada / A verificar / Avaliar vaga**, sem inventar requisitos de atuação. Não é marcada abertura confirmada só por aparecer numa API. Não há mudança de status automática, e o desaparecimento de uma vaga não encerra registros antigos.

Deduplicação: URL sem tracking e `/apply`, identificador da requisição e, conservadoramente, empresa/cargo. Compara TODAS as páginas do Notion, inclusive enviadas/encerradas/arquivadas. Variações da mesma empresa com a mesma combinação de tecnologias no título ficam em `possibleDuplicates` no relatório e não são importadas automaticamente. Essa comparação pode ocultar uma requisição realmente nova; revisão desse caso é manual. Não há inferência de reabertura. Cada criação tem uma nova consulta ao histórico. O controle de concorrência cobre este workflow, não outros editores externos: uma corrida com outro criador continua possível.

Até 15 criações por execução. O excedente fica no relatório e será reconsiderado na próxima execução, caso continue anunciado. Falhas em criação não são repetidas automaticamente porque uma resposta perdida pode ter sido persistida.

## Acompanhar

`reports/vagas/latest.json` contém fontes, quantidades, novidades e falhas. No GitHub é publicado como artifact por 14 dias, mais resumo da execução. Só contém anúncios públicos e links de páginas novas; nunca dados de candidaturas antigas. Falha de uma fonte deixa o workflow vermelho mesmo quando outras tiveram sucesso, para não esconder cobertura incompleta.

As vagas gravadas já aparecem em Pendências / Todas no Apply. A aba própria “Novas encontradas”, resumo da coleta na Home, botão no app e notificações não fazem parte desta entrega. Execução manual imediata fica disponível no GitHub Actions.

A configuração dos secrets depende de autorização explícita para transferir o token local do Notion ao GitHub. Sem essa autorização, o código e o cron podem ser publicados e testados em dry-run, mas o cron com gravação permanece bloqueado por falta de credenciais. Foi cadastrado o alias explícito Bluelight Consulting → Bluelight para respeitar os registros antigos dessa empresa.

## Verificação

`pnpm vagas:test`: formatos das três APIs, paginação Lever, deduplicação legada e por URL/cargo, geografia, recortes, escrita conservadora e validação de esquema. Antes de habilitar, executar dry-run real para conferir autenticação, leitura completa e saúde das fontes.

Referências: https://developers.ashbyhq.com/docs/public-job-posting-api ; https://github.com/lever/postings-api ; https://docs.greenhouse.io/job-board.html ; https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
