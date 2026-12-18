import type { JobRecord } from './types';
import { fold } from './text';
import {
  ENVIOS, GRUPO_LABEL, NIVEIS, isEnvio, PENDING_GROUP_LABEL, RECORTE_BY_ID, isGrupo, isPendingGroup, isRecorteId, selectJobs,
  type Grupo, type Nivel, type PendingGroup, type RecorteId, type Selection,
} from './selectors';

export type View = 'pendencias' | 'enviadas' | 'encerradas' | 'vagas';

export interface JobFilters {
  q: string;
  recorte: RecorteId | null;
  nivel: Nivel | null;
  /** Valor bruto; interpretado conforme a visão (grupo de pendência em /pendencias, Grupo em /vagas). */
  grupo: string | null;
  depende: string | null;
  disp: string[]; etapa: string[]; fila: string[];
  contract: string[]; mode: string[]; level: string[]; tech: string[];
  dup: boolean; next: boolean; noresend: boolean;
  sort: 'updated' | 'company';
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
  const rec = get(p, 'recorte');
  const nivel = get(p, 'nivel');
  const grupo = (get(p, 'grupo') ?? '').trim();
  const depende = (get(p, 'depende') ?? '').trim();
  return {
    q: (get(p, 'q') ?? '').slice(0, 200),
    recorte: isRecorteId(rec) ? rec : null,
    nivel: nivel === 'pleno' || nivel === 'pleno-senior' || nivel === 'a-confirmar' ? nivel : null,
    grupo: grupo ? grupo.slice(0, 40) : null,
    depende: depende ? depende.slice(0, 40) : null,
    disp: list(p, 'disp'), etapa: list(p, 'etapa'), fila: list(p, 'fila'),
    contract: list(p, 'contract'), mode: list(p, 'mode'), level: list(p, 'level'), tech: list(p, 'tech'),
    dup: get(p, 'dup') === '1', next: get(p, 'next') === '1', noresend: get(p, 'noresend') === '1',
    sort: sort === 'company' ? 'company' : 'updated',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function serializeFilters(f: Partial<JobFilters>): URLSearchParams {
  const u = new URLSearchParams();
  if (f.q) u.set('q', f.q);
  if (f.recorte) u.set('recorte', f.recorte);
  if (f.nivel) u.set('nivel', f.nivel);
  if (f.grupo) u.set('grupo', f.grupo);
  if (f.depende) u.set('depende', f.depende);
  for (const k of ['disp', 'etapa', 'fila', 'contract', 'mode', 'level', 'tech'] as const) {
    const v = f[k]; if (v && v.length) u.set(k, v.join(','));
  }
  if (f.dup) u.set('dup', '1'); if (f.next) u.set('next', '1'); if (f.noresend) u.set('noresend', '1');
  if (f.sort && f.sort !== 'updated') u.set('sort', f.sort);
  if (f.page && f.page > 1) u.set('page', String(f.page));
  return u;
}

/** Seleção de domínio de cada visão — a mesma usada pelos contadores da Home. */
export function selectionFor(view: View, f: JobFilters): Selection {
  const base: Selection = { recorte: f.recorte, nivel: f.nivel, depende: f.depende };
  switch (view) {
    case 'pendencias':
      return { ...base, pendente: isPendingGroup(f.grupo) ? (f.grupo as PendingGroup) : f.grupo === 'bloqueadas' ? 'bloqueadas' : 'todas' };
    case 'enviadas': return { ...base, grupo: 'enviadas', envio: isEnvio(f.grupo) ? f.grupo : 'todas' };
    case 'encerradas': return { ...base, grupo: 'encerradas' };
    case 'vagas': return { ...base, grupo: isGrupo(f.grupo) ? (f.grupo as Grupo) : null };
  }
}

const matchOne = (selected: string[], value: string | null) => {
  if (!selected.length) return true;
  const v = value ? fold(value) : NONE;
  return selected.some((s) => (s === NONE ? v === NONE : fold(s) === v));
};

export function searchText(r: JobRecord): string {
  return fold([r.title, r.company, r.externalIdentifier, r.technologies.join(' ')].filter(Boolean).join(' '));
}

/** Aplica a seleção de domínio e depois os filtros finos. Retorna o total ANTES da paginação. */
export function applyView(records: JobRecord[], view: View, f: JobFilters): JobRecord[] {
  const q = fold(f.q);
  const out = selectJobs(records, selectionFor(view, f)).filter((r) => {
    if (q && !q.split(' ').every((t) => searchText(r).includes(t))) return false;
    if (!matchOne(f.disp, r.availability === 'unknown' ? null : r.availability)) return false;
    if (!matchOne(f.etapa, r.applicationStage === 'unknown' ? null : r.applicationStage)) return false;
    if (!matchOne(f.fila, r.queue)) return false;
    if (!matchOne(f.contract, r.contract)) return false;
    if (!matchOne(f.mode, r.workMode)) return false;
    if (!matchOne(f.level, r.seniority)) return false;
    if (f.tech.length && !f.tech.some((t) => r.technologies.some((x) => fold(x) === fold(t)))) return false;
    if (f.dup && r.duplicates.length === 0) return false;
    if (f.next && !(r.nextAction || r.notes || r.pendencyDetail)) return false;
    if (f.noresend && r.doNotResubmit !== true) return false;
    return true;
  });
  return sortRecords(out, f.sort);
}

export function sortRecords(rs: JobRecord[], sort: JobFilters['sort']): JobRecord[] {
  const byUpdated = (a: JobRecord, b: JobRecord) =>
    (b.operationalUpdatedAt ?? '').localeCompare(a.operationalUpdatedAt ?? '') ||
    b.notionLastEditedAt.localeCompare(a.notionLastEditedAt) ||
    a.pageId.localeCompare(b.pageId);
  const copy = [...rs];
  if (sort === 'company') return copy.sort((a, b) => fold(a.company ?? '~').localeCompare(fold(b.company ?? '~'), 'pt-BR') || byUpdated(a, b));
  return copy.sort(byUpdated);
}

export interface Facets { contract: string[]; mode: string[]; level: string[]; tech: string[]; fila: string[] }
export function buildFacets(records: JobRecord[]): Facets {
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return {
    contract: uniq(records.map((r) => r.contract)),
    mode: uniq(records.map((r) => r.workMode)),
    level: uniq(records.map((r) => r.seniority)),
    tech: uniq(records.flatMap((r) => r.technologies)),
    fila: uniq(records.map((r) => r.queue)),
  };
}

/** URL profunda para uma visão com parâmetros da seleção. */
export function viewHref(view: View | 'home', params: Partial<JobFilters> & { grupo?: string | null } = {}): string {
  const path = { home: '/', pendencias: '/pendencias', enviadas: '/enviadas', encerradas: '/encerradas', vagas: '/vagas' }[view];
  const qs = serializeFilters(params).toString();
  return qs ? `${path}?${qs}` : path;
}

const VIEW_TITLE: Record<View, string> = { pendencias: 'Pendências', enviadas: 'Enviadas', encerradas: 'Encerradas', vagas: 'Todas as vagas' };

/** Cabeçalho legível da lista, ex.: "Front-end React Pleno · Ainda não enviadas". */
export function viewHeading(view: View, f: JobFilters): string {
  const parts: string[] = [];
  if (f.recorte) parts.push(RECORTE_BY_ID[f.recorte].short);
  if (f.nivel) parts.push(NIVEIS.find((n) => n.id === f.nivel)!.label);
  let main = VIEW_TITLE[view];
  if (view === 'pendencias') {
    if (isPendingGroup(f.grupo)) main = PENDING_GROUP_LABEL[f.grupo as PendingGroup];
    else if (f.grupo === 'bloqueadas') main = 'Bloqueadas antes do envio';
    else main = 'Pendências';
  } else if (view === 'enviadas') {
    main = ENVIOS.find((e) => e.id === (isEnvio(f.grupo) ? f.grupo : 'todas'))!.label;
  } else if (view === 'vagas' && isGrupo(f.grupo)) main = GRUPO_LABEL[f.grupo as Grupo];
  if (f.depende) main += ` · depende de ${f.depende}`;
  return parts.length ? `${parts.join(' · ')} · ${main}` : main;
}
