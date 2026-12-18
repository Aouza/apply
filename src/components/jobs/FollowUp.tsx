'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Clock } from 'lucide-react';
import { followUp, sentAgoLabel } from '@/lib/domain/followup';
import { formatCivil } from '@/lib/domain/text';
import type { JobRecord } from '@/lib/domain/types';
import { fetchJson, ApiClientError } from '@/components/api';
import { Badge } from '@/components/status/badges';
import { btnGhost } from '@/components/ui';

const NOT_CONFIGURED = 'Campo ainda não configurado no Notion';

/**
 * Prazo de retorno (calculado na leitura) e arquivamento manual. "Sem retorno" indica apenas tempo decorrido sem
 * atualização registrada; não afirma ausência real de contato.
 */
export function FollowUp({ job, compact = false }: { job: JobRecord; compact?: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fu = followUp(job);
  if (fu.state === 'not_applicable') return null;

  const act = async (action: 'archive' | 'reactivate') => {
    setBusy(true); setErr(null);
    try {
      await fetchJson(`/api/jobs/${job.pageId}/archive`, { method: 'POST', body: JSON.stringify({ expectedLastEditedTime: job.notionLastEditedAt, action }) });
      await Promise.all([qc.invalidateQueries({ queryKey: ['jobs'] }), qc.invalidateQueries({ queryKey: ['summary'] }), qc.invalidateQueries({ queryKey: ['job', job.pageId] })]);
    } catch (e) { setErr((e as ApiClientError).message); } finally { setBusy(false); }
  };
  const disabled = busy || job.archived === null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Prazo de retorno">
      {fu.state === 'date_missing' && <Badge icon={Clock} tone="bg-slate-50 text-slate-800 border-slate-400">Data a confirmar</Badge>}
      {fu.state === 'recent' && <span className="text-sm">{sentAgoLabel(fu.days!)}</span>}
      {fu.state === 'no_response' && (<>
        <Badge icon={Clock} tone="bg-amber-50 text-amber-900 border-amber-400"><span title="Tempo decorrido sem atualização registrada; não indica que não houve contato.">Sem retorno</span></Badge>
        <span className="text-sm">{sentAgoLabel(fu.days!)}</span>
        <button type="button" className={btnGhost} disabled={disabled} onClick={() => act('archive')}><Archive aria-hidden className="size-4" />{busy ? 'Arquivando…' : 'Arquivar'}</button>
      </>)}
      {fu.state === 'archived' && (<>
        <Badge icon={Archive} tone="bg-slate-100 text-slate-800 border-slate-400">Arquivada{job.archivedAt ? ` em ${formatCivil(job.archivedAt)}` : ''}</Badge>
        {fu.days !== null && <span className="text-sm">{sentAgoLabel(fu.days)}</span>}
        <button type="button" className={btnGhost} disabled={disabled} onClick={() => act('reactivate')}><ArchiveRestore aria-hidden className="size-4" />{busy ? 'Reativando…' : 'Reativar'}</button>
      </>)}
      {job.archived === null && fu.state !== 'recent' && fu.state !== 'date_missing' && <span className="text-xs text-muted">{NOT_CONFIGURED}</span>}
      {!compact && fu.state === 'no_response' && <p className="basis-full text-xs text-muted">“Sem retorno” indica tempo decorrido sem atualização registrada (14 dias ou mais). Arquivar é manual, reversível e não altera etapa, disponibilidade nem “Não reenviar”.</p>}
      {job.archived === null && fu.state === 'no_response' && <p className="basis-full text-xs text-muted">{NOT_CONFIGURED}: Arquivada, Arquivada em.</p>}
      {err && <p role="alert" className="basis-full text-xs text-red-700">{err}</p>}
    </div>
  );
}
