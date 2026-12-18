import type { JobRecord } from './types';
import { fold } from './text';

export interface JobFilters {
  q: string;
  avail: string[]; stage: string[]; analysis: string[];
  contract: string[]; mode: string[]; level: string[]; tech: string[]; priority: string[];
  dup: boolean; next: boolean; noresend: boolean;
  sort: 'updated' | 'company' | 'priority';
  page: number;
}
export const PAGE_SIZE = 25;
export const NONE = '__none__'; // valor de filtro para "Não informado"

type P = URLSearchParams | Record<string, string | string[] | undefined>;
const get = (p: P, k: string): string | undefined => {
  if (p instanceof URLSearchParams) return p.get(k) ?? undefined;
  const v = p[k]; return Array.isArray(v) ? v[0] : v;
};
const list = (p: P, k: string) => (get(p, k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export function parseFilters(p: P): JobFilters {
  const sort = get(p, 'sort');
  const page = Number.parseInt(get(p, 'page') ?? '1', 10);
  return {
    q: (get(p, 'q') ?? '').slice(0, 200),
    avail: list(p, 'avail'), stage: list(p, 'stage'), analysis: list(p, 'analysis'),
    contract: list(p, 'contract'), mode: list(p, 'mode'), level: list(p, 'level'),
    tech: list(p, 'tech'), priority: list(p, 'priority'),
    dup: get(p, 'dup') === '1', next: get(p, 'next') === '1', noresend: get(p, 'noresend') === '1',
    sort: sort === 'company' || sort === 'priority' ? sort : 'updated',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function serializeFilters(f: Partial<JobFilters>): URLSearchParams {
  const u = new URLSearchParams();
  if (f.q) u.set('q', f.q);
  for (const k of ['avail', 'stage', 'analysis', 'contract', 'mode', 'level', 'tech', 'priority'] as const) {
    const v = f[k]; if (v && v.length) u.set(k, v.join(','));
  }
  if (f.dup) u.set('dup', '1'); if (f.next) u.set('next', '1'); if (f.noresend) u.set('noresend', '1');
  if (f.sort && f.sort !== 'updated') u.set('sort', f.sort);
  if (f.page && f.page > 1) u.set('page', String(f.page));
  return u;
}

const matchOne = (selected: string[], value: string | null) => {
  if (!selected.length) return true;
  const v = value && value !== 'unknown' ? fold(value) : NONE;
  return selected.some((s) => (s === NONE ? v === NONE : fold(s) === v));
};

export function searchText(r: JobRecord): string {
  return fold([r.title, r.company, r.externalIdentifier, r.technologies.join(' ')].filter(Boolean).join(' '));
}

export function applyFilters(records: JobRecord[], f: JobFilters): JobRecord[] {
  const q = fold(f.q);
  const out = records.filter((r) => {
    if (q && !q.split(' ').every((t) => searchText(r).includes(t))) return false;
    if (!matchOne(f.avail, r.availability === 'unknown' ? null : r.availability)) return false;
    if (!matchOne(f.stage, r.applicationStage === 'unknown' ? null : r.applicationStage)) return false;
    if (!matchOne(f.analysis, r.analysisStage === 'unknown' ? null : r.analysisStage)) return false;
    if (!matchOne(f.contract, r.contract)) return false;
    if (!matchOne(f.mode, r.workMode)) return false;
    if (!matchOne(f.level, r.seniority)) return false;
    if (!matchOne(f.priority, r.priority)) return false;
    if (f.tech.length && !f.tech.some((t) => r.technologies.some((x) => fold(x) === fold(t)))) return false;
    if (f.dup && r.duplicates.length === 0) return false;
    if (f.next && !(r.nextAction || r.notes)) return false;
    if (f.noresend && r.doNotResubmit !== true) return false;
    return true;
  });
  return sortRecords(out, f.sort);
}

const PRIORITY_RANK: Record<string, number> = { alta: 0, media: 1, baixa: 2 };

export function sortRecords(rs: JobRecord[], sort: JobFilters['sort']): JobRecord[] {
  const byUpdated = (a: JobRecord, b: JobRecord) =>
    (b.operationalUpdatedAt ?? '').localeCompare(a.operationalUpdatedAt ?? '') ||
    b.notionLastEditedAt.localeCompare(a.notionLastEditedAt) ||
    a.pageId.localeCompare(b.pageId);
  const copy = [...rs];
  if (sort === 'company') return copy.sort((a, b) => fold(a.company ?? '~').localeCompare(fold(b.company ?? '~'), 'pt-BR') || byUpdated(a, b));
  if (sort === 'priority') {
    const rank = (r: JobRecord) => PRIORITY_RANK[fold(r.priority)] ?? 9;
    return copy.sort((a, b) => rank(a) - rank(b) || byUpdated(a, b));
  }
  return copy.sort(byUpdated);
}

export interface Facets {
  contract: string[]; mode: string[]; level: string[]; tech: string[]; priority: string[];
}
export function buildFacets(records: JobRecord[]): Facets {
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return {
    contract: uniq(records.map((r) => r.contract)),
    mode: uniq(records.map((r) => r.workMode)),
    level: uniq(records.map((r) => r.seniority)),
    tech: uniq(records.flatMap((r) => r.technologies)),
    priority: uniq(records.map((r) => r.priority)),
  };
}
