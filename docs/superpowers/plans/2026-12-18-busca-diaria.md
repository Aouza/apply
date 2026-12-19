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
- [ ] Rodar node:test e corrigir falhas.
- [ ] Rodar dry-run com dados reais e conferir fontes/Notion.

### Task 2: Workflow e operação
Files: .github/workflows/daily-jobs.yml, docs/BUSCA_DIARIA.md, .gitignore.
- [x] Configurar 08:17 Brasília, execução manual dry-run, concorrência e artifact.
- [ ] Validar testes e lint do projeto.
- [ ] Publicar workflow e configurar secrets com credenciais locais sem expor valores.
- [ ] Disparar dry-run no GitHub e conferir conclusão.

Decisão: implementação incremental no checkout limpo existente, sem mudanças nas telas nem migração do Notion. Usuário autorizou comando e agendamento; não há necessidade de aprovar novamente essa mesma ação.
