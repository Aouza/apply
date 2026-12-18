import 'server-only';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/options';
import { allowedGithubId, authProblems, demoAuthBypass } from './config';
import { ApiError } from './errors';
import { isAllowedUser } from './authorization';

export interface SessionUser { id: string; name: string | null }

/** Nega por padrão: sem configuração válida ou sem usuário permitido => erro. */
export async function requireUser(): Promise<SessionUser> {
  if (demoAuthBypass()) return { id: 'demo', name: 'Modo demonstração' };
  const problems = authProblems();
  if (problems.length) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Autenticação não configurada.', { problems });
  const session = await getServerSession(authOptions);
  const gh = (session as unknown as { githubId?: string } | null)?.githubId;
  if (!session || !isAllowedUser(gh, allowedGithubId())) throw new ApiError(401, 'UNAUTHENTICATED', 'Sessão necessária.');
  return { id: String(gh), name: session.user?.name ?? null };
}
