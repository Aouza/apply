'use client';
import { useState } from 'react';
import { APPLICATION_STAGE_LABEL, ANALYSIS_STAGE_LABEL, AVAILABILITY_LABEL } from '@/lib/domain/types';
import { NONE, type Facets, type JobFilters } from '@/lib/domain/filters';
import { btnGhost, btnPrimary, Modal } from '@/components/ui';

type MultiKey = 'avail' | 'stage' | 'analysis' | 'contract' | 'mode' | 'level' | 'tech' | 'priority';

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

export function FilterSheet({ open, onClose, filters, facets, onApply, future }: {
  open: boolean; onClose: () => void; filters: JobFilters; facets: Facets; onApply: (f: JobFilters) => void; future: boolean;
}) {
  // Rascunho reiniciado a cada abertura (chave no pai); Aplicar/Limpar confirmam.
  const [d, setD] = useState<JobFilters>(filters);
  const set = <K extends keyof JobFilters>(k: K, v: JobFilters[K]) => setD((p) => ({ ...p, [k]: v }));
  const multi = (k: MultiKey) => (v: string[]) => set(k, v);
  return (
    <Modal open={open} onClose={onClose} title="Filtros" sheet>
      <form onSubmit={(e) => { e.preventDefault(); onApply({ ...d, page: 1 }); }}>
        <Group legend="Disponibilidade" value={d.avail} onChange={multi('avail')} options={[...fromLabels(AVAILABILITY_LABEL, ['unknown']), { v: NONE, l: 'Não informada' }]} />
        {!future && <Group legend="Etapa da candidatura" value={d.stage} onChange={multi('stage')} options={[...fromLabels(APPLICATION_STAGE_LABEL, ['unknown']), { v: NONE, l: 'Não informada' }]} />}
        <Group legend="Andamento da análise" value={d.analysis} onChange={multi('analysis')} options={[...fromLabels(ANALYSIS_STAGE_LABEL, ['unknown']), { v: NONE, l: 'Não informado' }]} />
        <Group legend="Contrato" value={d.contract} onChange={multi('contract')} options={withNone(facets.contract)} />
        <Group legend="Modalidade" value={d.mode} onChange={multi('mode')} options={withNone(facets.mode)} />
        <Group legend="Nível" value={d.level} onChange={multi('level')} options={withNone(facets.level)} />
        {facets.priority.length > 0 && <Group legend="Prioridade" value={d.priority} onChange={multi('priority')} options={withNone(facets.priority)} />}
        {facets.tech.length > 0 && <Group legend="Tecnologias" value={d.tech} onChange={multi('tech')} options={facets.tech.map((t) => ({ v: t, l: t }))} />}
        <fieldset className="mb-4">
          <legend className="mb-1 text-sm font-semibold">Outros</legend>
          {([['next', 'Com próxima ação ou notas'], ['noresend', 'Marcadas “Não reenviar”'], ['dup', 'Possíveis duplicatas']] as const).map(([k, l]) => (
            <label key={k} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={d[k]} onChange={(e) => set(k, e.target.checked)} />{l}</label>
          ))}
        </fieldset>
        <div className="sticky bottom-0 flex gap-2 bg-card pt-2">
          <button type="button" className={`${btnGhost} flex-1`} onClick={() => onApply({ ...d, avail: [], stage: [], analysis: [], contract: [], mode: [], level: [], tech: [], priority: [], dup: false, next: false, noresend: false, page: 1 })}>Limpar</button>
          <button type="submit" className={`${btnPrimary} flex-1`}>Aplicar</button>
        </div>
      </form>
    </Modal>
  );
}
