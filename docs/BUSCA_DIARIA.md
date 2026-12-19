# Busca diária de vagas

Comando independente de Next.js, sem IA, navegador, cadastro ou envio de candidaturas. Usa APIs públicas de Ashby, Lever, Greenhouse e SmartRecruiters, além de feeds do Frontend Brasil (GitHub), Remotive e Jobicy. Implementação própria baseada nos contratos públicos; nenhum código do job-tracker-v2 foi copiado.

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

`scripts/discovery/sources.json` contém fontes fixas e habilita `discoverFromNotion`. A cada execução, os links de todo o histórico (inclusive encerradas e enviadas) descobrem novos boards compatíveis, sem cópias de registros. Empresas desativadas explicitamente na configuração não são reativadas pela descoberta. Ashby/Greenhouse devolvem o board; Lever, SmartRecruiters e GitHub são paginados em lotes de 100; Jobicy segue o cursor até o fim da janela pública de 7 dias. SmartRecruiters lê os detalhes públicos para obter requisitos e ignora anúncios não ativos/públicos. Limites, timeout e falhas são reportados por fonte; fonte falha não significa zero anúncios.

Exige menção React/Next e localização Brasil/LATAM/Américas/global. Exclui júnior, estágio, backend, liderança e sênior sem frontend/mobile explícito. Títulos genéricos permanecem A confirmar. Menção no texto pode ser diferencial, alternativa ou até requisito secundário: precisa de leitura humana. Limitações geográficas, idioma, remuneração, backend e React Native profissional ainda exigem revisão. Remoto sem localização elegível não é aceito automaticamente.

Todo anúncio novo entra como **Não iniciada / A verificar / Avaliar vaga**, sem inventar requisitos de atuação. Não é marcada abertura confirmada só por aparecer numa API. Não há mudança de status automática, e o desaparecimento de uma vaga não encerra registros antigos.

Deduplicação: URL sem tracking e `/apply`, identificador da requisição e, conservadoramente, empresa/cargo. Compara TODAS as páginas do Notion, inclusive enviadas/encerradas/arquivadas. Variações da mesma empresa com a mesma combinação de tecnologias no título ficam em `possibleDuplicates` no relatório e não são importadas automaticamente. Essa comparação pode ocultar uma requisição realmente nova; revisão desse caso é manual. Não há inferência de reabertura. Cada criação tem uma nova consulta ao histórico. O controle de concorrência cobre este workflow, não outros editores externos: uma corrida com outro criador continua possível.

Até 15 criações por execução. O excedente fica no relatório e será reconsiderado na próxima execução, caso continue anunciado. Falhas em criação não são repetidas automaticamente porque uma resposta perdida pode ter sido persistida.

## Acompanhar

`reports/vagas/latest.json` contém fontes, quantidades, novidades e falhas. No GitHub é publicado como artifact por 14 dias, mais resumo da execução. Só contém anúncios públicos e links de páginas novas; nunca dados de candidaturas antigas. Falha de uma fonte deixa o workflow vermelho mesmo quando outras tiveram sucesso, para não esconder cobertura incompleta.

As vagas gravadas já aparecem em Pendências / Todas no Apply. A aba própria “Novas encontradas”, resumo da coleta na Home, botão no app e notificações não fazem parte desta entrega. Execução manual imediata fica disponível no GitHub Actions.

Os dois secrets já foram configurados com autorização explícita do usuário, e a primeira execução com gravação passou (run 50429657272). Foi cadastrado o alias explícito Bluelight Consulting → Bluelight para respeitar os registros antigos dessa empresa.

## Verificação

`pnpm vagas:test`: formatos das três APIs, paginação Lever, deduplicação legada e por URL/cargo, geografia, recortes, escrita conservadora e validação de esquema. Antes de habilitar, executar dry-run real para conferir autenticação, leitura completa e saúde das fontes.

Referências: https://developers.ashbyhq.com/docs/public-job-posting-api ; https://github.com/lever/postings-api ; https://docs.greenhouse.io/job-board.html ; https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule

## Ampliação de 18/12/2026

- Cobertura do teste: 19 fontes, incluindo 16 portais de empresas e três feeds; 2.120 anúncios lidos antes dos filtros. Isso não representa 2.120 vagas React elegíveis.
- Empresas: Canals, Commure, Bluelight, Wellhub, RH Software, LumiMeds, The Flex/Base360.ai, Block Labs, Payward, Stone, Language Services Associates, Pasito, ília, RD Station/TOTVS Pay, Executiva Outsourcing e Macher.
- Feed GitHub: issues abertas em frontendbr/vagas; PRs e issues encerradas não entram. Empresa inferida do texto, sem importar dados do autor. Se não for possível identificá-la, o anúncio não é gravado automaticamente.
- Remotive: consulta diária única por execução; API pública tem atraso de 24h, e o fornecedor recomenda no máximo quatro consultas diárias. Atribuição e URL Remotive ficam preservadas. Não republicar em portais de terceiros.
- Jobicy: atribuição e URL Jobicy preservadas. As consultas públicas cobrem os últimos sete dias e usam paginação por cursor. Anúncios explicitamente expirados são ignorados. Não há chave paga nem consulta a links comerciais.
- Bancos de currículos/talentos são excluídos da fila de novas vagas.
- Fonte genérica de software não confirma escopo frontend, nível pleno, idioma ou React obrigatório: classificação continua sujeita a revisão.

## Busca assistida permanece necessária

`manualSources` no relatório guarda os portais Gupy, InHire e Workday encontrados no histórico e ainda sem conector validado. Foram 63 domínios no teste. Não foram automaticamente consultados só por aparecerem nessa lista. LinkedIn Vagas e Publicações dependem da sessão autenticada; o cron não acessa essa sessão nem lê e-mails. Acrescentar alertas por e-mail exige implementar a integração de e-mail.

Gupy: o endpoint de busca testado retornou 404, então não foi ativado. Isso não significa ausência de vagas na Gupy. InHire e Workday também ficam na busca assistida nesta entrega.

Get on Board foi deixado fora: seu uso para listagens exige atualizar a cada 24h e retirar anúncios não mais publicados em até 24h. O modelo atual preserva histórico e não implementa essa sincronização; antes de adicionar, definir camada de descoberta transitória que cumpra essas regras sem apagar candidaturas. Referência: https://getonbrd.com/help/how-can-i-use-get-on-board-public-api-to-show-jobs-on-my-site

Referências adicionais: https://github.com/frontendbr/vagas ; https://github.com/Remotive-com/remote-jobs-api ; https://jobicy.com/jobs-rss-feed ; https://developers.smartrecruiters.com/docs/posting-api