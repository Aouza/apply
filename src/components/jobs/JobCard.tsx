import Link from 'next/link';
import { Copy, ExternalLink, ShieldAlert } from 'lucide-react';
import type { JobRecord } from '@/lib/domain/types';
import { pendencySummary, primaryAction } from '@/lib/domain/actions';
import { formatCivil } from '@/lib/domain/text';
import { AvailabilityBadge, Badge, StageBadge, WarningBadge } from '@/components/status/badges';
import { btnGhost, btnPrimary } from '@/components/ui';
import { FollowUp } from './FollowUp';

export function Ext({ href, children, className = btnGhost, label }: { href: string; children: React.ReactNode; className?: string; label?: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>{children}</a>;
}

const dash = <span className="text-muted">Não informado</span>;

export function JobCard({ job, backTo }: { job: JobRecord; backTo?: string }) {
  const href = `/jobs/${job.pageId}${backTo ? `?from=${encodeURIComponent(backTo)}` : ''}`;
  const action = primaryAction(job);
  const reasons = pendencySummary(job);
  const areas = job.areas.filter(Boolean);
  const note = job.pendencyDetail ?? job.nextAction ?? job.notes;
  return (
    <article className="rounded-xl border border-line bg-card p-4 shadow-sm" aria-label={`${job.title}${job.company ? ` — ${job.company}` : ''}`}>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
        <span className="font-semibold uppercase tracking-wide">{areas.length ? areas.join(' + ') : 'Área a confirmar'}</span>
        {job.seniority && <span>· {job.seniority}</span>}
        {job.externalIdentifier && <span className="break-all">· {job.externalIdentifier}</span>}
      </div>
      <h3 className="mt-1 text-base font-bold leading-snug break-words"><Link href={href} className="hover:underline">{job.title}</Link></h3>
      <p className="text-sm break-words">{job.company ?? dash}</p>
      <p className="mt-1 text-sm text-muted">{[job.workMode, job.contract].filter(Boolean).join(' · ') || 'Modalidade e contrato não informados'}</p>

      {job.doNotResubmit === true && (
        <p className="mt-2 inline-flex items-center gap-1 rounded-md border border-red-400 bg-red-50 px-2 py-1 text-sm font-semibold text-red-900"><ShieldAlert aria-hidden className="size-4" />Não reenviar</p>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        <AvailabilityBadge value={job.availability} />
        <StageBadge value={job.applicationStage} />
        {job.queue && <Badge tone="bg-white text-slate-800 border-slate-400">Fila: {job.queue}</Badge>}
        {job.duplicates.length > 0 && <Badge icon={Copy} tone="bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300">Possível duplicata</Badge>}
        {job.warnings.length > 0 && <WarningBadge>Dados a conferir</WarningBadge>}
      </div>

      <FollowUp job={job} compact />

      {(job.pendencyReasons.length > 0 || reasons || job.dependsOn) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Pendência">
          {job.pendencyReasons.length ? job.pendencyReasons.map((r) => <Badge key={r} tone="bg-orange-50 text-orange-900 border-orange-300">{r}</Badge>) : reasons && <Badge tone="bg-white text-slate-700 border-dashed border-slate-400">{reasons}</Badge>}
          {job.dependsOn && <span className="text-xs text-muted">Depende de: <strong className="text-ink">{job.dependsOn}</strong></span>}
        </div>
      )}

      {note && <p className="mt-3 line-clamp-3 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-sm">{note}</p>}
      <p className="mt-2 text-xs text-muted">
        {job.appliedOn ? <>Enviada em <time dateTime={job.appliedOn}>{formatCivil(job.appliedOn)}</time></> : null}
        {job.appliedOn && job.lastChecked ? ' · ' : null}
        {job.lastChecked ? <>Última checagem <time dateTime={job.lastChecked}>{formatCivil(job.lastChecked)}</time></> : null}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={href} className={btnPrimary}>{action.label}</Link>
        {action.externalUrl && <Ext href={action.externalUrl}><ExternalLink aria-hidden className="size-4" />Abrir link<span className="sr-only"> (nova guia; apenas abre o endereço, não registra envio)</span></Ext>}
        <Ext href={job.notionUrl}>Notion<span className="sr-only"> (nova guia)</span></Ext>
      </div>
    </article>
  );
}
