import { api } from '@/lib/server/route';
import { getSnapshot } from '@/lib/server/jobs-service';
import { buildSummary } from '@/lib/server/summary';

export const dynamic = 'force-dynamic';
export const GET = api(async () => buildSummary(await getSnapshot()));
