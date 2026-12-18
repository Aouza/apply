'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Building2, CheckCheck, Home, ListChecks, ListTree, Settings, Archive } from 'lucide-react';
import { useSyncExternalStore } from 'react';

const NAV = [
  { href: '/', label: 'Início', icon: Home },
  { href: '/pendencias', label: 'Pendências', icon: ListChecks },
  { href: '/enviadas', label: 'Enviadas', icon: CheckCheck },
  { href: '/encerradas', label: 'Encerradas', icon: Archive },
  { href: '/vagas', label: 'Todas', icon: ListTree },
];

export function AppShell({ children, demo }: { children: React.ReactNode; demo: boolean }) {
  const path = usePathname();
  const online = useSyncExternalStore(
    (cb) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; },
    () => navigator.onLine,
    () => true,
  );
  const active = (h: string) => (h === '/' ? path === '/' : path.startsWith(h));

  const links = NAV.map(({ href, label, icon: I }) => (
    <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}
      className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[11px] md:flex-none md:flex-row md:justify-start md:gap-2 md:rounded-lg md:px-3 md:text-sm ${active(href) ? 'font-bold text-accent md:bg-indigo-50' : 'text-muted'}`}>
      <I aria-hidden className="size-5" />{label}
    </Link>
  ));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_1fr]">
      <aside className="hidden border-r border-line bg-card p-3 md:block">
        <p className="mb-3 px-3 text-lg font-bold">Painel de Vagas</p>
        <nav aria-label="Principal" className="flex flex-col gap-1">{links}</nav>
        <Link href="/empresas" className="mt-4 flex min-h-11 items-center gap-2 px-3 text-sm text-muted"><Building2 aria-hidden className="size-4" />Empresas</Link>
        <Link href="/settings" className="flex min-h-11 items-center gap-2 px-3 text-sm text-muted"><Settings aria-hidden className="size-4" />Configurações</Link>
      </aside>
      <div className="min-w-0">
        <header className="safe-t sticky top-0 z-20 flex items-center justify-between border-b border-line bg-card/95 px-4 backdrop-blur md:hidden">
          <span className="py-3 font-bold">Painel de Vagas</span>
          <span className="flex">
            <Link href="/empresas" aria-label="Empresas" className="inline-flex min-h-11 min-w-11 items-center justify-center"><Building2 aria-hidden className="size-5" /></Link>
            <Link href="/settings" aria-label="Configurações e diagnóstico" className="inline-flex min-h-11 min-w-11 items-center justify-center"><Settings aria-hidden className="size-5" /></Link>
          </span>
        </header>
        {demo && <p className="bg-indigo-700 px-4 py-1 text-center text-xs text-white">Modo demonstração — dados fictícios</p>}
        {!online && <p role="status" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">Sem conexão. Dados exibidos podem estar desatualizados e a edição está indisponível.</p>}
        <main className="mx-auto w-full max-w-3xl px-4 py-4 pb-28 md:pb-8">{children}</main>
        <nav aria-label="Principal" className="safe-b fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-card md:hidden">{links}</nav>
      </div>
    </div>
  );
}
