import type { EditKey, JobRecord } from '../domain/types';
import { normalizeStatus } from '../domain/status';
import { isHttpUrl, safeUrl } from '../domain/text';
import type { FieldKey, FieldMap } from './fields';
import { getProp, readCheckbox, readDate, readMulti, readText, readTechnologies } from './props';
import type { NotionPage } from './types';

export const NOT_CONFIGURED = 'Campo ainda não configurado no Notion';

/** Chave de edição → campo lógico (único lugar). */
export const EDIT_TARGET: Record<EditKey, FieldKey> = {
  nextAction: 'nextAction', notes: 'notes', availability: 'availability', applicationStage: 'applicationStage',
  queue: 'queue', dependsOn: 'dependsOn', pendencyDetail: 'pendencyDetail', pendencyReasons: 'pendencyReasons', doNotResubmit: 'doNotResubmit',
};

export function editSupport(map: FieldMap): { editable: EditKey[]; blocked: Partial<Record<EditKey, string>> } {
  const editable: EditKey[] = [];
  const blocked: Partial<Record<EditKey, string>> = {};
  for (const k of Object.keys(EDIT_TARGET) as EditKey[]) {
    if (map[EDIT_TARGET[k]]) editable.push(k); else blocked[k] = NOT_CONFIGURED;
  }
  return { editable, blocked };
}

export function pageToJob(page: NotionPage, dataSourceId: string, map: FieldMap, fetchedAt: string): JobRecord {
  const T = (k: FieldKey) => readText(getProp(page, map[k]));
  const D = (k: FieldKey) => readDate(getProp(page, map[k]));
  const appliedOn = D('appliedOn');
  const st = normalizeStatus({ availability: T('availability'), applicationStage: T('applicationStage'), appliedOn });

  const sourceText = T('source');
  const sourceUrl = safeUrl(sourceText && isHttpUrl(sourceText.trim()) ? sourceText.trim() : null);
  const { editable, blocked } = editSupport(map);
  const doNotResubmit = readCheckbox(getProp(page, map.doNotResubmit));
  const warnings = [...st.warnings];
  if (doNotResubmit === true && st.applicationStage === 'unknown') warnings.push('Marcada como "Não reenviar" sem etapa de candidatura informada.');

  const archived = map.archived ? readCheckbox(getProp(page, map.archived)) : null;
  if (archived === true && (st.applicationStage === 'contact' || st.applicationStage === 'interview')) warnings.push('Arquivada, mas há contato/entrevista registrado. Reative se houve retorno.');
  return {
    pageId: page.id,
    sourceDataSourceId: dataSourceId,
    notionUrl: page.url,
    title: T('title') ?? '(sem título)',
    company: T('company'),
    externalIdentifier: T('identifier'),
    applicationUrl: safeUrl(T('applicationUrl')),
    sourceUrl,
    sourceLabel: sourceText && !sourceUrl ? sourceText : sourceUrl,
    areas: readMulti(getProp(page, map.areas)) ?? [],
    seniority: T('seniority'),
    technologies: readTechnologies(getProp(page, map.stack)),
    workMode: T('workMode'),
    contract: T('contract'),
    availability: st.availability,
    applicationStage: st.applicationStage,
    queue: T('queue'),
    origin: T('origin'),
    organizedReason: T('organizedReason'),
    organizedAt: D('organizedAt'),
    pendencyReasons: readMulti(getProp(page, map.pendencyReasons)) ?? [],
    dependsOn: T('dependsOn'),
    pendencyDetail: T('pendencyDetail'),
    pendencyUrl: safeUrl(T('pendencyUrl')),
    webRole: T('webRole'),
    mobileRole: T('mobileRole'),
    reactWeb: T('reactWeb'),
    backendRequired: readCheckbox(getProp(page, map.backendRequired)),
    alsoWeb: T('alsoWeb'),
    restrictions: T('restrictions'),
    doNotResubmit,
    archived,
    archivedAt: D('archivedAt'),
    nextAction: T('nextAction'),
    notes: T('notes'),
    appliedOn,
    applicationConfirmation: T('applicationConfirmation'),
    availabilityVerifiedAt: D('verifiedAt'),
    availabilityEvidenceUrl: safeUrl(T('evidenceUrl')),
    lastChecked: D('lastChecked'),
    operationalUpdatedAt: D('operationalUpdatedAt'),
    notionLastEditedAt: page.last_edited_time,
    fetchedAt,
    legacy: {
      Status: T('legacyStatus'), Nível: T('legacyLevel'), Perfil: T('legacyProfile'), Disponibilidade: T('legacyAvailability'),
      'Situação da pesquisa': T('researchSituation'), 'Motivo para acompanhar': T('followReason'),
    },
    warnings,
    duplicates: [],
    editableFields: editable,
    editBlocked: blocked,
  };
}
