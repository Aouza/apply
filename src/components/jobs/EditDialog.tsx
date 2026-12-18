'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { APPLICATION_STAGE_LABEL, AVAILABILITY_LABEL, type EditKey, type JobRecord } from '@/lib/domain/types';
import { fetchJson, ApiClientError } from '@/components/api';
import { Banner } from '@/components/feedback/feedback';
import { btnGhost, btnPrimary, input, Modal } from '@/components/ui';

const schema = z.object({
  nextAction: z.string().max(8000), notes: z.string().max(8000), availability: z.string(), applicationStage: z.string(),
  queue: z.string(), dependsOn: z.string(), pendencyDetail: z.string().max(8000), doNotResubmit: z.boolean(),
});
type Form = z.infer<typeof schema>;
type FormKey = keyof Form;

const LABEL: Record<EditKey, string> = {
  nextAction: 'Próxima ação', notes: 'Observações e próxima ação', availability: 'Disponibilidade da vaga',
  applicationStage: 'Etapa da candidatura', queue: 'Fila de trabalho', dependsOn: 'Depende de',
  pendencyDetail: 'Detalhe da pendência', pendencyReasons: 'Motivos de pendência', doNotResubmit: 'Não reenviar',
};
const NOT_CONFIGURED = 'Campo ainda não configurado no Notion';

function initial(r: JobRecord): Form {
  return {
    nextAction: r.nextAction ?? '', notes: r.notes ?? '', availability: r.availability === 'unknown' ? '' : AVAILABILITY_LABEL[r.availability],
    applicationStage: r.applicationStage === 'unknown' ? '' : APPLICATION_STAGE_LABEL[r.applicationStage],
    queue: r.queue ?? '', dependsOn: r.dependsOn ?? '', pendencyDetail: r.pendencyDetail ?? '', doNotResubmit: r.doNotResubmit === true,
  };
}

export function EditDialog({ open, onClose, record, options, onSaved }: {
  open: boolean; onClose: () => void; record: JobRecord; options: Partial<Record<EditKey, string[]>>; onSaved: (r: JobRecord, msg: string) => void;
}) {
  // O formulário só existe com o diálogo aberto; reabrir recarrega valores atuais.
  return <Modal open={open} onClose={onClose} title="Editar acompanhamento"><Inner key={record.notionLastEditedAt} {...{ onClose, record, options, onSaved }} /></Modal>;
}

function Inner({ onClose, record, options, onSaved }: { onClose: () => void; record: JobRecord; options: Partial<Record<EditKey, string[]>>; onSaved: (r: JobRecord, msg: string) => void }) {
  const base = initial(record);
  const { register, handleSubmit, formState: { dirtyFields, isSubmitting, errors }, getValues } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: base });
  const [baseline, setBaseline] = useState(record);
  const [err, setErr] = useState<{ message: string; code?: string; current?: JobRecord } | null>(null);

  const keys: FormKey[] = ['pendencyDetail', 'dependsOn', 'queue', 'availability', 'applicationStage', 'nextAction', 'notes', 'doNotResubmit'];
  const [reasons, setReasons] = useState<string[]>(record.pendencyReasons);
  const reasonOptions = Array.from(new Set([...(options.pendencyReasons ?? []), ...record.pendencyReasons]));
  const reasonsDirty = [...reasons].sort().join('|') !== [...baseline.pendencyReasons].sort().join('|');
  const toggleReason = (o: string) => setReasons((cur) => (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]));
  const editable = (k: EditKey) => baseline.editableFields.includes(k);

  const submit = handleSubmit(async (v) => {
    setErr(null);
    const changes: Record<string, unknown> = {};
    for (const k of keys) {
      if (!editable(k) || !dirtyFields[k]) continue;
      changes[k] = k === 'doNotResubmit' ? v[k] : (v[k] as string) === '' ? null : v[k];
    }
    if (editable('pendencyReasons') && reasonsDirty) changes.pendencyReasons = reasons;
    if (!Object.keys(changes).length) { onClose(); return; }
    try {
      const res = await fetchJson<{ record: JobRecord; reconciled: boolean; notes?: string[] }>(`/api/jobs/${record.pageId}`, { method: 'PATCH', body: JSON.stringify({ expectedLastEditedTime: baseline.notionLastEditedAt, changes }) });
      onSaved(res.record, (res.reconciled ? 'Salvo no Notion (confirmado após reconciliação).' : 'Salvo no Notion.') + (res.notes?.length ? ` ${res.notes.join(' ')}` : ''));
    } catch (e) {
      const ce = e as ApiClientError;
      // Mantém o formulário aberto e o rascunho intacto.
      setErr({ message: ce.message, code: ce.code, current: ce.code === 'EDIT_CONFLICT' ? (ce.extra.current as JobRecord) : undefined });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {err && (
        <Banner tone="error" title={err.code === 'EDIT_CONFLICT' ? 'Registro alterado no Notion' : 'Não foi possível salvar'}
          action={err.current ? <button type="button" className={btnGhost} onClick={() => { setBaseline(err.current!); setErr(null); }}>Usar versão atual como base</button> : undefined}>
          {err.message}
          {err.current && <ul className="mt-1 list-disc pl-4 text-xs">{keys.filter((k) => dirtyFields[k]).map((k) => <li key={k}>{LABEL[k]} no Notion agora: “{String(initial(err.current!)[k] || '(vazio)')}” × seu rascunho: “{String(getValues(k) || '(vazio)')}”</li>)}</ul>}
        </Banner>
      )}
      <fieldset className="space-y-1" disabled={!editable('pendencyReasons') || isSubmitting}>
        <legend className="mb-1 text-sm font-medium">{LABEL.pendencyReasons}</legend>
        {reasonOptions.length === 0 && <p className="text-xs text-muted">Nenhuma opção disponível.</p>}
        {reasonOptions.map((o) => (
          <label key={o} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={reasons.includes(o)} onChange={() => toggleReason(o)} />{o}</label>
        ))}
        {reasons.length > 0 && <button type="button" className="text-xs underline" onClick={() => setReasons([])}>Limpar todos os motivos</button>}
        {!editable('pendencyReasons') && <p className="text-xs text-muted">{baseline.editBlocked.pendencyReasons ?? NOT_CONFIGURED}</p>}
      </fieldset>
      {keys.map((k) => {
        const ok = editable(k);
        const id = `f-${k}`;
        const dis = !ok || isSubmitting;
        return (
          <div key={k}>
            {k === 'doNotResubmit' ? (
              <label className="flex min-h-11 items-center gap-2 text-sm"><input id={id} type="checkbox" className="size-5" disabled={dis} {...register(k)} />{LABEL[k]}</label>
            ) : (
              <>
                <label htmlFor={id} className="mb-1 block text-sm font-medium">{LABEL[k]}</label>
                {k === 'nextAction' || k === 'notes' || k === 'pendencyDetail' ? <textarea id={id} rows={5} disabled={dis} className={`${input} py-2`} {...register(k)} />
                  : <select id={id} disabled={dis} className={input} {...register(k)}><option value="">(sem valor)</option>{(options[k] ?? []).filter((o) => !(k === 'applicationStage' && o.toLowerCase() === 'enviada' && base[k] !== o)).map((o) => <option key={o} value={o}>{o}</option>)}{base[k] && !(options[k] ?? []).includes(base[k] as string) && <option value={base[k] as string}>{base[k] as string}</option>}</select>}
              </>
            )}
            {!ok && <p className="mt-0.5 text-xs text-muted">{baseline.editBlocked[k] ?? NOT_CONFIGURED}</p>}
            {errors[k] && <p role="alert" className="text-xs text-red-700">Valor inválido.</p>}
          </div>
        );
      })}
      <p className="text-xs text-muted">Para marcar uma vaga como <strong>Enviada</strong> use “Registrar envio” (exige evidência). Só os campos alterados são enviados; o corpo da página não é modificado. Edições feitas ao mesmo tempo por agentes são detectadas de forma otimista (não atômica).</p>
      <div className="flex gap-2">
        <button type="button" className={`${btnGhost} flex-1`} onClick={onClose}>Cancelar</button>
        <button type="submit" className={`${btnPrimary} flex-1`} disabled={isSubmitting}>{isSubmitting ? 'Salvando…' : 'Salvar no Notion'}</button>
      </div>
    </form>
  );
}
