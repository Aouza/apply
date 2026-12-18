'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, Building2, CheckCheck, RefreshCw, Search, UserRound } from 'lucide-react';
import { useState } from 'react';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner, Skeleton } from '@/components/feedback/feedback';
import { SyncButton } from '@/components/layout/SyncButton';
import { btnGhost, btnPrimary, input } from '@/components/ui';
import { formatInstant } from '@/lib/domain/text';
import { viewHref } from '@/lib/domain/filters';
import type { Summary } from '@/lib/server/summary';

const FIELD_LABEL: Record<string, string> = { areas: 'Área', seniority: 'Senioridade', webRole: 'Atuação web', mobileRole: 'Atuação mobile', reactWeb: 'React web na vaga', stack: 'Stack' };
const num = (n: number | null | undefined) => (n == null ? '—' : String(n));

const tile = 'flex min-h-11 flex-col justify-center rounded-xl border border-line bg-card px-3 py-2 hover:bg-slate-50';

function Profiles({ counts }: { counts: NonNullable<Summary['counts']> }) {
  return (
    <section aria-labelledby="perfis" className="space-y-2">
      <h2 id="perfis" className="text-sm font-bold uppercase tracking-wide text-muted">Vagas por perfil</h2>
      <ul className="grid grid-cols-2 gap-3">
        {counts.profiles.map((p, i) => (
          <li key={p.id} className={`rounded-xl border border-line bg-card p-3 shadow-sm ${i === 0 ? 'col-span-2' : ''}`}>
            {p.available ? (
              <>
                <Link href={viewHref('vagas', { recorte: p.id, grupo: 'nao-enviadas' })} className="block min-h-11" aria-label={`${p.label}: ${p.notSent} ainda não enviadas`}>
                  <span className="block text-sm font-semibold leading-tight">{p.label}</span>
                  <span className="mt-1 block text-3xl font-bold tabular-nums">{p.notSent}</span>
                  <span className="block text-xs text-muted">ainda não enviadas</span>
                </Link>
                <ul className={`mt-2 grid gap-1.5 text-xs ${i === 0 ? 'grid-cols-3 text-center' : 'grid-cols-1'}`}>
                  <li><Link className={`flex min-h-11 items-center justify-center rounded-lg border border-line px-2 hover:bg-slate-50 ${i === 0 ? 'flex-col' : 'justify-start gap-0'}`} href={viewHref('vagas', { recorte: p.id, grupo: 'bloqueadas' })}><strong className="text-base tabular-nums">{p.blocked}</strong><span className="ml-1">bloqueadas</span></Link></li>
                  <li><Link className={`flex min-h-11 items-center justify-center rounded-lg border border-line px-2 hover:bg-slate-50 ${i === 0 ? 'flex-col' : 'justify-start gap-0'}`} href={viewHref('enviadas', { recorte: p.id })}><strong className="text-base tabular-nums">{p.sent}</strong><span className="ml-1">enviadas</span></Link></li>
                  <li><Link className={`flex min-h-11 items-center justify-center rounded-lg border border-line px-2 hover:bg-slate-50 ${i === 0 ? 'flex-col' : 'justify-start gap-0'}`} href={viewHref('encerradas', { recorte: p.id })}><strong className="text-base tabular-nums">{p.closed}</strong><span className="ml-1">encerradas</span></Link></li>
                </ul>
                <ul className="mt-2 space-y-0.5 text-xs">
                  {p.sendToConfirm > 0 && <li><Link className="inline-flex min-h-11 items-center text-accent underline" href={viewHref('vagas', { recorte: p.id, grupo: 'confirmar-envio' })}>{p.sendToConfirm} envio a confirmar</Link></li>}
                  {p.historyToReview > 0 && <li><Link className="inline-flex min-h-11 items-center text-accent underline" href={viewHref('vagas', { recorte: p.id, grupo: 'revisar-historico' })}>{p.historyToReview} histórico incerto</Link></li>}
                  <li><Link className="inline-flex min-h-11 items-center text-accent underline" href={viewHref('vagas', { recorte: p.id, grupo: 'classificar' })}>{p.confirmed} confirmadas · {p.toClassify} para classificar</Link></li>
                  <li><Link className="inline-flex min-h-11 items-center text-accent underline" href={viewHref('vagas', { recorte: p.id, grupo: 'todas' })}>Ver histórico completo →</Link></li>
                </ul>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">{p.label}</p>
                <p className="mt-1 text-3xl font-bold" aria-label="Indisponível">—</p>
                <p className="text-xs text-muted">Campo(s) ausente(s) no Notion: {p.missingFields.map((f) => FIELD_LABEL[f] ?? f).join(', ')}. Isto não é zero.</p>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Os perfis se sobrepõem; não some os cartões. Pleno é exato — veja Pleno/Sênior e “nível a confirmar” pelos chips da lista.</p>
    </section>
  );
}

export function Dashboard() {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const q = useQuery({ queryKey: ['summary'], queryFn: () => fetchJson<Summary>('/api/summary') });
  const s = q.data;
  const c = s?.counts ?? null;

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold">Início</h1>
            <p className="text-xs text-muted">{s ? `Lido do Notion em ${formatInstant(s.source.fetchedAt ?? s.fetchedAt)}` : 'Carregando…'}</p>
          </div>
          <SyncButton />
        </div>
        <form role="search" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); router.push(viewHref('vagas', { q: term.trim() })); }}>
          <div className="min-w-0 flex-1">
            <label htmlFor="home-q" className="sr-only">Buscar vagas por cargo, empresa, código ou stack</label>
            <input id="home-q" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar em todas as vagas" className={input} />
          </div>
          <button type="submit" className={btnPrimary}><Search aria-hidden className="size-4" />Buscar</button>
        </form>
      </header>

      {q.isLoading && <Skeleton n={3} />}
      {q.error && (
        <Banner tone="error" title="Não foi possível carregar o resumo" action={<button className={btnGhost} onClick={() => q.refetch()}><RefreshCw aria-hidden className="size-4" />Tentar de novo</button>}>
          {(q.error as ApiClientError).message} Os números não estão disponíveis — isto <strong>não</strong> significa zero vagas.
        </Banner>
      )}
      {s && !s.available && <Banner tone="error" title="Não foi possível ler o Notion">{s.source.error?.message ?? 'Fonte indisponível.'} Nenhum número é exibido para evitar zeros enganosos.</Banner>}
      {s?.source.status === 'stale' && <Banner title="Dados desatualizados">Falha ao atualizar agora; exibindo a última leitura completa ({formatInstant(s.source.fetchedAt)}). {s.source.error?.message}</Banner>}
      {s?.mode === 'demo' && <Banner tone="info" title="Modo demonstração">Dados fictícios; nada é gravado no Notion real.</Banner>}
      {s && s.classificationMissing.length > 0 && <Banner title="Classificação incompleta no esquema">Faltam campos no Notion ({s.classificationMissing.map((f) => FIELD_LABEL[f] ?? f).join(', ')}). Os perfis dependentes aparecem como “—”, não como zero.</Banner>}

      {c && (
        <>
          <section aria-labelledby="faltam" className="space-y-2">
            <h2 id="faltam" className="text-sm font-bold uppercase tracking-wide text-muted">O que falta fazer</h2>
            <ul className="grid grid-cols-2 gap-2">
              <li className="col-span-2"><Link className={`${tile} border-accent`} href="/pendencias"><span className="text-2xl font-bold tabular-nums">{c.pending.total}</span><span className="text-sm">pendências em aberto</span></Link></li>
              {c.pending.groups.map((g) => (
                <li key={g.id}><Link className={tile} href={viewHref('pendencias', { grupo: g.id })} title={g.hint}><span className="text-xl font-bold tabular-nums">{g.count}</span><span className="text-xs leading-tight">{g.label}</span></Link></li>
              ))}
              <li><Link className={tile} href={viewHref('pendencias', { depende: 'Alison' })}><span className="text-xl font-bold tabular-nums"><UserRound aria-hidden className="mr-1 inline size-4" />{c.pending.needsAlison}</span><span className="text-xs leading-tight">Precisa de mim</span></Link></li>
            </ul>
            <p className="text-xs text-muted">“Mapeadas ainda não enviadas” não significa pronta para candidatar nem vaga confirmada aberta.</p>
          </section>

          <Profiles counts={c} />

          <section aria-labelledby="atalhos" className="space-y-2">
            <h2 id="atalhos" className="sr-only">Atalhos</h2>
            <div className="rounded-xl border border-line bg-card p-3" aria-labelledby="enviadas-recentes">
              <h3 id="enviadas-recentes" className="flex items-center gap-2 text-sm font-bold"><CheckCheck aria-hidden className="size-4" />Enviadas recentes</h3>
              <Link className="mt-1 flex min-h-11 items-baseline gap-2" href="/enviadas?grupo=recentes"><span className="text-3xl font-bold tabular-nums">{c.shortcuts.sent.recent}</span><span className="text-xs text-muted">enviadas há menos de 14 dias</span></Link>
              <ul className="mt-1 grid grid-cols-3 gap-2 text-xs">
                <li><Link className={tile} href="/enviadas?grupo=sem-retorno"><span className="text-lg font-bold tabular-nums">{c.shortcuts.sent.noResponse}</span><span>Sem retorno</span></Link></li>
                <li><Link className={tile} href="/enviadas?grupo=arquivadas"><span className="text-lg font-bold tabular-nums">{num(c.shortcuts.sent.archived)}</span><span>Arquivadas</span></Link></li>
                <li><Link className={tile} href="/enviadas?grupo=todas"><span className="text-lg font-bold tabular-nums">{c.shortcuts.sent.all}</span><span>Todas as enviadas</span></Link></li>
              </ul>
              {c.shortcuts.sent.dateMissing > 0 && <p className="mt-1 text-xs text-muted">{c.shortcuts.sent.dateMissing} enviada(s) com data a confirmar (fora do prazo de 14 dias).</p>}
              {c.shortcuts.sent.archived === null && <p className="mt-1 text-xs text-muted">Arquivamento ainda não configurado no Notion.</p>}
            </div>
            <ul className="grid grid-cols-2 gap-2">
              <li><Link className={tile} href="/encerradas"><Archive aria-hidden className="size-4" /><span className="text-xl font-bold tabular-nums">{c.shortcuts.closed}</span><span className="text-xs">Encerradas</span></Link></li>
              <li><Link className={tile} href="/empresas"><Building2 aria-hidden className="size-4" /><span className="text-xl font-bold tabular-nums">{c.shortcuts.companyWatch}</span><span className="text-xs">Empresas</span></Link></li>
            </ul>
          </section>

          <section aria-labelledby="inventario" className="space-y-2 rounded-xl border border-line bg-card p-3 text-sm">
            <h2 id="inventario" className="text-sm font-bold uppercase tracking-wide text-muted">Inventário</h2>
            <p>
              <Link className="text-accent underline" href="/vagas?grupo=todas"><strong>{c.inventory.records}</strong> registros</Link> no histórico completo
              {c.inventory.duplicateGroups > 0 && <> · {c.inventory.duplicateGroups} grupo(s) de possíveis duplicatas (nada foi unido)</>}.
            </p>
            <p className="text-xs text-muted">{s?.scope}</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <li>Aberta confirmada: <strong>{c.inventory.availability.open}</strong></li>
              <li>A verificar: <strong>{c.inventory.availability.toVerify}</strong></li>
              <li>Encerrada: <strong>{c.inventory.availability.closed}</strong></li>
              <li>Congelada: <strong>{c.inventory.availability.frozen}</strong></li>
              <li>Banco de talentos: <strong>{c.inventory.availability.talentBank}</strong></li>
              {c.inventory.availability.unknown > 0 && <li>Não informada: <strong>{c.inventory.availability.unknown}</strong></li>}
            </ul>
            <h3 className="pt-1 text-xs font-bold uppercase tracking-wide text-muted">Classificação a completar</h3>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <li>React web a confirmar: <strong>{num(c.classification.reactWebToClassify)}</strong></li>
              <li>Atuação web a confirmar: <strong>{num(c.classification.webToClassify)}</strong></li>
              <li>Atuação mobile a confirmar: <strong>{num(c.classification.mobileToClassify)}</strong></li>
            </ul>
            <p className="text-xs text-muted">Os campos são independentes; “a confirmar” nunca é tratado como ausência.</p>
          </section>
        </>
      )}
    </div>
  );
}
