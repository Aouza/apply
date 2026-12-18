import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { requireUser, type SessionUser } from './auth-session';
import { appUrl } from './config';
import { ApiError } from './errors';
import { isSameOrigin } from './authorization';
import { mapErr } from './jobs-service';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

type Ctx<P> = { params: Promise<P> };

/** Toda rota: autentica no servidor, valida origem nas mutações e mapeia erros sem vazar detalhes. */
export function api<P = Record<string, never>>(
  fn: (a: { req: NextRequest; user: SessionUser; params: P }) => Promise<unknown>,
  opts: { mutate?: boolean } = {},
) {
  return async (req: NextRequest, ctx?: Ctx<P>) => {
    try {
      const user = await requireUser();
      if (opts.mutate) {
        if (!isSameOrigin(req.headers.get('origin'), req.headers.get('host'), appUrl())) throw new ApiError(403, 'BAD_ORIGIN', 'Origem não permitida.');
        if (!(req.headers.get('content-type') ?? '').includes('application/json')) throw new ApiError(415, 'BAD_CONTENT_TYPE', 'Use application/json.');
      }
      const params = (ctx ? await ctx.params : {}) as P;
      const out = await fn({ req, user, params });
      return json(out);
    } catch (e) {
      const err = e instanceof ApiError ? e : mapErr(e);
      const headers: Record<string, string> = {};
      const ra = err.extra?.retryAfterMs;
      if (typeof ra === 'number') headers['Retry-After'] = String(Math.ceil(ra / 1000));
      console.error(`[api] ${req.method} ${new URL(req.url).pathname} -> ${err.status} ${err.code}`); // sem corpo/segredos
      return json({ error: { code: err.code, message: err.message, ...(err.extra ?? {}) } }, err.status, headers);
    }
  };
}
