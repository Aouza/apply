import { z } from 'zod';
import { api } from '@/lib/server/route';
import { archiveJob } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';

export const dynamic = 'force-dynamic';

const schema = z.object({
  expectedLastEditedTime: z.string().min(10).max(40),
  action: z.enum(['archive', 'reactivate']),
}).strict();

export const POST = api<{ pageId: string }>(async ({ req, params }) => {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Informe a ação (archive ou reactivate) e a versão do registro.');
  return archiveJob(params.pageId, parsed.data.expectedLastEditedTime, parsed.data.action);
}, { mutate: true });
