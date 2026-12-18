import type { JobRecord } from '@/lib/domain/types';

/** Registro mínimo para testes de domínio. Campos omitidos ficam vazios/desconhecidos (nunca "zero"). */
export const rec = (o: Partial<JobRecord> = {}): JobRecord => ({
  pageId: 'p', sourceDataSourceId: 'ds', notionUrl: 'https://n.test/p', title: 'Dev', company: null,
  externalIdentifier: null, applicationUrl: null, sourceUrl: null, sourceLabel: null,
  areas: [], seniority: null, technologies: [], workMode: null, contract: null,
  availability: 'unknown', applicationStage: 'unknown', queue: null, origin: null, organizedReason: null, organizedAt: null,
  pendencyReasons: [], dependsOn: null, pendencyDetail: null, pendencyUrl: null,
  webRole: null, mobileRole: null, reactWeb: null, backendRequired: null, alsoWeb: null, restrictions: null,
  doNotResubmit: null, archived: null, archivedAt: null, nextAction: null, notes: null, appliedOn: null, applicationConfirmation: null,
  availabilityVerifiedAt: null, availabilityEvidenceUrl: null, lastChecked: null, operationalUpdatedAt: null,
  notionLastEditedAt: '2026-12-01T00:00:00.000Z', fetchedAt: '2026-12-17T00:00:00.000Z',
  legacy: {}, warnings: [], duplicates: [], editableFields: [], editBlocked: {}, ...o,
});

let n = 0;
/** Vaga em aberto, ainda não enviada, perfil Front-end React Pleno completo. */
export const idealFe = (o: Partial<JobRecord> = {}): JobRecord =>
  rec({ pageId: `fe-${++n}`, areas: ['Front-end'], seniority: 'Pleno', availability: 'to_verify', applicationStage: 'not_started', webRole: 'Exigida', mobileRole: 'A confirmar', reactWeb: 'Exigido', queue: 'Avaliar vaga', ...o });
