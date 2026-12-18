import { api } from '@/lib/server/route';
import { syncNow } from '@/lib/server/jobs-service';

export const dynamic = 'force-dynamic';
export const POST = api(async () => {
  const s = await syncNow();
  return { fetchedAt: s.fetchedAt, complete: s.complete, status: s.source.status };
}, { mutate: true });
