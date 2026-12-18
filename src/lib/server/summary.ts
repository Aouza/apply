import { followUp } from '../domain/followup';
import { fold } from '../domain/text';
import {
  PENDING_GROUPS, PROFILE_RECORTES, canBePending, isCompanyWatch, selectJobs,
  type PendingGroup, type RecorteId,
} from '../domain/selectors';
import type { JobRecord } from '../domain/types';
import type { Snapshot } from './jobs-service';

const n = (rs: JobRecord[], sel: Parameters<typeof selectJobs>[1]) => selectJobs(rs, sel).length;
const unknownWord = (v: string | null) => ['', 'a confirmar'].includes(fold(v));

/**
 * Resumo da Home. Cada número usa `selectJobs`, o mesmo seletor das listas (/pendencias, /vagas...),
 * sobre o mesmo snapshot — contador e lista nunca divergem. Sem dados utilizáveis: counts = null (nunca zero).
 */
export function buildSummary(snap: Snapshot) {
  const s = snap.source;
  const head = {
    mode: snap.mode, fetchedAt: snap.fetchedAt, complete: snap.complete, available: snap.available,
    source: { status: s.status, error: s.error, fetchedAt: s.fetchedAt },
    classificationMissing: s.classificationMissing,
    scope: 'Histórico completo da base central: inclui enviadas, encerradas, bancos e descartadas.',
  };
  if (!snap.available) return { ...head, counts: null };
  const rs = snap.records;
  const missing = new Set(s.classificationMissing);
  const missingFor = (req: string[]) => req.filter((r) => missing.has(r));

  const pendingGroups = PENDING_GROUPS.map((g) => ({ id: g.id as PendingGroup, label: g.label, hint: g.hint, count: n(rs, { pendente: g.id }) }));
  const profiles = PROFILE_RECORTES.map((rc) => {
    const gaps = missingFor(rc.requires);
    if (gaps.length) return { id: rc.id as RecorteId, label: rc.label, short: rc.short, available: false as const, missingFields: gaps };
    const sel = (grupo: Parameters<typeof selectJobs>[1]['grupo']) => n(rs, { recorte: rc.id, grupo });
    return {
      id: rc.id as RecorteId, label: rc.label, short: rc.short, available: true as const,
      notSent: sel('nao-enviadas'), blocked: sel('bloqueadas'), sent: sel('enviadas'), closed: sel('encerradas'),
      sendToConfirm: sel('confirmar-envio'), historyToReview: sel('revisar-historico'),
      confirmed: n(rs, { recorte: rc.id }), toClassify: sel('classificar'),
    };
  });

  const avail = (a: JobRecord['availability']) => rs.filter((r) => r.availability === a).length;
  const field = (name: string, get: (r: JobRecord) => string | null) => (missing.has(name) ? null : rs.filter((r) => unknownWord(get(r))).length);

  return {
    ...head,
    counts: {
      pending: {
        total: rs.filter(canBePending).length,
        groups: pendingGroups,
        blocked: n(rs, { pendente: 'bloqueadas' }),
        needsAlison: n(rs, { pendente: 'todas', depende: 'Alison' }),
      },
      profiles,
      shortcuts: {
        sent: {
          recent: n(rs, { grupo: 'enviadas', envio: 'recentes' }),
          noResponse: n(rs, { grupo: 'enviadas', envio: 'sem-retorno' }),
          archived: rs.length > 0 && rs.every((r) => r.archived === null) ? null : n(rs, { grupo: 'enviadas', envio: 'arquivadas' }),
          all: n(rs, { grupo: 'enviadas', envio: 'todas' }),
          dateMissing: rs.filter((r) => followUp(r).state === 'date_missing').length,
        },
        closed: n(rs, { grupo: 'encerradas' }),
        companyWatch: rs.filter(isCompanyWatch).length,
        discarded: n(rs, { grupo: 'descartadas' }),
      },
      inventory: {
        records: rs.length,
        uniqueEstimate: snap.uniqueEstimate, uniqueUncertain: snap.uniqueUncertain, duplicateGroups: snap.duplicateGroups,
        availability: { open: avail('open'), toVerify: avail('to_verify'), closed: avail('closed'), frozen: avail('frozen'), talentBank: avail('talent_bank'), unknown: avail('unknown') },
      },
      classification: {
        reactWebToClassify: field('reactWeb', (r) => r.reactWeb),
        webToClassify: field('webRole', (r) => r.webRole),
        mobileToClassify: field('mobileRole', (r) => r.mobileRole),
        withWarnings: rs.filter((r) => r.warnings.length > 0).length,
      },
    },
  };
}
export type Summary = ReturnType<typeof buildSummary>;
