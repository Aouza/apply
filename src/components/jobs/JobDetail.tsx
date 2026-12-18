'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ExternalLink, Pencil, Send, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { COLLECTION_LABEL, COLLECTION_ROUTE, tracksApplication, type EditKey, type JobRecord } from '@/lib/domain/types';
import { formatCivil, formatInstant } from '@/lib/domain/text';
import type { BlockDTO } from '@/lib/server/blocks';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner, Loading } from '@/components/feedback/feedback';
import { AnalysisBadge, AvailabilityBadge, Badge, StageBadge } from '@/components/status/badges';
import { btnGhost, btnPrimary } from '@/components/ui';
import { Ext } from './JobCard';
import { EditDialog } from './EditDialog';
import { RegisterDialog } from './RegisterDialog';

export interface DetailResp {
  record: JobRecord; body: BlockDTO[] | null; bodyPartial: boolean; bodyError: string | null;
  options: Record<EditKey, string[]>; capabilities: { registerApplication: { ok: boolean; reason?: string } };
}

const nd = <span className="text-muted">Não informado</span>;
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="py-1.5"><dt className="text-xs font-medium text-muted">{label}</dt><dd className="break-words text-sm">{children}</dd></div>;
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-line bg-card p-4"><h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-muted">{title}</h2>{children}</section>;
}

function Blocks({ blocks }: { blocks: BlockDTO[] }) {
  return (
    <div className="space-y-2 text-sm">
      {blocks.map((b) => {
        const t = b.text.map((s, i) => s.href ? <a key={i} href={s.href} target="_blank" rel="noopener noreferrer" className="text-accent underline">{s.t}</a> : <span key={i} className={s.bold ? 'font-semibold' : s.code ? 'font-mono' : ''}>{s.t}</span>);
        const kids = b.children && <div className="ml-4 mt-1"><Blocks blocks={b.children} /></div>;
        switch (b.kind) {
          case 'h1': return <h3 key={b.id} className="text-lg font-bold">{t}</h3>;
          case 'h2': return <h3 key={b.id} className="text-base font-bold">{t}</h3>;
          case 'h3': return <h4 key={b.id} className="font-bold">{t}</h4>;
          case 'li': case 'oli': return <div key={b.id} className="flex gap-2"><span aria-hidden>{b.kind === 'li' ? '•' : '–'}</span><div className="min-w-0 break-words">{t}{kids}</div></div>;
          case 'todo': return <div key={b.id} className="flex gap-2"><span aria-hidden>{b.checked ? '☑' : '☐'}</span><span className="sr-only">{b.checked ? 'Feito:' : 'Pendente:'}</span><div className="min-w-0 break-words">{t}{kids}</div></div>;
          case 'quote': return <blockquote key={b.id} className="border-l-4 border-line pl-3">{t}{kids}</blockquote>;
          case 'divider': return <hr key={b.id} className="border-line" />;
          case 'unsupported': return <p key={b.id} className="rounded bg-slate-100 p-2 text-xs text-muted">Bloco não suportado ({b.unsupportedType}). Veja o conteúdo completo no Notion.</p>;
          default: return <p key={b.id} className="whitespace-pre-line break-words">{t}{kids}</p>;
        }
      })}
    </div>
  );
}

export function JobDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const from = useSearchParams().get('from');
  const [edit, setEdit] = useState(false);
  const [reg, setReg] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['job', id], queryFn: () => fetchJson<DetailResp>(`/api/jobs/${id}`) });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) {
    const e = q.error as ApiClientError | null;
    return <div className="space-y-3"><Banner tone="error" title={e?.status === 404 ? 'Registro não encontrado' : 'Não foi possível carregar'}>{e?.message}</Banner><Link className={btnGhost} href="/">Voltar ao início</Link></div>;
  }
  const { record: r, body, options, capabilities } = q.data;
  const safeFrom = from && from.startsWith('/') && !from.startsWith('//') ? from : COLLECTION_ROUTE[r.collection];
  const future = !tracksApplication(r.collection); // tabela de mapeamento: sem etapa/envio
  const onSaved = async (rec: JobRecord, msg: string) => {
    qc.setQueryData<DetailResp>(['job', id], (old) => (old ? { ...old, record: rec } : old));
    await qc.invalidateQueries({ queryKey: ['jobs'] });
    await qc.invalidateQueries({ queryKey: ['summary'] });
    setToast(msg);
  };

  return (
    <article className="space-y-3" aria-labelledby="job-title">
      <button type="button" className={btnGhost} onClick={() => router.push(safeFrom)}><ArrowLeft aria-hidden className="size-4" />Voltar à lista</button>

      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{COLLECTION_LABEL[r.collection]}{r.externalIdentifier ? ` · ${r.externalIdentifier}` : ''}</p>
        <h1 id="job-title" className="text-xl font-bold break-words">{r.title}</h1>
        <p className="break-words">{r.company ?? nd}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {r.applicationUrl && <Ext href={r.applicationUrl}><ExternalLink aria-hidden className="size-4" />Abrir candidatura<span className="sr-only"> (nova guia; apenas abre o endereço, não registra envio)</span></Ext>}
          <Ext href={r.notionUrl}>Abrir no Notion<span className="sr-only"> (nova guia)</span></Ext>
        </div>
      </header>

      <div role="status" aria-live="polite">{toast && <Banner tone="info">{toast}</Banner>}</div>
      {r.doNotResubmit === true && <Banner tone="error" title="Não reenviar"><span className="inline-flex items-center gap-1"><ShieldAlert aria-hidden className="size-4" />Este registro está protegido contra novo envio. Abrir o link é permitido; registrar outra inscrição exige revisar a proteção.</span></Banner>}
      {r.warnings.length > 0 && <Banner title="Dados divergentes ou incompletos"><ul className="list-disc pl-4">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Banner>}
      {r.duplicates.length > 0 && (
        <Banner tone="info" title="Possível duplicata (nada foi alterado ou unido)">
          <ul className="space-y-1">{r.duplicates.map((d) => (
            <li key={d.pageId}>{d.strength === 'strong' ? 'Forte' : 'Revisar'} — {d.reason}: <Link className="underline" href={`/jobs/${d.pageId}`}>{d.title}</Link> ({COLLECTION_LABEL[d.collection]}) · <a className="underline" href={d.notionUrl} target="_blank" rel="noopener noreferrer">Notion<span className="sr-only"> (nova guia)</span></a></li>
          ))}</ul>
        </Banner>
      )}

      <Section title="Situação">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><p className="mb-1 text-xs font-medium text-muted">Disponibilidade da vaga</p><AvailabilityBadge value={r.availability} origin={r.availabilityOrigin} />{r.availabilityOrigin && <p className="mt-1 text-xs text-muted">Origem: {r.availabilityOrigin}</p>}</div>
          <div><p className="mb-1 text-xs font-medium text-muted">Etapa da candidatura</p>{future ? nd : <StageBadge value={r.applicationStage} origin={r.applicationStageOrigin} />}{r.applicationStageOrigin && <p className="mt-1 text-xs text-muted">Origem: {r.applicationStageOrigin}</p>}</div>
          <div><p className="mb-1 text-xs font-medium text-muted">Andamento da análise</p><AnalysisBadge value={r.analysisStage} /></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.opportunityType && <Badge tone="bg-teal-50 text-teal-900 border-teal-300">{r.opportunityType}</Badge>}
          {r.discarded && <Badge tone="bg-slate-100 text-slate-700 border-slate-300">Descartada (decisão de acompanhamento)</Badge>}
          {r.followReason && <Badge tone="bg-indigo-50 text-indigo-900 border-indigo-300">Acompanhar: {r.followReason}</Badge>}
          {r.researchSituation && <Badge tone="bg-white text-slate-800 border-slate-400">Pesquisa: {r.researchSituation}</Badge>}
          {r.priority && <Badge tone="bg-white text-slate-800 border-slate-400">Prioridade {r.priority}</Badge>}
        </div>
      </Section>

      <Section title="Perfil da vaga">
        <dl className="grid grid-cols-2 gap-x-4">
          <Row label="Stack">{r.technologies.length ? r.technologies.join(', ') : nd}</Row>
          <Row label="Nível">{r.seniority ?? nd}</Row>
          <Row label="Perfil">{r.profile ?? (r.inferredProfile ? <>{r.inferredProfile} <em className="text-xs text-muted">(inferido pelo título; não gravado)</em></> : nd)}</Row>
          <Row label="Modalidade">{r.workMode ?? nd}</Row>
          <Row label="Contrato">{r.contract ?? nd}</Row>
        </dl>
      </Section>

      {r.extras.length > 0 && (
        <Section title="Requisitos desta tabela">
          <dl>{r.extras.map((x) => <Row key={x.label} label={x.label}><span className="whitespace-pre-line">{x.value}</span></Row>)}</dl>
        </Section>
      )}

      <Section title="Próxima ação e observações">
        <dl>
          <Row label="Próxima ação">{r.nextAction ? <span className="whitespace-pre-line">{r.nextAction}</span> : nd}</Row>
          {(r.collection !== 'frontend') && <Row label="Observações e próxima ação">{r.notes ? <span className="whitespace-pre-line">{r.notes}</span> : nd}</Row>}
        </dl>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={() => { setToast(null); setEdit(true); }}><Pencil aria-hidden className="size-4" />Editar acompanhamento</button>
          {!future && <button type="button" className={btnGhost} onClick={() => { setToast(null); setReg(true); }} disabled={!capabilities.registerApplication.ok}><Send aria-hidden className="size-4" />Registrar envio</button>}
        </div>
        {!future && !capabilities.registerApplication.ok && <p className="mt-1 text-xs text-muted">Registrar envio indisponível: {capabilities.registerApplication.reason}</p>}
      </Section>

      <Section title="Conteúdo da página (somente leitura)">
        {q.data.bodyError ? <Banner tone="warn">Não foi possível carregar o corpo: {q.data.bodyError}</Banner>
          : body && body.length ? <Blocks blocks={body} /> : <p className="text-sm text-muted">Sem conteúdo no corpo da página.</p>}
        {q.data.bodyPartial && <p className="mt-2 text-sm"><a className="text-accent underline" href={r.notionUrl} target="_blank" rel="noopener noreferrer">Ver conteúdo completo no Notion<span className="sr-only"> (nova guia)</span></a></p>}
      </Section>

      <Section title="Links e códigos">
        <dl>
          <Row label="Código externo">{r.externalIdentifier ?? nd}</Row>
          <Row label="Destino da candidatura">{r.applicationUrl ? <a className="break-all text-accent underline" href={r.applicationUrl} target="_blank" rel="noopener noreferrer">{r.applicationUrl}</a> : nd}</Row>
          <Row label="Fonte">{r.sourceUrl ? <a className="break-all text-accent underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.sourceUrl}</a> : r.sourceLabel ?? nd}</Row>
          <Row label="Evidência de disponibilidade">{r.availabilityEvidenceUrl ? <a className="break-all text-accent underline" href={r.availabilityEvidenceUrl} target="_blank" rel="noopener noreferrer">{r.availabilityEvidenceUrl}</a> : nd}</Row>
        </dl>
      </Section>

      <Section title="Datas (significados distintos)">
        <dl className="grid grid-cols-2 gap-x-4">
          <Row label="Data de envio">{r.appliedOn ? <time dateTime={r.appliedOn}>{formatCivil(r.appliedOn)}</time> : nd}</Row>
          <Row label="Disponibilidade verificada em">{r.availabilityVerifiedAt ? formatCivil(r.availabilityVerifiedAt) : nd}</Row>
          <Row label="Última checagem">{r.lastChecked ? formatCivil(r.lastChecked) : nd}</Row>
          <Row label="Atualização do registro (operacional)">{r.operationalUpdatedAt ? formatCivil(r.operationalUpdatedAt) : nd}</Row>
          <Row label="Página editada no Notion">{formatInstant(r.notionLastEditedAt)}</Row>
          <Row label="Lido em">{formatInstant(r.fetchedAt)}</Row>
        </dl>
        {r.applicationConfirmation && <p className="mt-1 text-sm"><span className="font-medium">Confirmação da candidatura: </span><span className="whitespace-pre-line">{r.applicationConfirmation}</span></p>}
      </Section>

      <EditDialog open={edit} onClose={() => setEdit(false)} record={r} options={options} onSaved={(rec, msg) => { setEdit(false); void onSaved(rec, msg); }} />
      <RegisterDialog open={reg} onClose={() => setReg(false)} record={r} onSaved={(rec) => { setReg(false); void onSaved(rec, 'Envio registrado no Notion.'); }} />
    </article>
  );
}
