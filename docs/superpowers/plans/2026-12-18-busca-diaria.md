# Busca diária de vagas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar comando de coleta, deduplicação na fonte única e cron diário no GitHub.
**Architecture:** Script Node independente do Next, APIs públicas, relatório de execução e escrita apenas de páginas novas no Notion.
**Tech Stack:** Node 24, node:test, fetch, GitHub Actions, Notion API 2025-09-03.
**Spec:** docs/BUSCA_DIARIA.md

## Global Constraints
- Base central única; não alterar histórico existente nem enviar candidaturas.
- Novidades com disponibilidade e requisitos a verificar; dry-run local por padrão.
- Não publicar valores de credenciais ou conteúdo do histórico pessoal.

## Review Focus
- Paginação completa de fontes e do Notion antes de comparar.
- Requisição enviada com identificador legado nunca reaparece como nova.
- Remoto não implica elegibilidade Brasil.
- Falha da fonte não significa ausência de vagas.
- Erro na criação não deve disparar repetição cega.

### Task 1: Comando e conectores
Files: scripts/discovery/{core.mjs,run.mjs,sources.json,core.test.mjs}, package.json.
- [x] Implementar normalização e testes de três formatos, triagem e deduplicação.
- [x] Rodar node:test: 15 testes passaram.
- [x] Dry-run real: quatro boards OK, 1.481 anúncios, 1 novidade, 35 possíveis variações; nenhuma gravação.

### Task 2: Workflow e operação
Files: .github/workflows/daily-jobs.yml, docs/BUSCA_DIARIA.md, .gitignore.
- [x] Configurar 08:17 Brasília, execução manual dry-run, concorrência e artifact.
- [x] 101 testes existentes e tipos passaram; lint sem erros, com três avisos preexistentes.
- [x] Publicar workflow na main. Configuração dos secrets bloqueada pela revisão automática; aguarda autorização explícita de transferência do token ao GitHub.
- [x] Dry-run GitHub concluído com sucesso: run 50428456406. Sem secrets, não comparou histórico na nuvem; comparação local foi validada.

Decisão: implementação incremental no checkout limpo existente, sem mudanças nas telas nem migração do Notion. Usuário autorizou comando e agendamento; não há necessidade de aprovar novamente essa mesma ação.
