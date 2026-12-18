import { AlertTriangle, Info, Loader2 } from 'lucide-react';

export function Banner({ tone = 'warn', title, children, action }: { tone?: 'warn' | 'error' | 'info'; title?: string; children?: React.ReactNode; action?: React.ReactNode }) {
  const t = { warn: 'bg-amber-50 border-amber-400 text-amber-950', error: 'bg-red-50 border-red-400 text-red-950', info: 'bg-sky-50 border-sky-400 text-sky-950' }[tone];
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-2 rounded-lg border p-3 text-sm ${t}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{title && <p className="font-semibold">{title}</p>}{children && <div className="break-words">{children}</div>}</div>
      {action}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line bg-card p-6 text-center"><p className="font-semibold">{title}</p>{children && <div className="mt-1 text-sm text-muted">{children}</div>}</div>;
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return <div role="status" className="flex items-center gap-2 p-4 text-sm text-muted"><Loader2 aria-hidden className="size-4 animate-spin" />{label}</div>;
}

export function Skeleton({ n = 4 }: { n?: number }) {
  return <div aria-busy="true" aria-label="Carregando lista" className="space-y-3">{Array.from({ length: n }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200" />)}</div>;
}
