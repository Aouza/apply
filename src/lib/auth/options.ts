import type { NextAuthOptions } from 'next-auth';
import GitHubProvider from 'next-auth/providers/github';
import { isAllowedUser } from '../server/authorization';

// next-auth v4 lê NEXTAUTH_URL; derivamos de APP_URL para manter uma só variável documentada.
if (!process.env.NEXTAUTH_URL && process.env.APP_URL) process.env.NEXTAUTH_URL = process.env.APP_URL;

const allowed = () => (process.env.ALLOWED_GITHUB_USER_ID ?? '').trim() || null;

export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 7 },
  providers: [
    GitHubProvider({
      clientId: process.env.AUTH_GITHUB_ID ?? 'unset',
      clientSecret: process.env.AUTH_GITHUB_SECRET ?? 'unset',
    }),
  ],
  pages: { signIn: '/login', error: '/login' },
  callbacks: {
    // ID numérico imutável — nunca nome, login ou e-mail.
    async signIn({ account, profile }) {
      const id = (profile as { id?: number | string } | undefined)?.id ?? account?.providerAccountId;
      return isAllowedUser(id, allowed());
    },
    async jwt({ token, account, profile }) {
      if (account) token.githubId = String((profile as { id?: number | string } | undefined)?.id ?? account.providerAccountId);
      return token;
    },
    async session({ session, token }) {
      (session as unknown as { githubId?: string }).githubId = token.githubId as string | undefined;
      return session;
    },
    // Redirects limitados à própria aplicação.
    async redirect({ url, baseUrl }) {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      try { if (new URL(url).origin === baseUrl) return url; } catch { /* ignora */ }
      return baseUrl;
    },
  },
  cookies: {
    sessionToken: {
      name: process.env.NODE_ENV === 'production' ? '__Secure-next-auth.session-token' : 'next-auth.session-token',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' },
    },
  },
};
