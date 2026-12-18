import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { requireUser } from '@/lib/server/auth-session';
import { demoAuthBypass, isDemo } from '@/lib/server/config';
import { ApiError } from '@/lib/server/errors';

export const dynamic = 'force-dynamic';

export default async function PrivateLayout({ children }: { children: React.ReactNode }) {
  try { await requireUser(); } catch (e) {
    if (e instanceof ApiError && e.status === 503) redirect('/login'); // login mostra a configuração faltante
    redirect('/login');
  }
  void demoAuthBypass;
  return <AppShell demo={isDemo()}>{children}</AppShell>;
}
