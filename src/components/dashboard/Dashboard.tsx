'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { fetchJson } from '@/components/api';
import { Banner, Loading } from '@/components/feedback/feedback';
import { SyncButton } from '@/components/layout/SyncButton';
import { COLLECTION_LABEL, COLLECTION_ROUTE, type CollectionKey } from '@/lib/domain/types';
import { formatInstant } from '@/lib/domain/text';
import type { buildSummary } from '@/lib/server/summary';
import { btnGhost } from '@/components/ui';

type Summary = ReturnType<typeof buildSummary>;

function Stat({ label, value, href, hint }: { label: string; value: number | string | null; href?: string; hint?: string }) {
  const body = (
    <>
      <span className="text-2xl font-bold tabular-nums">{value ?? '—'}</span>
      <span className="block text-sm">{label}</span>
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </>
  );
  const cls = 'block min-h-11 rounded-xl border border-line bg-card p-3';
  return href ? <Link href={href} className={`${cls} hover:border-accent`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function Dashboard() {
  const q = useQuery({ queryKey: ['summary'], queryFn: () => fetchJson<Summary>('/api/summary') });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Banner tone="error" title="Não foi possível carregar o resumo">{(q.error as Error | null)?.message}</Banner>;
  const s = q.data;
  const down = s.perCollection.filter((c) => c.status === 'error');
  const unconfigured = s.perCollection.filter((c) => c.status === 'unconfigured');
  const stale = s.perCollection.filter((c) => c.status === 'stale');
  const route = (c: CollectionKey) => COLLECTION_ROUTE[c];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Início</h1>
          <p className="text-xs text-muted">Última sincronização: {formatInstant(s.fetchedAt)}{s.complete ? '' : ' (incompleta)'}</p>
        </div>
        <SyncButton />
      </div>
      {s.mode === 'demo' && <Banner tone="info" title="Modo demonstração">Dados fictícios. Configure o Notion para ver as bases reais.</Banner>}
      {down.map((c) => <Banner key={c.collection} tone="error" title={`${COLLECTION_LABEL[c.collection]} indisponível`}>{c.error?.message ?? 'Fonte não configurada'}. Esta coleção <strong>não</strong> está contada como zero; os totais abaixo são parciais.</Banner>)}
      {unconfigured.map((c) => <Banner key={c.collection} tone="info" title={`${COLLECTION_LABEL[c.collection]} não configurada`}>Adicione o ID da fonte no <code>.env.local</code> (veja o README). Não entra nas contagens.</Banner>)}
      {stale.map((c) => <Banner key={c.collection} title={`${COLLECTION_LABEL[c.collection]} desatualizada`}>Exibindo a última leitura completa; a atualização falhou.</Banner>)}
      <p className="text-xs text-muted">Escopo: {s.scope}</p>

      <section aria-labelledby="h-reg"><h2 id="h-reg" className="mb-2 font-semibold">Registros</h2>
        <div className="grid grid-cols-2 gap-2">
          {s.perCollection.map((c) => <Stat key={c.collection} label={COLLECTION_LABEL[c.collection]} value={c.total} href={route(c.collection)} hint={c.total === null ? 'indisponível' : 'registros'} />)}
          <Stat label="Vagas únicas (estimativa)" value={s.totals.uniqueEstimate} hint={s.totals.uniqueUncertain ? `~; ${s.totals.records} registros, ${s.totals.duplicateGroups} grupos de possível duplicata` : `${s.totals.records} registros`} />
        </div>
        {s.totals.duplicateGroups > 0 && <p className="mt-1 text-xs"><Link className="underline" href="/frontend?dup=1">Revisar possíveis duplicatas no Front-end</Link> · <Link className="underline" href="/fullstack?dup=1">Full Stack</Link></p>}
      </section>

      <section aria-labelledby="h-av"><h2 id="h-av" className="mb-2 font-semibold">Disponibilidade das vagas</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Abertas confirmadas" value={s.availability.open} />
          <Stat label="A verificar" value={s.availability.toVerify} />
          <Stat label="Congeladas" value={s.availability.frozen} />
          <Stat label="Encerradas" value={s.availability.closed} />
          <Stat label="Não informadas" value={s.availability.unknown} hint="sem evidência estruturada" />
        </div>
      </section>

      <section aria-labelledby="h-ap"><h2 id="h-ap" className="mb-2 font-semibold">Candidaturas</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Enviadas / inscrição existente" value={s.applications.sentOrExisting} />
          <Stat label="Entrevistas" value={s.applications.interview} />
          <Stat label="Cadastros incompletos" value={s.applications.incomplete} />
          <Stat label="Etapa não informada" value={s.applications.unknown} hint="Front-end e Full Stack; não prova que nunca houve envio" />
          <Stat label="Com dados divergentes" value={s.withWarnings} />
          <Stat label="Bancos de talentos" value={s.talentBanks} hint="não é abertura imediata" />
        </div>
      </section>

      <section aria-labelledby="h-sc"><h2 id="h-sc" className="mb-2 font-semibold">Atalhos</h2>
        <div className="flex flex-wrap gap-2">
          <Link className={btnGhost} href="/fullstack?analysis=mapped,__none__&avail=open,to_verify,__none__">Avaliar mapeadas — Full Stack ({s.toEvaluate})</Link>
          <Link className={btnGhost} href="/frontend?stage=incomplete">Concluir cadastros — Front-end ({s.frontendShortcuts.incomplete})</Link>
          <Link className={btnGhost} href="/frontend?stage=interview">Acompanhar entrevistas — Front-end ({s.frontendShortcuts.interview})</Link>
        </div>
      </section>

      <section aria-labelledby="h-na"><h2 id="h-na" className="mb-2 font-semibold">Próximas ações</h2>
        <p className="mb-2 text-xs text-muted">Texto dos campos preenchidos (sem prazos inventados); exclui vagas encerradas e congeladas.</p>
        {s.nextActions.length === 0 ? <p className="text-sm text-muted">Nenhuma próxima ação preenchida.</p> : (
          <ul className="space-y-2">{s.nextActions.map((n) => (
            <li key={n.pageId} className="rounded-xl border border-line bg-card p-3 text-sm">
              <Link href={`/jobs/${n.pageId}`} className="font-semibold underline break-words">{n.title}</Link>
              <span className="text-muted"> · {n.company ?? 'empresa não informada'} · {COLLECTION_LABEL[n.collection]}</span>
              <p className="mt-1 line-clamp-3 whitespace-pre-line">{n.text}</p>
              <p className="text-xs text-muted">Campo: {n.origin}</p>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
