import type { CollectionKey } from '../domain/types';
import type { DataSourceSchema, SchemaProperty } from './types';
import { fold } from '../domain/text';

export type FieldKey =
  | 'title' | 'company' | 'identifier' | 'applicationUrl' | 'source' | 'stack' | 'level' | 'profile'
  | 'workMode' | 'contract' | 'legacyStatus' | 'availability' | 'applicationStage' | 'analysisStage'
  | 'priority' | 'opportunityType' | 'evidenceUrl' | 'verifiedAt' | 'applicationConfirmation'
  | 'legacyNextAction' | 'notes' | 'doNotResubmit' | 'appliedOn' | 'operationalUpdatedAt'
  | 'lastChecked' | 'followReason' | 'researchSituation' | 'backendRequired' | 'alsoWeb' | 'restrictions';

interface FieldDef { names: string[]; types: string[]; label: string }

/** Nomes humanos de referência (spec §7/§10). O mapeamento real é resolvido contra o esquema vivo. */
export const FIELD_DEFS: Record<FieldKey, FieldDef> = {
  title: { names: ['Vaga'], types: ['title'], label: 'Vaga' },
  company: { names: ['Empresa'], types: ['rich_text'], label: 'Empresa' },
  identifier: { names: ['Identificador'], types: ['rich_text'], label: 'Identificador' },
  applicationUrl: { names: ['Link'], types: ['url'], label: 'Link' },
  source: { names: ['Fonte'], types: ['rich_text', 'url', 'select', 'multi_select'], label: 'Fonte' },
  stack: { names: ['Stack'], types: ['rich_text', 'multi_select'], label: 'Stack' },
  level: { names: ['Nível'], types: ['select'], label: 'Nível' },
  profile: { names: ['Perfil'], types: ['select'], label: 'Perfil' },
  workMode: { names: ['Modalidade'], types: ['select'], label: 'Modalidade' },
  contract: { names: ['Contrato'], types: ['select'], label: 'Contrato' },
  legacyStatus: { names: ['Status'], types: ['select', 'status'], label: 'Status' },
  availability: { names: ['Disponibilidade'], types: ['select'], label: 'Disponibilidade' },
  applicationStage: { names: ['Etapa da candidatura'], types: ['select'], label: 'Etapa da candidatura' },
  analysisStage: { names: ['Andamento da análise'], types: ['select'], label: 'Andamento da análise' },
  priority: { names: ['Prioridade'], types: ['select'], label: 'Prioridade' },
  opportunityType: { names: ['Tipo de oportunidade'], types: ['select'], label: 'Tipo de oportunidade' },
  evidenceUrl: { names: ['Evidência de disponibilidade'], types: ['url'], label: 'Evidência de disponibilidade' },
  verifiedAt: { names: ['Verificada em'], types: ['date'], label: 'Verificada em' },
  applicationConfirmation: { names: ['Confirmação da candidatura'], types: ['rich_text'], label: 'Confirmação da candidatura' },
  legacyNextAction: { names: ['Próxima ação'], types: ['rich_text'], label: 'Próxima ação' },
  notes: { names: ['Observações e próxima ação'], types: ['rich_text'], label: 'Observações e próxima ação' },
  doNotResubmit: { names: ['Não reenviar'], types: ['checkbox'], label: 'Não reenviar' },
  appliedOn: { names: ['Data de envio'], types: ['date'], label: 'Data de envio' },
  operationalUpdatedAt: { names: ['Atualização do registro'], types: ['date'], label: 'Atualização do registro' },
  lastChecked: { names: ['Última checagem'], types: ['date'], label: 'Última checagem' },
  followReason: { names: ['Motivo para acompanhar'], types: ['select'], label: 'Motivo para acompanhar' },
  researchSituation: { names: ['Situação da pesquisa'], types: ['select'], label: 'Situação da pesquisa' },
  backendRequired: { names: ['Backend obrigatório'], types: ['checkbox'], label: 'Backend obrigatório' },
  alsoWeb: { names: ['Também exige web'], types: ['select'], label: 'Também exige web' },
  restrictions: { names: ['Restrições e lacunas'], types: ['rich_text'], label: 'Restrições e lacunas' },
};

/** Campos que a coleção deveria ter hoje (spec §7); ausentes aparecem no diagnóstico como informação. */
export const EXPECTED_TODAY: Record<CollectionKey, FieldKey[]> = {
  frontend: ['title', 'company', 'identifier', 'applicationUrl', 'legacyStatus', 'workMode', 'contract', 'legacyNextAction', 'doNotResubmit', 'appliedOn', 'operationalUpdatedAt'],
  fullstack: ['title', 'company', 'identifier', 'applicationUrl', 'source', 'stack', 'level', 'profile', 'workMode', 'contract', 'notes', 'lastChecked', 'availability', 'researchSituation', 'legacyStatus', 'legacyNextAction', 'doNotResubmit', 'operationalUpdatedAt', 'followReason'],
  future: ['title', 'company', 'applicationUrl', 'source', 'profile', 'level', 'stack', 'workMode', 'contract', 'followReason', 'researchSituation', 'notes', 'lastChecked'],
  mobile: ['title', 'company', 'identifier', 'applicationUrl', 'source', 'stack', 'level', 'profile', 'workMode', 'contract', 'notes', 'lastChecked', 'researchSituation', 'backendRequired', 'alsoWeb', 'restrictions'],
  senior: ['title', 'company', 'identifier', 'applicationUrl', 'source', 'stack', 'level', 'profile', 'workMode', 'contract', 'notes', 'lastChecked', 'researchSituation', 'backendRequired', 'alsoWeb', 'restrictions'],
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

export function missingFields(collection: CollectionKey, map: FieldMap): FieldKey[] {
  return EXPECTED_TODAY[collection].filter((k) => !map[k]);
}
