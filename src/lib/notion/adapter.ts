import { tracksApplication, type CollectionKey, type EditKey, type JobRecord } from '../domain/types';
import { normalizeStatus } from '../domain/status';
import { isHttpUrl, safeUrl } from '../domain/text';
import type { FieldKey, FieldMap } from './fields';
import { getProp, readCheckbox, readDate, readText, readTechnologies } from './props';
import type { NotionPage } from './types';

export const NOT_CONFIGURED = 'Campo ainda não configurado no Notion';

/** Quais chaves de edição existem para cada coleção (campo principal difere entre fontes — spec §10). */
export function editSupport(collection: CollectionKey, map: FieldMap): { editable: EditKey[]; blocked: Partial<Record<EditKey, string>> } {
  const want: Record<EditKey, FieldKey | null> = {
    nextAction: collection === 'frontend' ? 'legacyNextAction' : null,
    notes: collection === 'frontend' ? null : 'notes',
    availability: 'availability',
    analysisStage: 'analysisStage',
    priority: 'priority',
    legacyStatus: tracksApplication(collection) ? 'legacyStatus' : null,
    doNotResubmit: tracksApplication(collection) ? 'doNotResubmit' : null,
    applicationStage: tracksApplication(collection) ? 'applicationStage' : null,
  };
  const editable: EditKey[] = [];
  const blocked: Partial<Record<EditKey, string>> = {};
  for (const k of Object.keys(want) as EditKey[]) {
    const f = want[k];
    if (f === null) continue; // não se aplica a esta coleção
    if (map[f]) editable.push(k); else blocked[k] = NOT_CONFIGURED;
  }
  return { editable, blocked };
}

export function inferProfile(title: string): string | null {
  const t = title.toLowerCase();
  if (/full[\s-]?stack/.test(t)) return 'Full Stack';
  if (/front[\s-]?end|frontend|react/.test(t)) return 'Front-end';
  return null;
}

export function pageToJob(page: NotionPage, collection: CollectionKey, dataSourceId: string, map: FieldMap, fetchedAt: string): JobRecord {
  const T = (k: FieldKey) => readText(getProp(page, map[k]));
  const D = (k: FieldKey) => readDate(getProp(page, map[k]));

  const legacyStatus = T('legacyStatus');
  const availabilityRaw = T('availability');
  const stageRaw = T('applicationStage');
  const analysisRaw = T('analysisStage');
  const followReason = T('followReason');
  const researchSituation = T('researchSituation');
  const appliedOn = D('appliedOn');

  const st = normalizeStatus({
    availability: availabilityRaw, applicationStage: stageRaw, analysisStage: analysisRaw,
    legacyStatus, followReason, researchSituation, opportunityType: T('opportunityType'), appliedOn,
  });

  const title = T('title') ?? '(sem título)';
  const sourceText = T('source');
  const sourceUrl = safeUrl(sourceText && isHttpUrl(sourceText.trim()) ? sourceText.trim() : null);
  const profile = T('profile');
  const { editable, blocked } = editSupport(collection, map);
  const warnings = [...st.warnings];
  const extras: { label: string; value: string }[] = [];
  const backend = readCheckbox(getProp(page, map.backendRequired));
  if (backend !== null) extras.push({ label: 'Backend obrigatório', value: backend ? 'Sim' : 'Não' });
  const alsoWeb = T('alsoWeb');
  if (alsoWeb) extras.push({ label: 'Também exige web', value: alsoWeb });
  const restrictions = T('restrictions');
  if (restrictions) extras.push({ label: 'Restrições e lacunas', value: restrictions });
  const doNotResubmit = readCheckbox(getProp(page, map.doNotResubmit));
  if (doNotResubmit === true && st.applicationStage === 'unknown') warnings.push('Marcada como "Não reenviar" sem etapa de candidatura informada.');

  return {
    pageId: page.id,
    sourceDataSourceId: dataSourceId,
    collection,
    notionUrl: page.url,
    title,
    company: T('company'),
    externalIdentifier: T('identifier'),
    applicationUrl: safeUrl(T('applicationUrl')),
    sourceUrl,
    sourceLabel: sourceText && !sourceUrl ? sourceText : sourceUrl,
    profile,
    inferredProfile: profile ? null : inferProfile(title),
    seniority: T('level'),
    technologies: readTechnologies(getProp(page, map.stack)),
    workMode: T('workMode'),
    contract: T('contract'),
    availability: st.availability,
    availabilityOrigin: st.availabilityOrigin,
    applicationStage: st.applicationStage,
    applicationStageOrigin: st.applicationStageOrigin,
    analysisStage: st.analysisStage,
    opportunityType: st.opportunityType,
    priority: T('priority'),
    discarded: st.discarded,
    followReason,
    researchSituation,
    doNotResubmit,
    nextAction: T('legacyNextAction'),
    notes: T('notes'),
    appliedOn,
    applicationConfirmation: T('applicationConfirmation'),
    availabilityVerifiedAt: D('verifiedAt'),
    availabilityEvidenceUrl: safeUrl(T('evidenceUrl')),
    lastChecked: D('lastChecked'),
    operationalUpdatedAt: D('operationalUpdatedAt'),
    notionLastEditedAt: page.last_edited_time,
    fetchedAt,
    rawStatuses: {
      Status: legacyStatus, Disponibilidade: availabilityRaw, 'Etapa da candidatura': stageRaw,
      'Andamento da análise': analysisRaw, 'Motivo para acompanhar': followReason, 'Situação da pesquisa': researchSituation,
    },
    warnings,
    duplicates: [],
    editableFields: editable,
    editBlocked: blocked,
    extras,
  };
}
