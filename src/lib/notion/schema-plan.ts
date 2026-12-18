import { tracksApplication, type CollectionKey } from '../domain/types';
import type { DataSourceSchema } from './types';
import { fold } from '../domain/text';

type PlanType = 'select' | 'url' | 'date' | 'rich_text' | 'checkbox';
interface Spec { name: string; type: PlanType; options?: string[]; scope: 'all' | CollectionKey[] }

const LEVELS = ['Pleno', 'Pleno/Sênior', 'Júnior/Pleno', 'A confirmar'];

/** Plano recomendado — SOMENTE acréscimos (spec §10). */
export const PLAN_SPECS: Spec[] = [
  { name: 'Disponibilidade', type: 'select', options: ['A verificar', 'Aberta confirmada', 'Congelada', 'Encerrada'], scope: 'all' },
  { name: 'Etapa da candidatura', type: 'select', options: ['Não informada', 'Não enviada', 'Cadastro incompleto', 'Confirmação pendente', 'Enviada', 'Inscrição existente', 'Contato recebido', 'Entrevista', 'Não avançou'], scope: 'all' },
  { name: 'Andamento da análise', type: 'select', options: ['Mapeada', 'Descrição lida', 'Requisitos avaliados'], scope: 'all' },
  { name: 'Prioridade', type: 'select', options: ['Alta', 'Média', 'Baixa'], scope: 'all' },
  { name: 'Tipo de oportunidade', type: 'select', options: ['Vaga', 'Banco de talentos', 'Projeto/freelance', 'Não informado'], scope: 'all' },
  { name: 'Evidência de disponibilidade', type: 'url', scope: 'all' },
  { name: 'Verificada em', type: 'date', scope: 'all' },
  { name: 'Confirmação da candidatura', type: 'rich_text', scope: 'all' },
  { name: 'Identificador', type: 'rich_text', scope: 'all' },
  { name: 'Não reenviar', type: 'checkbox', scope: 'all' },
  { name: 'Data de envio', type: 'date', scope: 'all' },
  { name: 'Atualização do registro', type: 'date', scope: 'all' },
  { name: 'Stack', type: 'rich_text', scope: 'all' },
  { name: 'Nível', type: 'select', options: LEVELS, scope: 'all' },
  { name: 'Perfil', type: 'select', options: ['Front-end', 'Full Stack', 'A confirmar'], scope: 'all' },
];

export type PlanAction =
  | { kind: 'add_property'; name: string; type: PlanType; options?: string[] }
  | { kind: 'add_options'; name: string; options: string[] }
  | { kind: 'type_mismatch'; name: string; expected: PlanType; actual: string }; // informativo; nunca altera

export function computePlan(collection: CollectionKey, schema: DataSourceSchema): PlanAction[] {
  // Tabelas Mobile/Sênior são só mapeamento: não recebem campos de candidatura.
  if (collection === 'mobile' || collection === 'senior') return [];
  const props = Object.values(schema.properties);
  const actions: PlanAction[] = [];
  for (const s of PLAN_SPECS) {
    if (s.scope !== 'all' && !s.scope.includes(collection)) continue;
    const existing = props.find((p) => fold(p.name) === fold(s.name));
    if (!existing) { actions.push({ kind: 'add_property', name: s.name, type: s.type, options: s.options }); continue; }
    if (existing.type !== s.type) { actions.push({ kind: 'type_mismatch', name: s.name, expected: s.type, actual: existing.type }); continue; }
    if (s.type === 'select' && s.options) {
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
      props[a.name] = a.type === 'select'
        ? { select: { options: (a.options ?? []).map((name) => ({ name })) } }
        : { [a.type]: {} };
    } else if (a.kind === 'add_options') {
      const cur = Object.values(schema.properties).find((p) => p.name === a.name);
      const all = [...(cur?.options ?? []), ...a.options];
      props[a.name] = { select: { options: all.map((name) => ({ name })) } };
    }
  }
  return props;
}
