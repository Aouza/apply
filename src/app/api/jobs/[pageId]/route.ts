import { z } from 'zod';
import { api } from '@/lib/server/route';
import { getJobDetail, patchJob } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';
import { patchChangesSchema } from '@/lib/notion/write-mapping';

export const dynamic = 'force-dynamic';
type P = { pageId: string };

export const GET = api<P>(async ({ params }) => getJobDetail(params.pageId));

const bodySchema = z.object({ expectedLastEditedTime: z.string().min(10).max(40), changes: patchChangesSchema }).strict();

export const PATCH = api<P>(async ({ req, params }) => {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Corpo inválido.', { issues: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message) });
  return patchJob(params.pageId, parsed.data.expectedLastEditedTime, parsed.data.changes);
}, { mutate: true });
