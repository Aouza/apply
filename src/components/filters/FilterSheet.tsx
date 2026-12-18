'use client';
import { useState } from 'react';
import { APPLICATION_STAGE_LABEL, AVAILABILITY_LABEL } from '@/lib/domain/types';
import { NONE, type Facets, type JobFilters } from '@/lib/domain/filters';
import { NIVEIS, RECORTES } from '@/lib/domain/selectors';
import { btnGhost, btnPrimary, Modal } from '@/components/ui';

type MultiKey = 'disp' | 'etapa' | 'fila' | 'contract' | 'mode' | 'level' | 'tech';

function Group({ legend, options, value, onChange }: { legend: string; options: { v: string; l: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.v);
          return (
            <label key={o.v} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 ${on ? 'border-accent bg-indigo-50 font-semibold' : 'border-line bg-white'}`}>
              <input type="checkbox" className="size-4" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.v) : [...value, o.v])} />
              {o.l}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const withNone = (xs: string[], label = 'Não informado') => [...xs.map((x) => ({ v: x, l: x })), { v: NONE, l: label }];
const fromLabels = (t: Record<string, string>, skip: string[] = []) =>
  Object.entries(t).filter(([k]) => !skip.includes(k)).map(([k, l]) => ({ v: k, l }));

export function FilterSheet({ open, onClose, filters, facets, onApply }: {
  open: boolean; onClose: () => void; filters: JobFilters; facets: Facets; onApply: (f: JobFilters) => void;
}) {
  // Rascunho reiniciado a cada abertura (chave no pai); Aplicar/Limpar confirmam.
  const [d, setD] = useState<JobFilters>(filters);
  const set = <K extends keyof JobFilters>(k: K, v: JobFilters[K]) => setD((p) => ({ ...p, [k]: v }));
  const multi = (k: MultiKey) => (v: string[]) => set(k, v);
  return (
    <Modal open={open} onClose={onClose} title="Filtros" sheet>
      <form onSubmit={(e) => { e.preventDefault(); onApply({ ...d, page: 1 }); }}>
        <div className="mb-4">
          <label htmlFor="f-recorte" className="mb-1 block text-sm font-semibold">Recorte de perfil</label>
          <select id="f-recorte" className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base" value={d.recorte ?? ''} onChange={(e) => setD((p) => ({ ...p, recorte: (e.target.value || null) as JobFilters['recorte'], nivel: null }))}>
            <option value="">Todos os perfis</option>
            {RECORTES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
        {d.recorte && !RECORTES.find((r) => r.id === d.recorte)?.broad && (
          <Group legend="Nível" value={d.nivel ? [d.nivel] : []} onChange={(v) => set('nivel', (v[v.length - 1] ?? null) as JobFilters['nivel'])} options={NIVEIS.map((n) => ({ v: n.id, l: n.label }))} />
        )}
        <Group legend="Disponibilidade da vaga" value={d.disp} onChange={multi('disp')} options={[...fromLabels(AVAILABILITY_LABEL, ['unknown']), { v: NONE, l: 'Não informada' }]} />
        <Group legend="Etapa da candidatura" value={d.etapa} onChange={multi('etapa')} options={[...fromLabels(APPLICATION_STAGE_LABEL, ['unknown']), { v: NONE, l: 'Não informada' }]} />
        {facets.fila.length > 0 && <Group legend="Fila de trabalho" value={d.fila} onChange={multi('fila')} options={withNone(facets.fila)} />}
        <Group legend="Senioridade" value={d.level} onChange={multi('level')} options={withNone(facets.level)} />
        <Group legend="Contrato" value={d.contract} onChange={multi('contract')} options={withNone(facets.contract)} />
        <Group legend="Modalidade" value={d.mode} onChange={multi('mode')} options={withNone(facets.mode)} />
        {facets.tech.length > 0 && <Group legend="Tecnologias" value={d.tech} onChange={multi('tech')} options={facets.tech.map((t) => ({ v: t, l: t }))} />}
        <fieldset className="mb-4">
          <legend className="mb-1 text-sm font-semibold">Outros</legend>
          {([['next', 'Com próxima ação, pendência ou notas'], ['noresend', 'Marcadas “Não reenviar”'], ['dup', 'Possíveis duplicatas']] as const).map(([k, l]) => (
            <label key={k} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={d[k]} onChange={(e) => set(k, e.target.checked)} />{l}</label>
          ))}
        </fieldset>
        <div className="sticky bottom-0 flex gap-2 bg-card pt-2">
          <button type="button" className={`${btnGhost} flex-1`} onClick={() => onApply({ ...d, recorte: null, nivel: null, grupo: null, depende: null, disp: [], etapa: [], fila: [], contract: [], mode: [], level: [], tech: [], dup: false, next: false, noresend: false, page: 1 })}>Limpar tudo</button>
          <button type="submit" className={`${btnPrimary} flex-1`}>Aplicar</button>
        </div>
      </form>
    </Modal>
  );
}
