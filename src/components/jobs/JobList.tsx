'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Building2, Filter, RefreshCw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { JobRecord } from '@/lib/domain/types';
import { parseFilters, serializeFilters, viewHeading, NONE, type Facets, type JobFilters, type View } from '@/lib/domain/filters';
import { ENVIOS, GRUPOS, NIVEIS, PENDING_GROUPS, RECORTE_BY_ID } from '@/lib/domain/selectors';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner, Empty, Skeleton } from '@/components/feedback/feedback';
import { FilterSheet } from '@/components/filters/FilterSheet';
import { btnGhost, btnPrimary, input } from '@/components/ui';
import { formatInstant } from '@/lib/domain/text';
import { JobCard } from './JobCard';
import { SyncButton } from '@/components/layout/SyncButton';

interface Resp {
  items: JobRecord[]; total: number; inventoryTotal: number; page: number; pages: number; facets: Facets;
  meta: { mode: string; fetchedAt: string; sourceStatus: string; sourceError: { message: string } | null; sourceFetchedAt: string | null; complete: boolean };
}

const chipLabel = (k: string, v: string) => (v === NONE ? `${k}: não informado` : `${k}: ${v}`);
const EMPTY_FACETS: Facets = { contract: [], mode: [], level: [], tech: [], fila: [] };

export function JobList({ view }: { view: View }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = useMemo(() => parseFilters(sp), [sp]);
  const [sheet, setSheet] = useState(false);
  const [q, setQ] = useState(filters.q);
  const [prevQ, setPrevQ] = useState(filters.q);
  if (prevQ !== filters.q) { setPrevQ(filters.q); setQ(filters.q); } // URL → campo (voltar/avançar do navegador)

  const push = (f: Partial<JobFilters>) => { const s = serializeFilters(f).toString(); router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false }); };

  // busca com debounce
  useEffect(() => {
    if (q === filters.q) return;
    const t = setTimeout(() => push({ ...filters, q, page: 1 }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const qs = serializeFilters(filters).toString();
  const query = useQuery({
    queryKey: ['jobs', view, qs],
    queryFn: () => fetchJson<Resp>(`/api/jobs?view=${view}${qs ? `&${qs}` : ''}`),
    placeholderData: (p) => p,
  });
  const data = query.data;
  const here = qs ? `${pathname}?${qs}` : pathname;

  const chips: { key: string; label: string; remove: () => void }[] = [];
  if (filters.recorte) chips.push({ key: 'recorte', label: `Perfil: ${RECORTE_BY_ID[filters.recorte].short}`, remove: () => push({ ...filters, recorte: null, nivel: null, page: 1 }) });
  if (filters.depende) chips.push({ key: 'depende', label: `Depende de: ${filters.depende}`, remove: () => push({ ...filters, depende: null, page: 1 }) });
  (['disp', 'etapa', 'fila', 'contract', 'mode', 'level', 'tech'] as const).forEach((k) =>
    filters[k].forEach((v) => chips.push({ key: `${k}:${v}`, label: chipLabel(({ disp: 'Disp.', etapa: 'Etapa', fila: 'Fila', contract: 'Contrato', mode: 'Modalidade', level: 'Senioridade', tech: 'Tech' })[k], v), remove: () => push({ ...filters, [k]: filters[k].filter((x) => x !== v), page: 1 }) })));
  if (filters.dup) chips.push({ key: 'dup', label: 'Possíveis duplicatas', remove: () => push({ ...filters, dup: false, page: 1 }) });
  if (filters.next) chips.push({ key: 'next', label: 'Com próxima ação', remove: () => push({ ...filters, next: false, page: 1 }) });
  if (filters.noresend) chips.push({ key: 'noresend', label: 'Não reenviar', remove: () => push({ ...filters, noresend: false, page: 1 }) });

  const heading = viewHeading(view, filters);
  const groupOptions = view === 'pendencias'
    ? [{ id: '', label: 'Todas' }, ...PENDING_GROUPS.map((g) => ({ id: g.id as string, label: g.label })), { id: 'bloqueadas', label: 'Bloqueadas' }]
    : view === 'enviadas' ? ENVIOS.map((e) => ({ id: e.id as string, label: e.label }))
    : view === 'vagas' ? [{ id: '', label: 'Todas' }, ...GRUPOS.filter((g) => g.id !== 'todas').map((g) => ({ id: g.id as string, label: g.label }))] : [];
  const showNivel = !!filters.recorte && !RECORTE_BY_ID[filters.recorte].broad;

  return (
    <section aria-labelledby="list-title" className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 id="list-title" className="text-xl font-bold">{heading}</h1>
          <p className="text-xs text-muted" aria-live="polite">
            {data ? `${data.total} de ${data.inventoryTotal} registros (histórico incluído)` : 'Carregando…'}
            {data?.meta.sourceFetchedAt ? ` · lido do Notion em ${formatInstant(data.meta.sourceFetchedAt)}` : ''}
          </p>
        </div>
        <SyncButton />
      </div>

      {view === 'encerradas' && <Link href="/empresas" className={`${btnGhost} w-full sm:w-auto`}><Building2 aria-hidden className="size-4" />Acompanhar empresas</Link>}

      <div role="search" className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="q" className="sr-only">Buscar por cargo, empresa, código ou stack</label>
          <input id="q" type="search" inputMode="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cargo, empresa, código ou stack" className={input} />
        </div>
        <button type="button" className={btnPrimary} onClick={() => setSheet(true)}><Filter aria-hidden className="size-4" />Filtros{chips.length ? ` (${chips.length})` : ''}</button>
      </div>

      {groupOptions.length > 0 && (
        <div role="group" aria-label="Grupo" className="flex flex-wrap items-center gap-2">
          {groupOptions.map((c) => {
            const on = (filters.grupo ?? (view === 'enviadas' ? 'todas' : '')) === c.id;
            return <button key={c.id || 'all'} type="button" aria-pressed={on} onClick={() => push({ ...filters, grupo: c.id || null, page: 1 })} className={`${btnGhost} ${on ? 'border-accent bg-indigo-50' : ''}`}>{c.label}</button>;
          })}
        </div>
      )}
      {view === 'pendencias' && (
        <button type="button" aria-pressed={filters.depende === 'Alison'} onClick={() => push({ ...filters, depende: filters.depende === 'Alison' ? null : 'Alison', page: 1 })} className={`${btnGhost} ${filters.depende === 'Alison' ? 'border-accent bg-indigo-50' : ''}`}>Precisa de mim</button>
      )}
      {showNivel && (
        <div role="group" aria-label="Nível" className="flex flex-wrap items-center gap-2">
          {NIVEIS.map((n) => {
            const on = filters.nivel === n.id;
            return <button key={n.id} type="button" aria-pressed={on} onClick={() => push({ ...filters, nivel: on ? null : n.id, page: 1 })} className={`${btnGhost} ${on ? 'border-accent bg-indigo-50' : ''}`}>{n.label}</button>;
          })}
        </div>
      )}
      {filters.recorte && <p className="text-sm"><Link className="text-accent underline" href={`/vagas?recorte=${filters.recorte}&grupo=todas`}>Ver histórico completo deste perfil →</Link></p>}

      <div className="flex items-center justify-end">
        <label className="flex items-center gap-2 text-sm">Ordenar
          <select className="min-h-11 rounded-lg border border-slate-400 bg-white px-2" value={filters.sort} onChange={(e) => push({ ...filters, sort: e.target.value as JobFilters['sort'], page: 1 })}>
            <option value="updated">Atualização recente</option>
            <option value="company">Empresa A–Z</option>
          </select>
        </label>
      </div>

      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Filtros ativos">
          {chips.map((c) => (
            <li key={c.key}><button type="button" onClick={c.remove} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-accent bg-indigo-50 px-3 text-sm">{c.label}<X aria-hidden className="size-3.5" /><span className="sr-only">remover filtro</span></button></li>
          ))}
        </ul>
      )}

      {data?.meta.sourceStatus === 'stale' && <Banner title="Dados desatualizados">Não foi possível atualizar agora. Exibindo a última leitura completa ({formatInstant(data.meta.sourceFetchedAt)}). {data.meta.sourceError?.message}</Banner>}
      {data?.meta.mode === 'demo' && <Banner tone="info" title="Modo demonstração">Dados fictícios; nada é gravado no Notion real.</Banner>}

      {query.isLoading && <Skeleton />}
      {query.error && (
        <Banner tone="error" title="Não foi possível carregar a lista" action={<button className={btnGhost} onClick={() => query.refetch()}><RefreshCw aria-hidden className="size-4" />Tentar de novo</button>}>
          {(query.error as ApiClientError).message} Isso <strong>não</strong> significa zero vagas.
        </Banner>
      )}
      {data && data.items.length === 0 && (
        data.inventoryTotal === 0 ? <Empty title="A base não retornou registros">Confira a conexão em Configurações.</Empty>
          : <Empty title="Nenhum registro neste recorte">Ajuste a busca ou <button className="underline" onClick={() => router.replace(pathname)}>limpe os filtros</button>.</Empty>
      )}

      <div className="space-y-3" aria-live="polite">{data?.items.map((j) => <JobCard key={j.pageId} job={j} backTo={here} />)}</div>

      {data && data.pages > 1 && (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-2 pt-2">
          <button className={btnGhost} disabled={data.page <= 1} onClick={() => push({ ...filters, page: data.page - 1 })}>Anterior</button>
          <span className="text-sm">Página {data.page} de {data.pages}</span>
          <button className={btnGhost} disabled={data.page >= data.pages} onClick={() => push({ ...filters, page: data.page + 1 })}>Próxima</button>
        </nav>
      )}

      <FilterSheet key={String(sheet) + qs} open={sheet} onClose={() => setSheet(false)} filters={filters} facets={data?.facets ?? EMPTY_FACETS} onApply={(f) => { setSheet(false); push({ ...f, q }); }} />
    </section>
  );
}
