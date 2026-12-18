import type { DataSourceSchema, SchemaProperty } from './types';
import { fold } from '../domain/text';

export type FieldKey =
  // identificação e anúncio
  | 'title' | 'company' | 'identifier' | 'applicationUrl' | 'source' | 'stack' | 'workMode' | 'contract'
  // classificação normalizada (fonte de verdade)
  | 'areas' | 'seniority' | 'availability' | 'applicationStage' | 'queue'
  | 'origin' | 'organizedReason' | 'organizedAt'
  // pendência e atuação
  | 'pendencyReasons' | 'dependsOn' | 'pendencyDetail' | 'pendencyUrl' | 'webRole' | 'mobileRole' | 'reactWeb'
  // candidatura e verificação
  | 'applicationConfirmation' | 'appliedOn' | 'doNotResubmit' | 'verifiedAt' | 'evidenceUrl' | 'lastChecked'
  | 'archived' | 'archivedAt' | 'nextAction' | 'notes' | 'restrictions' | 'backendRequired' | 'alsoWeb' | 'operationalUpdatedAt'
  // legados (somente histórico; nunca prevalecem)
  | 'legacyStatus' | 'legacyLevel' | 'legacyProfile' | 'legacyAvailability' | 'researchSituation' | 'followReason';

interface FieldDef { names: string[]; types: string[]; label: string }

const d = (name: string, types: string[]): FieldDef => ({ names: [name], types, label: name });

/** Nomes humanos de referência. O mapeamento real é resolvido contra o esquema vivo (por nome e tipo). */
export const FIELD_DEFS: Record<FieldKey, FieldDef> = {
  title: d('Vaga', ['title']),
  company: d('Empresa', ['rich_text']),
  identifier: d('Identificador', ['rich_text']),
  applicationUrl: d('Link', ['url']),
  source: d('Fonte', ['url', 'rich_text', 'select', 'multi_select']),
  stack: d('Stack', ['rich_text', 'multi_select']),
  workMode: d('Modalidade', ['select']),
  contract: d('Contrato', ['select']),
  areas: d('Área', ['multi_select']),
  seniority: d('Senioridade', ['select']),
  availability: d('Disponibilidade da vaga', ['select']),
  applicationStage: d('Etapa da candidatura', ['select']),
  queue: d('Fila de trabalho', ['select']),
  origin: d('Origem do registro', ['select', 'rich_text', 'multi_select']),
  organizedReason: d('Motivo da organização', ['select', 'rich_text']),
  organizedAt: d('Organizado em', ['date']),
  pendencyReasons: d('Motivos de pendência', ['multi_select']),
  dependsOn: d('Depende de', ['select']),
  pendencyDetail: d('Detalhe da pendência', ['rich_text']),
  pendencyUrl: d('Link da pendência', ['url']),
  webRole: d('Atuação web', ['select']),
  mobileRole: d('Atuação mobile', ['select']),
  reactWeb: d('React web na vaga', ['select']),
  applicationConfirmation: d('Confirmação da candidatura', ['rich_text']),
  appliedOn: d('Data de envio', ['date']),
  doNotResubmit: d('Não reenviar', ['checkbox']),
  verifiedAt: d('Verificada em', ['date']),
  evidenceUrl: d('Evidência de disponibilidade', ['url']),
  lastChecked: d('Última checagem', ['date']),
  archived: d('Arquivada', ['checkbox']),
  archivedAt: d('Arquivada em', ['date']),
  nextAction: d('Próxima ação', ['rich_text']),
  notes: d('Observações e próxima ação', ['rich_text']),
  restrictions: d('Restrições e lacunas', ['rich_text']),
  backendRequired: d('Backend obrigatório', ['checkbox']),
  alsoWeb: d('Também exige web', ['select', 'rich_text']),
  operationalUpdatedAt: d('Atualização do registro', ['date']),
  legacyStatus: d('Status', ['select', 'status']),
  legacyLevel: d('Nível', ['select']),
  legacyProfile: d('Perfil', ['select']),
  legacyAvailability: d('Disponibilidade', ['select']),
  researchSituation: d('Situação da pesquisa', ['select']),
  followReason: d('Motivo para acompanhar', ['select']),
};

/** Campos que a base central deve ter (reportados no diagnóstico quando ausentes). */
export const EXPECTED_FIELDS: FieldKey[] = [
  'title', 'company', 'identifier', 'applicationUrl', 'source', 'stack', 'workMode', 'contract',
  'areas', 'seniority', 'availability', 'applicationStage', 'queue',
  'pendencyReasons', 'dependsOn', 'pendencyDetail', 'pendencyUrl', 'webRole', 'mobileRole', 'reactWeb',
  'applicationConfirmation', 'appliedOn', 'doNotResubmit', 'archived', 'archivedAt', 'verifiedAt', 'lastChecked', 'nextAction', 'notes',
];

/** Campos de que a classificação de perfis depende (sem eles os cartões mostram "—", nunca zero). */
export const CLASSIFICATION_FIELDS: Partial<Record<FieldKey, 'areas' | 'seniority' | 'webRole' | 'mobileRole' | 'reactWeb' | 'stack'>> = {
  areas: 'areas', seniority: 'seniority', webRole: 'webRole', mobileRole: 'mobileRole', reactWeb: 'reactWeb', stack: 'stack',
};

export interface ResolvedField { key: FieldKey; name: string; id: string; type: string; options: string[] }
export type FieldMap = Partial<Record<FieldKey, ResolvedField>>;

/** Resolve campos lógicos → propriedades reais (por nome normalizado e tipo aceito). */
export function buildFieldMap(schema: DataSourceSchema): FieldMap {
  const map: FieldMap = {};
  const props = Object.values(schema.properties);
  for (const key of Object.keys(FIELD_DEFS) as FieldKey[]) {
    const def = FIELD_DEFS[key];
    const hit: SchemaProperty | undefined = props.find(
      (p) => def.names.some((n) => fold(n) === fold(p.name)) && def.types.includes(p.type),
    );
    if (hit) map[key] = { key, name: hit.name, id: hit.id, type: hit.type, options: hit.options ?? [] };
  }
  return map;
}

export function missingFields(map: FieldMap): FieldKey[] {
  return EXPECTED_FIELDS.filter((k) => !map[k]);
}

/** Campos de classificação ausentes do esquema, na forma usada pelos recortes. */
export function missingClassification(map: FieldMap): ('areas' | 'seniority' | 'webRole' | 'mobileRole' | 'reactWeb' | 'stack')[] {
  return (Object.keys(CLASSIFICATION_FIELDS) as FieldKey[]).filter((k) => !map[k]).map((k) => CLASSIFICATION_FIELDS[k]!);
}
