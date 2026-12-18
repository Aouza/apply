'use client';
import { useState } from 'react';
import { todayCivil, formatCivil } from '@/lib/domain/text';
import { APPLICATION_STAGE_LABEL, type JobRecord } from '@/lib/domain/types';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner } from '@/components/feedback/feedback';
import { btnGhost, btnPrimary, input, Modal } from '@/components/ui';

export function RegisterDialog({ open, onClose, record, onSaved }: { open: boolean; onClose: () => void; record: JobRecord; onSaved: (r: JobRecord) => void }) {
  return <Modal open={open} onClose={onClose} title="Registrar envio"><Inner key={record.notionLastEditedAt} {...{ onClose, record, onSaved }} /></Modal>;
}

function Inner({ onClose, record, onSaved }: { onClose: () => void; record: JobRecord; onSaved: (r: JobRecord) => void }) {
  const prior = !!record.appliedOn || ['sent', 'contact', 'interview', 'rejected'].includes(record.applicationStage);
  const protectedFlag = record.doNotResubmit === true;
  const [date, setDate] = useState(todayCivil());
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const [correct, setCorrect] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const blocked = (prior && !correct) || (protectedFlag && !prior && !ack) || (protectedFlag && prior && !correct);
  const ready = confirmed && note.trim().length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(date) && !blocked;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setErr(null);
    try {
      const res = await fetchJson<{ record: JobRecord }>(`/api/jobs/${record.pageId}/register-application`, {
        method: 'POST',
        body: JSON.stringify({ expectedLastEditedTime: record.notionLastEditedAt, appliedOn: date, confirmed: true, confirmationNote: note.trim(), correctExisting: correct || undefined, acknowledgeDoNotResubmit: ack || undefined }),
      });
      onSaved(res.record);
    } catch (e2) { setErr((e2 as ApiClientError).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Banner tone="info">Isto <strong>apenas registra</strong> uma candidatura que você já concluiu fora do app. Nenhum currículo ou mensagem é enviado.</Banner>
      {err && <Banner tone="error" title="Não foi possível registrar">{err}</Banner>}
      {prior && <Banner tone="warn" title="Já existe envio registrado">Data de envio: {formatCivil(record.appliedOn)} · etapa: {APPLICATION_STAGE_LABEL[record.applicationStage]}. Para evitar uma segunda candidatura acidental, só é possível <em>corrigir</em> o registro existente.
        <label className="mt-2 flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={correct} onChange={(e) => setCorrect(e.target.checked)} />Estou corrigindo o registro existente (não é uma nova inscrição)</label></Banner>}
      {protectedFlag && <Banner tone="error" title="Proteção “Não reenviar”">Revise esta proteção antes de registrar.
        {!prior && <label className="mt-2 flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={ack} onChange={(e) => setAck(e.target.checked)} />Revisei a proteção e quero registrar mesmo assim</label>}</Banner>}
      <div>
        <label htmlFor="rg-date" className="mb-1 block text-sm font-medium">Data do envio</label>
        <input id="rg-date" type="date" required value={date} max={todayCivil()} onChange={(e) => setDate(e.target.value)} className={input} />
      </div>
      <div>
        <label htmlFor="rg-note" className="mb-1 block text-sm font-medium">Como o envio foi confirmado?</label>
        <textarea id="rg-note" required rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={`${input} py-2`} placeholder="Ex.: e-mail de confirmação do portal em 17/12" />
      </div>
      <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />Confirmo que a inscrição foi concluída externamente.</label>
      <div className="flex gap-2">
        <button type="button" className={`${btnGhost} flex-1`} onClick={onClose}>Cancelar</button>
        <button type="submit" disabled={!ready || busy} className={`${btnPrimary} flex-1`}>{busy ? 'Registrando…' : 'Registrar envio'}</button>
      </div>
    </form>
  );
}
