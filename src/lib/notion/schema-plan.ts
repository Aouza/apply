import type { DataSourceSchema } from './types';
import { fold } from '../domain/text';

type PlanType = 'select' | 'multi_select' | 'url' | 'date' | 'rich_text' | 'checkbox';
interface Spec { name: string; type: PlanType; options?: string[] }

const ROLE = ['Exigida', 'Diferencial', 'Não anunciada', 'A confirmar'];

/**
 * Esquema esperado da base central. Em produção ele já está aplicado (relatório de 2026-12-18):
 * o plano resultante deve ser vazio. Só acréscimos; nunca remove nem renomeia nada.
 */
export const PLAN_SPECS: Spec[] = [
  { name: 'Área', type: 'multi_select', options: ['Front-end', 'Full Stack', 'Mobile', 'A confirmar'] },
  { name: 'Senioridade', type: 'select', options: ['Júnior', 'Júnior/Pleno', 'Pleno', 'Pleno/Sênior', 'Sênior', 'Especialista', 'Liderança', 'A confirmar'] },
  { name: 'Etapa da candidatura', type: 'select', options: ['Não iniciada', 'Cadastro incompleto', 'Envio a confirmar', 'Enviada', 'Contato recebido', 'Entrevista', 'Não avançou', 'A confirmar'] },
  { name: 'Disponibilidade da vaga', type: 'select', options: ['Aberta confirmada', 'A verificar', 'Encerrada', 'Congelada', 'Banco de talentos'] },
  { name: 'Fila de trabalho', type: 'select', options: ['Avaliar vaga', 'Pronta para candidatar', 'Completar cadastro', 'Confirmar envio', 'Acompanhar candidatura', 'Acompanhar empresa', 'Encerrada', 'Fora do foco', 'Revisar histórico', 'Processo finalizado'] },
  { name: 'Motivos de pendência', type: 'multi_select', options: ['Completar cadastro', 'Confirmar e-mail', 'CAPTCHA', 'Login/acesso', 'Dados/documentos', 'Erro da plataforma', 'Confirmar envio', 'Outro'] },
  { name: 'Depende de', type: 'select', options: ['Alison', 'Agente', 'Empresa/plataforma', 'A confirmar'] },
  { name: 'Detalhe da pendência', type: 'rich_text' },
  { name: 'Link da pendência', type: 'url' },
  { name: 'Atuação web', type: 'select', options: ROLE },
  { name: 'Atuação mobile', type: 'select', options: ROLE },
  { name: 'React web na vaga', type: 'select', options: ['Exigido', 'Alternativa aceita', 'Diferencial', 'Não anunciado', 'A confirmar'] },
  { name: 'Confirmação da candidatura', type: 'rich_text' },
  { name: 'Data de envio', type: 'date' },
  { name: 'Não reenviar', type: 'checkbox' },
  { name: 'Verificada em', type: 'date' },
  // Arquivamento manual (proposta; ver docs/ARQUIVAMENTO.md). Ainda não criados no Notion de produção.
  { name: 'Arquivada', type: 'checkbox' },
  { name: 'Arquivada em', type: 'date' },
];

export type PlanAction =
  | { kind: 'add_property'; name: string; type: PlanType; options?: string[] }
  | { kind: 'add_options'; name: string; options: string[] }
  | { kind: 'type_mismatch'; name: string; expected: PlanType; actual: string }; // informativo; nunca altera

export function computePlan(schema: DataSourceSchema): PlanAction[] {
  const props = Object.values(schema.properties);
  const actions: PlanAction[] = [];
  for (const s of PLAN_SPECS) {
    const existing = props.find((p) => fold(p.name) === fold(s.name));
    if (!existing) { actions.push({ kind: 'add_property', name: s.name, type: s.type, options: s.options }); continue; }
    if (existing.type !== s.type) { actions.push({ kind: 'type_mismatch', name: s.name, expected: s.type, actual: existing.type }); continue; }
    if ((s.type === 'select' || s.type === 'multi_select') && s.options) {
      const have = new Set((existing.options ?? []).map(fold));
      const missing = s.options.filter((o) => !have.has(fold(o)));
      if (missing.length) actions.push({ kind: 'add_options', name: existing.name, options: missing });
    }
  }
  return actions;
}

/** Payload de `dataSources.update` só com acréscimos (opções existentes são reenviadas para preservá-las). */
export function actionsToUpdatePayload(schema: DataSourceSchema, actions: PlanAction[]): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const a of actions) {
    if (a.kind === 'add_property') {
      props[a.name] = a.type === 'select' || a.type === 'multi_select'
        ? { [a.type]: { options: (a.options ?? []).map((name) => ({ name })) } }
        : { [a.type]: {} };
    } else if (a.kind === 'add_options') {
      const cur = Object.values(schema.properties).find((p) => p.name === a.name);
      const all = [...(cur?.options ?? []), ...a.options];
      props[a.name] = { [cur?.type ?? 'select']: { options: all.map((name) => ({ name })) } };
    }
  }
  return props;
}
