import { api } from '@/lib/server/route';
import { getSnapshot } from '@/lib/server/jobs-service';
import { COLLECTIONS, type CollectionKey } from '@/lib/domain/types';
import { ApiError } from '@/lib/server/errors';
import { applyFilters, buildFacets, PAGE_SIZE, parseFilters } from '@/lib/domain/filters';

export const dynamic = 'force-dynamic';

export const GET = api(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const collection = sp.get('collection') as CollectionKey | null;
  if (!collection || !COLLECTIONS.includes(collection)) throw new ApiError(400, 'INVALID_COLLECTION', 'Coleção inválida.');
  const snap = await getSnapshot();
  const src = snap.sources[collection];
  const filters = parseFilters(sp);
  const unavailable = src.status === 'error' || src.status === 'unconfigured';
  const all = unavailable ? [] : src.records;
  const matched = applyFilters(all, filters);
  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  return {
    items: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: matched.length,
    collectionTotal: unavailable ? null : all.length,
    page, pages, pageSize: PAGE_SIZE,
    facets: buildFacets(all),
    meta: {
      mode: snap.mode, fetchedAt: snap.fetchedAt, sourceStatus: src.status, sourceError: src.error,
      sourceFetchedAt: src.fetchedAt, complete: snap.complete,
      otherSources: Object.fromEntries(COLLECTIONS.map((c) => [c, snap.sources[c].status])),
    },
  };
});
