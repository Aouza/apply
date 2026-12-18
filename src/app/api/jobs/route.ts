import { api } from '@/lib/server/route';
import { getSnapshot } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';
import { applyView, buildFacets, PAGE_SIZE, parseFilters, type View } from '@/lib/domain/filters';

export const dynamic = 'force-dynamic';
const VIEWS: View[] = ['pendencias', 'enviadas', 'encerradas', 'vagas'];

export const GET = api(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const view = sp.get('view') as View | null;
  if (!view || !VIEWS.includes(view)) throw new ApiError(400, 'INVALID_VIEW', 'Visão inválida.');
  const snap = await getSnapshot();
  const meta = { mode: snap.mode, fetchedAt: snap.fetchedAt, sourceStatus: snap.source.status, sourceError: snap.source.error, sourceFetchedAt: snap.source.fetchedAt, complete: snap.complete };
  // Sem dados utilizáveis: erro explícito (nunca lista vazia com total 0).
  if (!snap.available) throw new ApiError(502, 'SOURCE_UNAVAILABLE', snap.source.error?.message ?? 'Não foi possível ler o Notion.', { meta });
  const filters = parseFilters(sp);
  const matched = applyView(snap.records, view, filters);
  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  return {
    items: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: matched.length, // total ANTES da paginação, mesmo seletor dos contadores da Home
    inventoryTotal: snap.records.length,
    page, pages, pageSize: PAGE_SIZE,
    facets: buildFacets(snap.records),
    meta,
  };
});
