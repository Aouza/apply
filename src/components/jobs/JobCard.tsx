import Link from 'next/link';
import { ExternalLink, FileText, Copy, ShieldAlert } from 'lucide-react';
import { COLLECTION_LABEL, tracksApplication, type JobRecord } from '@/lib/domain/types';
import { formatCivil } from '@/lib/domain/text';
import { AnalysisBadge, AvailabilityBadge, Badge, StageBadge, WarningBadge } from '@/components/status/badges';
import { btnGhost } from '@/components/ui';

export function Ext({ href, children, className = btnGhost, label }: { href: string; children: React.ReactNode; className?: string; label?: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>{children}</a>;
}

const dash = <span className="text-muted">Não informado</span>;

export function JobCard({ job, backTo }: { job: JobRecord; backTo?: string }) {
  const href = `/jobs/${job.pageId}${backTo ? `?from=${encodeURIComponent(backTo)}` : ''}`;
  const future = !tracksApplication(job.collection); // mapeamento: sem etapa de candidatura
  return (
    <article className="rounded-xl border border-line bg-card p-4 shadow-sm" aria-label={`${job.title}${job.company ? ` — ${job.company}` : ''}`}>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
        <span className="font-semibold uppercase tracking-wide">{COLLECTION_LABEL[job.collection]}</span>
        {job.externalIdentifier && <span className="break-all">· {job.externalIdentifier}</span>}
      </div>
      <h3 className="mt-1 text-base font-bold leading-snug break-words">
        <Link href={href} className="hover:underline">{job.title}</Link>
      </h3>
      <p className="text-sm break-words">{job.company ?? dash}</p>

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <div><dt className="sr-only">Modalidade</dt><dd>{job.workMode ?? dash}</dd></div>
        <div><dt className="sr-only">Contrato</dt><dd>{job.contract ?? dash}</dd></div>
        <div><dt className="text-xs text-muted">Nível</dt><dd>{job.seniority ?? dash}</dd></div>
        <div><dt className="text-xs text-muted">Perfil</dt><dd>{job.profile ?? (job.inferredProfile ? <span title="Inferido pelo título; não gravado no Notion">{job.inferredProfile} <em className="text-xs text-muted">(inferido pelo título)</em></span> : dash)}</dd></div>
      </dl>

      <p className="mt-2 flex flex-wrap gap-1 text-sm" aria-label="Tecnologias">
        {job.technologies.length ? job.technologies.slice(0, 3).map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{t}</span>) : <span className="text-xs text-muted">Stack: não informada</span>}
        {job.technologies.length > 3 && <span className="text-xs text-muted">+{job.technologies.length - 3}</span>}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {!future || job.availability !== 'unknown' ? <AvailabilityBadge value={job.availability} origin={job.availabilityOrigin} /> : null}
        {future && job.followReason && <Badge tone="bg-indigo-50 text-indigo-900 border-indigo-300">Acompanhar: {job.followReason}</Badge>}
        {!future && <StageBadge value={job.applicationStage} origin={job.applicationStageOrigin} />}
        {job.analysisStage !== 'unknown' && <AnalysisBadge value={job.analysisStage} />}
        {job.opportunityType === 'Banco de talentos' && <Badge tone="bg-teal-50 text-teal-900 border-teal-300">Banco de talentos</Badge>}
        {job.discarded && <Badge tone="bg-slate-100 text-slate-700 border-slate-300">Descartada (decisão)</Badge>}
        {job.priority && <Badge tone="bg-white text-slate-800 border-slate-400">Prioridade {job.priority}</Badge>}
        {job.doNotResubmit === true && <Badge icon={ShieldAlert} tone="bg-red-50 text-red-900 border-red-400">Não reenviar</Badge>}
        {job.warnings.length > 0 && <WarningBadge>Dados divergentes</WarningBadge>}
        {job.duplicates.length > 0 && <Badge icon={Copy} tone="bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300">Possível duplicata</Badge>}
      </div>

      {job.extras.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5 text-xs">{job.extras.filter((x) => x.label !== 'Restrições e lacunas').map((x) => <span key={x.label} className="rounded border border-line bg-white px-1.5 py-0.5">{x.label}: <strong>{x.value}</strong></span>)}</p>}
      {(job.nextAction || (!future && job.notes)) && (
        <p className="mt-3 line-clamp-3 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-sm"><span className="font-semibold">{job.nextAction ? 'Próxima ação: ' : 'Notas: '}</span>{job.nextAction ?? job.notes}</p>
      )}
      {future && job.lastChecked && <p className="mt-2 text-xs text-muted">Última checagem: <time dateTime={job.lastChecked}>{formatCivil(job.lastChecked)}</time></p>}
      {job.appliedOn && <p className="mt-1 text-xs text-muted">Enviada em <time dateTime={job.appliedOn}>{formatCivil(job.appliedOn)}</time></p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={href} className={btnGhost}><FileText aria-hidden className="size-4" />Detalhe</Link>
        {job.applicationUrl && <Ext href={job.applicationUrl}><ExternalLink aria-hidden className="size-4" />Abrir vaga<span className="sr-only"> (nova guia; não registra candidatura)</span></Ext>}
        <Ext href={job.notionUrl}>Notion<span className="sr-only"> (nova guia)</span></Ext>
      </div>
    </article>
  );
}
