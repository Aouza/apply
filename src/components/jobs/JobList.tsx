'use client';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Filter, RefreshCw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { COLLECTION_LABEL, tracksApplication, type CollectionKey, type JobRecord } from '@/lib/domain/types';
import { parseFilters, serializeFilters, NONE, type Facets, type JobFilters } from '@/lib/domain/filters';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner, Empty, Skeleton } from '@/components/feedback/feedback';
import { FilterSheet } from '@/components/filters/FilterSheet';
import { btnGhost, btnPrimary, input } from '@/components/ui';
import { formatInstant } from '@/lib/domain/text';
import { JobCard } from './JobCard';
import { SyncButton } from '@/components/layout/SyncButton';

interface Resp {
  items: JobRecord[]; total: number; collectionTotal: number | null; page: number; pages: number; facets: Facets;
  meta: { mode: string; fetchedAt: string; sourceStatus: string; sourceError: { message: string } | null; sourceFetchedAt: string | null; complete: boolean };
}

const QUICK: { label: string; avail: string[] }[] = [
  { label: 'Todas', avail: [] },
  { label: 'Abertas', avail: ['open'] },
  { label: 'A verificar', avail: ['to_verify', NONE] },
];

const chipLabel = (k: string, v: string) => (v === NONE ? `${k}: não informado` : `${k}: ${v}`);

export function JobList({ collection }: { collection: CollectionKey }) {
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
    queryKey: ['jobs', collection, qs],
    queryFn: () => fetchJson<Resp>(`/api/jobs?collection=${collection}${qs ? `&${qs}` : ''}`),
    placeholderData: (p) => p,
  });
  const data = query.data;
  const here = qs ? `${pathname}?${qs}` : pathname;

  const chips: { key: string; label: string; remove: () => void }[] = [];
  (['avail', 'stage', 'analysis', 'contract', 'mode', 'level', 'tech', 'priority'] as const).forEach((k) =>
    filters[k].forEach((v) => chips.push({ key: `${k}:${v}`, label: chipLabel(({ avail: 'Disp.', stage: 'Etapa', analysis: 'Análise', contract: 'Contrato', mode: 'Modalidade', level: 'Nível', tech: 'Tech', priority: 'Prioridade' })[k], v), remove: () => push({ ...filters, [k]: filters[k].filter((x) => x !== v), page: 1 }) })));
  if (filters.dup) chips.push({ key: 'dup', label: 'Possíveis duplicatas', remove: () => push({ ...filters, dup: false, page: 1 }) });
  if (filters.next) chips.push({ key: 'next', label: 'Com próxima ação', remove: () => push({ ...filters, next: false, page: 1 }) });
  if (filters.noresend) chips.push({ key: 'noresend', label: 'Não reenviar', remove: () => push({ ...filters, noresend: false, page: 1 }) });

  const quickActive = (a: string[]) => a.length === filters.avail.length && a.every((x) => filters.avail.includes(x));

  return (
    <section aria-labelledby="list-title" className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 id="list-title" className="text-xl font-bold">{COLLECTION_LABEL[collection]}</h1>
          <p className="text-xs text-muted">{data ? `${data.total} de ${data.collectionTotal ?? '—'} registros (histórico incluído)` : 'Carregando…'}{data?.meta.sourceFetchedAt ? ` · atualizado ${formatInstant(data.meta.sourceFetchedAt)}` : ''}</p>
        </div>
        <SyncButton />
      </div>

      <div role="search" className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="q" className="sr-only">Buscar por cargo, empresa, código ou stack</label>
          <input id="q" type="search" inputMode="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cargo, empresa, código ou stack" className={input} />
        </div>
        <button type="button" className={btnPrimary} onClick={() => setSheet(true)}><Filter aria-hidden className="size-4" />Filtros{chips.length ? ` (${chips.length})` : ''}</button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {QUICK.map((c) => (
          <button key={c.label} type="button" aria-pressed={quickActive(c.avail)} onClick={() => push({ ...filters, avail: c.avail, page: 1 })}
            className={`${btnGhost} ${quickActive(c.avail) ? 'border-accent bg-indigo-50' : ''}`}>{c.label}</button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm">Ordenar
          <select className="min-h-11 rounded-lg border border-slate-400 bg-white px-2" value={filters.sort} onChange={(e) => push({ ...filters, sort: e.target.value as JobFilters['sort'], page: 1 })}>
            <option value="updated">Atualização recente</option>
            <option value="company">Empresa A–Z</option>
            <option value="priority">Prioridade</option>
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

      {data?.meta.sourceStatus === 'stale' && <Banner title="Dados desatualizados">Não foi possível atualizar esta fonte agora. Exibindo a última leitura completa ({formatInstant(data.meta.sourceFetchedAt)}). {data.meta.sourceError?.message}</Banner>}
      {data && !data.meta.complete && data.meta.sourceStatus === 'ok' && <Banner tone="info" title="Leitura parcial">Outra fonte está indisponível; os contadores globais podem estar incompletos.</Banner>}
      {data?.meta.mode === 'demo' && <Banner tone="info" title="Modo demonstração">Dados fictícios; nada é gravado no Notion real.</Banner>}

      {query.isLoading && <Skeleton />}
      {query.error && !data && (
        <Banner tone="error" title="Não foi possível carregar" action={<button className={btnGhost} onClick={() => query.refetch()}><RefreshCw aria-hidden className="size-4" />Tentar de novo</button>}>
          {(query.error as ApiClientError).message}
        </Banner>
      )}
      {data?.meta.sourceStatus === 'error' || data?.meta.sourceStatus === 'unconfigured' ? (
        <Banner tone="error" title="Fonte indisponível">Esta coleção não pôde ser lida ({data.meta.sourceError?.message ?? 'não configurada'}). Isso <strong>não</strong> significa zero vagas.</Banner>
      ) : data && data.items.length === 0 ? (
        data.collectionTotal === 0 ? <Empty title="Nenhum registro nesta coleção" /> : <Empty title="Nenhum resultado para os filtros">Ajuste a busca ou <button className="underline" onClick={() => router.replace(pathname)}>limpe os filtros</button>.</Empty>
      ) : null}

      <div className="space-y-3" aria-live="polite">{data?.items.map((j) => <JobCard key={j.pageId} job={j} backTo={here} />)}</div>

      {data && data.pages > 1 && (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-2 pt-2">
          <button className={btnGhost} disabled={data.page <= 1} onClick={() => push({ ...filters, page: data.page - 1 })}>Anterior</button>
          <span className="text-sm">Página {data.page} de {data.pages}</span>
          <button className={btnGhost} disabled={data.page >= data.pages} onClick={() => push({ ...filters, page: data.page + 1 })}>Próxima</button>
        </nav>
      )}

      <FilterSheet key={String(sheet) + qs} open={sheet} onClose={() => setSheet(false)} filters={filters} facets={data?.facets ?? { contract: [], mode: [], level: [], tech: [], priority: [] }} future={!tracksApplication(collection)} onApply={(f) => { setSheet(false); push({ ...f, q }); }} />
    </section>
  );
}
