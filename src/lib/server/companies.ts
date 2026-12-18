import { fold } from '../domain/text';
import { canBePending, isClosed, isCompanyWatch, isSent } from '../domain/selectors';
import type { JobRecord } from '../domain/types';

export interface CompanyRow {
  key: string;
  name: string;
  total: number;
  pending: number;
  sent: number;
  closed: number;
  frozen: number;
  talentBank: number;
  watch: boolean;
  lastChecked: string | null;
  lastVerified: string | null;
  jobs: { pageId: string; title: string; availability: JobRecord['availability']; stage: JobRecord['applicationStage'] }[];
}

/**
 * Agregação de registros existentes por empresa. Só agrupa nomes idênticos após normalização
 * (sem acento/caixa); equivalências entre nomes diferentes exigem confirmação humana e não são inferidas.
 */
export function buildCompanies(records: JobRecord[]): CompanyRow[] {
  const map = new Map<string, CompanyRow>();
  for (const r of records) {
    const name = r.company?.trim();
    if (!name) continue;
    const key = fold(name);
    const row = map.get(key) ?? { key, name, total: 0, pending: 0, sent: 0, closed: 0, frozen: 0, talentBank: 0, watch: false, lastChecked: null, lastVerified: null, jobs: [] };
    row.total++;
    if (canBePending(r)) row.pending++;
    if (isSent(r)) row.sent++;
    if (isClosed(r)) row.closed++;
    if (r.availability === 'frozen') row.frozen++;
    if (r.availability === 'talent_bank') row.talentBank++;
    if (isCompanyWatch(r)) row.watch = true;
    if (r.lastChecked && (!row.lastChecked || r.lastChecked > row.lastChecked)) row.lastChecked = r.lastChecked;
    if (r.availabilityVerifiedAt && (!row.lastVerified || r.availabilityVerifiedAt > row.lastVerified)) row.lastVerified = r.availabilityVerifiedAt;
    row.jobs.push({ pageId: r.pageId, title: r.title, availability: r.availability, stage: r.applicationStage });
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => Number(b.watch) - Number(a.watch) || a.name.localeCompare(b.name, 'pt-BR'));
}
