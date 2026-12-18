import { api } from '@/lib/server/route';
import { getSnapshot } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';
import { buildCompanies } from '@/lib/server/companies';

export const dynamic = 'force-dynamic';
export const GET = api(async () => {
  const snap = await getSnapshot();
  if (!snap.available) throw new ApiError(502, 'SOURCE_UNAVAILABLE', snap.source.error?.message ?? 'Não foi possível ler o Notion.');
  return { fetchedAt: snap.fetchedAt, complete: snap.complete, sourceStatus: snap.source.status, companies: buildCompanies(snap.records) };
});
