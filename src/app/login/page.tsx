import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { allowedGithubId, authProblems, dataProblems, demoAuthBypass } from '@/lib/server/config';
import { isAllowedUser } from '@/lib/server/authorization';
import { LoginButton } from './LoginButton';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (demoAuthBypass()) redirect('/');
  const { error } = await searchParams;
  const problems = authProblems();
  if (!problems.length) {
    const s = await getServerSession(authOptions);
    if (s && isAllowedUser((s as unknown as { githubId?: string }).githubId, allowedGithubId())) redirect('/');
  }
  const data = dataProblems();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Painel de Vagas</h1>
      <p className="text-sm text-muted">Acesso privado. Apenas a conta autorizada pode entrar.</p>
      {problems.length > 0 ? (
        <div role="alert" className="rounded-lg border border-red-400 bg-red-50 p-3 text-sm text-red-950">
          <p className="font-semibold">Autenticação não configurada — acesso bloqueado.</p>
          <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          <p className="mt-1">Veja o README (seção “Configurar login”).</p>
        </div>
      ) : (
        <>
          {error && <p role="alert" className="rounded-lg border border-red-400 bg-red-50 p-3 text-sm text-red-950">Não foi possível entrar com esta conta.</p>}
          <LoginButton />
        </>
      )}
      {data.length > 0 && problems.length === 0 && <p className="text-xs text-muted">Aviso do servidor: integração Notion incompleta ({data.length} pendência(s)); os dados reais não serão exibidos até configurar.</p>}
    </main>
  );
}
