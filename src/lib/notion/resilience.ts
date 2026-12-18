/** Fila conservadora + retries limitados. Sem dependência de servidor: testável isoladamente. */
export type ErrorKind = 'rate_limited' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'timeout' | 'unavailable' | 'validation' | 'unknown';
export interface ClassifiedError { kind: ErrorKind; status?: number; retryAfterMs?: number; retryable: boolean; message: string }

type ErrLike = { status?: number; code?: string; message?: string; headers?: Headers | Record<string, string> };

function retryAfter(e: ErrLike): number | undefined {
  const h = e.headers;
  const v = h ? (typeof (h as Headers).get === 'function' ? (h as Headers).get('retry-after') : (h as Record<string, string>)['retry-after']) : null;
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(n, 120) * 1000 : undefined;
}

export function classifyError(err: unknown): ClassifiedError {
  const e = (err ?? {}) as ErrLike;
  const status = e.status;
  const code = e.code ?? '';
  const message = e.message ?? 'Erro desconhecido';
  if (status === 429 || code === 'rate_limited') return { kind: 'rate_limited', status, retryAfterMs: retryAfter(e), retryable: true, message };
  if (status === 401 || code === 'unauthorized') return { kind: 'unauthorized', status, retryable: false, message };
  if (status === 403 || code === 'restricted_resource') return { kind: 'forbidden', status, retryable: false, message };
  if (status === 404 || code === 'object_not_found') return { kind: 'not_found', status, retryable: false, message };
  if (status === 409 || code === 'conflict_error') return { kind: 'conflict', status, retryable: true, retryAfterMs: retryAfter(e), message };
  if (status === 400 || code === 'validation_error') return { kind: 'validation', status, retryable: false, message };
  if (code === 'notionhq_client_request_timeout' || /timeout|ETIMEDOUT|ECONNRESET|aborted/i.test(`${code} ${message}`)) return { kind: 'timeout', retryable: true, message };
  if ((status && status >= 500) || status === 529 || /fetch failed|ENOTFOUND|ECONNREFUSED/i.test(message)) return { kind: 'unavailable', status, retryable: true, retryAfterMs: retryAfter(e), message };
  return { kind: 'unknown', status, retryable: false, message };
}

export interface RetryOptions { attempts?: number; baseMs?: number; sleep?: (ms: number) => Promise<void> }
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Apenas para LEITURAS. Erros de autenticação/permissão nunca entram em retry. */
export async function withRetry<T>(fn: () => Promise<T>, o: RetryOptions = {}): Promise<T> {
  const attempts = o.attempts ?? 3;
  const sleep = o.sleep ?? realSleep;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (err) {
      last = err;
      const c = classifyError(err);
      if (!c.retryable || c.kind === 'conflict' || i === attempts - 1) throw err;
      await sleep(c.retryAfterMs ?? (o.baseMs ?? 500) * 2 ** i);
    }
  }
  throw last;
}

export function createLimiter(opts: { concurrency?: number; minIntervalMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {
  const concurrency = opts.concurrency ?? 2;
  const minInterval = opts.minIntervalMs ?? 350;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? realSleep;
  let active = 0;
  let lastStart = 0;
  const waiting: (() => void)[] = [];
  const next = () => { if (active < concurrency) waiting.shift()?.(); };
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= concurrency) await new Promise<void>((r) => waiting.push(r));
    active++;
    try {
      const wait = lastStart + minInterval - now();
      lastStart = Math.max(now(), lastStart + minInterval);
      if (wait > 0) await sleep(wait);
      return await fn();
    } finally { active--; next(); }
  };
}
