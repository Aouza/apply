import { NextResponse, type NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

const PUBLIC = [/^\/login$/, /^\/offline\.html$/, /^\/sw\.js$/, /^\/manifest\.webmanifest$/, /^\/icons\//, /^\/api\/auth\//];

/** Primeira barreira (negar por padrão). Cada rota/página reautoriza no servidor. */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  const demoBypass = process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
  if (demoBypass) return NextResponse.next();

  const secret = process.env.AUTH_SECRET;
  const allowed = (process.env.ALLOWED_GITHUB_USER_ID ?? '').trim();
  const token = secret && allowed ? await getToken({ req, secret, secureCookie: process.env.NODE_ENV === 'production', cookieName: process.env.NODE_ENV === 'production' ? '__Secure-next-auth.session-token' : 'next-auth.session-token' }) : null;
  if (token && String(token.githubId ?? '') === allowed) return NextResponse.next();

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sessão necessária.' } }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
