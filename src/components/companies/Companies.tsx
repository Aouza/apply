'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner, Empty, Skeleton } from '@/components/feedback/feedback';
import { SyncButton } from '@/components/layout/SyncButton';
import { Ext } from '@/components/jobs/JobCard';
import { btnGhost, input } from '@/components/ui';
import { companySearchUrl } from '@/lib/domain/actions';
import { fold, formatCivil, formatInstant } from '@/lib/domain/text';
import type { CompanyRow } from '@/lib/server/companies';

interface Resp { fetchedAt: string; complete: boolean; sourceStatus: string; companies: CompanyRow[] }

export function Companies() {
  const [term, setTerm] = useState('');
  const [watchOnly, setWatchOnly] = useState(true);
  const q = useQuery({ queryKey: ['companies'], queryFn: () => fetchJson<Resp>('/api/companies') });
  const rows = useMemo(() => {
    const t = fold(term);
    return (q.data?.companies ?? []).filter((c) => (!watchOnly || c.watch) && (!t || fold(c.name).includes(t)));
  }, [q.data, term, watchOnly]);

  return (
    <section aria-labelledby="emp-title" className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 id="emp-title" className="text-xl font-bold">Empresas</h1>
          <p className="text-xs text-muted">Agrupa registros existentes pelo nome da empresa (nenhuma base nova). {q.data ? `Lido do Notion em ${formatInstant(q.data.fetchedAt)}.` : ''}</p>
        </div>
        <SyncButton />
      </div>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="emp-q" className="sr-only">Buscar empresa</label>
          <input id="emp-q" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar empresa" className={input} />
        </div>
        <button type="button" aria-pressed={watchOnly} onClick={() => setWatchOnly(!watchOnly)} className={`${btnGhost} ${watchOnly ? 'border-accent bg-indigo-50' : ''}`}><Search aria-hidden className="size-4" />Para acompanhar</button>
      </div>
      <p className="text-xs text-muted">“Para acompanhar” = empresas com vaga encerrada, congelada ou banco de talentos. A busca de novas vagas abre uma pesquisa rotulada — não é a página oficial da empresa e nada é registrado.</p>

      {q.isLoading && <Skeleton />}
      {q.error && <Banner tone="error" title="Não foi possível carregar" action={<button className={btnGhost} onClick={() => q.refetch()}><RefreshCw aria-hidden className="size-4" />Tentar de novo</button>}>{(q.error as ApiClientError).message}</Banner>}
      {q.data && q.data.sourceStatus === 'stale' && <Banner title="Dados desatualizados">Exibindo a última leitura completa.</Banner>}
      {q.data && rows.length === 0 && <Empty title="Nenhuma empresa neste filtro" />}
      <ul className="space-y-3">
        {rows.map((c) => (
          <li key={c.key} className="rounded-xl border border-line bg-card p-4 shadow-sm">
            <h2 className="font-bold break-words">{c.name}</h2>
            <p className="text-sm text-muted">{c.total} registro(s) · {c.pending} pendente(s) · {c.sent} enviada(s) · {c.closed} encerrada(s){c.frozen ? ` · ${c.frozen} congelada(s)` : ''}{c.talentBank ? ` · ${c.talentBank} banco(s) de talentos` : ''}</p>
            <p className="text-xs text-muted">Última checagem: {c.lastChecked ? formatCivil(c.lastChecked) : 'não informada'} · disponibilidade verificada em: {c.lastVerified ? formatCivil(c.lastVerified) : 'não informada'}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {c.jobs.slice(0, 5).map((j) => <li key={j.pageId}><Link className="underline" href={`/jobs/${j.pageId}?from=/empresas`}>{j.title}</Link></li>)}
              {c.jobs.length > 5 && <li className="text-xs text-muted">+{c.jobs.length - 5} outros</li>}
            </ul>
            <div className="mt-3"><Ext href={companySearchUrl(c.name)}>Buscar novas vagas desta empresa<span className="sr-only"> (pesquisa na web, nova guia; não registra nada)</span></Ext></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
