import { z } from 'zod';
import { api } from '@/lib/server/route';
import { registerApplication } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';

export const dynamic = 'force-dynamic';

const schema = z.object({
  expectedLastEditedTime: z.string().min(10).max(40),
  appliedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  confirmed: z.literal(true),
  confirmationNote: z.string().min(3).max(2000),
  correctExisting: z.boolean().optional(),
  acknowledgeDoNotResubmit: z.boolean().optional(),
}).strict();

export const POST = api<{ pageId: string }>(async ({ req, params }) => {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, 'INVALID_BODY', 'Confirme o envio, informe a data e a anotação de confirmação.', { issues: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message) });
  return registerApplication(params.pageId, parsed.data);
}, { mutate: true });
