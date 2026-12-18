import { COLLECTIONS, tracksApplication, type CollectionKey, type JobRecord } from '../domain/types';
import type { Snapshot } from './jobs-service';

const count = (rs: JobRecord[], f: (r: JobRecord) => boolean) => rs.filter(f).length;

export function buildSummary(snap: Snapshot) {
  const perCollection = COLLECTIONS.map((c: CollectionKey) => {
    const s = snap.sources[c];
    const unavailable = s.status === 'error' || s.status === 'unconfigured';
    return { collection: c, status: s.status, total: unavailable ? null : s.records.length, error: s.error };
  });
  const available = COLLECTIONS.filter((c) => !['error', 'unconfigured'].includes(snap.sources[c].status));
  const rs = available.flatMap((c) => snap.sources[c].records);
  const tracked = rs.filter((r) => tracksApplication(r.collection));
  const nextActions = rs
    .filter((r) => (r.nextAction || r.notes) && r.availability !== 'closed' && r.availability !== 'frozen')
    .sort((a, b) => (b.operationalUpdatedAt ?? '').localeCompare(a.operationalUpdatedAt ?? '') || b.notionLastEditedAt.localeCompare(a.notionLastEditedAt) || a.pageId.localeCompare(b.pageId))
    .slice(0, 8)
    .map((r) => ({ pageId: r.pageId, title: r.title, company: r.company, collection: r.collection, text: (r.nextAction ?? r.notes ?? '').slice(0, 200), origin: r.nextAction ? 'Próxima ação' : 'Observações e próxima ação' }));
  return {
    mode: snap.mode, fetchedAt: snap.fetchedAt, complete: snap.complete,
    scope: 'Todos os registros carregados das fontes disponíveis, incluindo histórico, encerradas e bancos de talentos.',
    perCollection,
    totals: { records: rs.length, uniqueEstimate: snap.uniqueEstimate, uniqueUncertain: snap.uniqueUncertain, duplicateGroups: snap.duplicateGroups },
    availability: {
      open: count(rs, (r) => r.availability === 'open'),
      toVerify: count(rs, (r) => r.availability === 'to_verify'),
      frozen: count(rs, (r) => r.availability === 'frozen'),
      closed: count(rs, (r) => r.availability === 'closed'),
      unknown: count(rs, (r) => r.availability === 'unknown'),
    },
    // Candidaturas só existem em Front-end e Full Stack; Mobile/Sênior/Futuras não inflam "não informada".
    applications: {
      sentOrExisting: count(tracked, (r) => r.applicationStage === 'sent' || r.applicationStage === 'existing'),
      interview: count(tracked, (r) => r.applicationStage === 'interview'),
      incomplete: count(tracked, (r) => r.applicationStage === 'incomplete'),
      unknown: count(tracked, (r) => r.applicationStage === 'unknown'),
    },
    // Mesmo critério do atalho "Avaliar mapeadas" (/fullstack?analysis=mapped,__none__&avail=open,to_verify,__none__).
    toEvaluate: count(rs, (r) => r.collection === 'fullstack' && (r.analysisStage === 'mapped' || r.analysisStage === 'unknown') && ['open', 'to_verify', 'unknown'].includes(r.availability)),
    frontendShortcuts: {
      incomplete: count(rs, (r) => r.collection === 'frontend' && r.applicationStage === 'incomplete'),
      interview: count(rs, (r) => r.collection === 'frontend' && r.applicationStage === 'interview'),
    },
    talentBanks: count(rs, (r) => r.opportunityType === 'Banco de talentos'),
    withWarnings: count(rs, (r) => r.warnings.length > 0),
    nextActions,
  };
}
