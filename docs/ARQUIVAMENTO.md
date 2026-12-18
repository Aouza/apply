# Arquivamento manual de candidaturas (campos no Notion)

## Campos mínimos (já criados pelo Codex na base central)

| Propriedade | Tipo | Uso |
|---|---|---|
| `Arquivada` | Caixa de seleção | `true` = candidatura arquivada manualmente |
| `Arquivada em` | Data | Dia (civil, São Paulo) em que foi arquivada; limpa ao reativar |

Nada mais é necessário: o prazo de 14 dias é **calculado na leitura** a partir de `Data de envio` e da etapa `Enviada`.
Não há gravação diária, rotina agendada nem arquivamento automático.

## Situação dos campos

O Codex criou os dois campos na base central. Não é preciso migração nem backfill: ausência/`false` = não arquivada. O app continua sem criar ou alterar propriedades na produção (`pnpm schema:apply` recusa a base central). Para conferir no seu ambiente: `pnpm schema:check` (deve listar `Arquivada` e `Arquivada em` como encontrados e `pnpm schema:plan` não deve mais propor `add_property` para eles). Depois use "Atualizar" no app para renovar o snapshot.

## Regras

- "Sem retorno" aparece com ≥ 14 dias corridos desde `Data de envio`, só para etapa **Enviada** e não arquivada. Significa tempo decorrido sem atualização registrada, não ausência real de contato. Contato recebido, Entrevista e Não avançou ficam fora.
- Sem `Data de envio` válida (ausente, inválida ou futura): "Data a confirmar", sem prazo; não é arquivável nem entra em Recentes/Sem retorno (aparece em *Todas as enviadas*). Corrija a data por "Registrar envio → corrigir registro existente".
- Arquivar só é aceito com ≥ 14 dias e grava **apenas** `Arquivada` e `Arquivada em`. Reativar grava `false` e limpa a data; o enquadramento volta a depender da data de envio original.
- Independe de etapa e disponibilidade: nunca marca Não avançou, Encerrada ou Expirada; preserva data e evidência do envio, ID da página e `Não reenviar`.
- Arquivadas saem de *Enviadas recentes* e *Sem retorno*, mas permanecem em *Todas as enviadas* e no histórico completo.
- Sem os campos: botão desativado ("Campo ainda não configurado no Notion"), contador *Arquivadas* "—" (nunca zero) e API responde 422 `FIELD_NOT_CONFIGURED`.
- Concorrência otimista: se o registro mudou no Notion, 409 `EDIT_CONFLICT`.
