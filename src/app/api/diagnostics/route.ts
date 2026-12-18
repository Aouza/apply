import { api } from '@/lib/server/route';
import { diagnostics } from '@/lib/server/jobs-service';

export const dynamic = 'force-dynamic';
export const GET = api(async () => diagnostics());
