import { api } from '@/lib/server/route';
import { syncNow } from '@/lib/server/jobs-service';

export const dynamic = 'force-dynamic';
export const POST = api(async () => {
  const s = await syncNow();
  return { fetchedAt: s.fetchedAt, complete: s.complete, sources: Object.fromEntries(Object.entries(s.sources).map(([k, v]) => [k, v.status])) };
}, { mutate: true });
