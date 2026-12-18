'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { signOut } from 'next-auth/react';
import { fetchJson } from '@/components/api';
import { Banner, Loading } from '@/components/feedback/feedback';
import { formatInstant } from '@/lib/domain/text';
import { btnGhost } from '@/components/ui';

interface Diag {
  mode: 'real' | 'demo'; fetchedAt: string; complete: boolean;
  source: { status: string; dataSourceId: string | null; schemaTitle: string | null; fetchedAt: string | null; error: { message: string } | null; recordCount: number | null; fieldsFound: string[]; fieldsMissing: string[]; classificationMissing: string[]; schemaPlan: { kind: string; name: string }[]; editable: Record<string, boolean> };
}
const STATUS: Record<string, string> = { ok: 'conectada', stale: 'desatualizada (última leitura completa mantida)', error: 'erro', unconfigured: 'não configurada' };

export function Settings({ demoBypass }: { demoBypass: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['diagnostics'], queryFn: () => fetchJson<Diag>('/api/diagnostics') });
  const s = q.data?.source;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Configurações e diagnóstico</h1>
      {q.isLoading && <Loading />}
      {q.error && <Banner tone="error" title="Diagnóstico indisponível">{(q.error as Error).message}</Banner>}
      {q.data && s && (
        <>
          <p className="text-sm">Modo: <strong>{q.data.mode === 'demo' ? 'Demonstração (dados fictícios)' : 'Real (Notion)'}</strong> · atualizado {formatInstant(q.data.fetchedAt)}</p>
          <section className="rounded-xl border border-line bg-card p-4" aria-label="Fonte única">
            <h2 className="font-bold">Base central <span className="text-sm font-normal text-muted">— {s.schemaTitle ?? 'sem esquema'}</span></h2>
            <p className="text-sm">Conexão: <strong>{STATUS[s.status] ?? s.status}</strong>{s.recordCount !== null && ` · ${s.recordCount} registros`}</p>
            {s.error && <p className="text-sm text-red-800">{s.error.message}</p>}
            <p className="mt-2 text-xs font-semibold">Esquema esperado</p>
            <p className="text-sm">{s.schemaPlan.length === 0 ? 'Completo: nenhuma propriedade ou opção a acrescentar.' : `Pendente (apenas acréscimos): ${s.schemaPlan.map((a) => a.name).join(', ')}.`}</p>
            <p className="mt-2 text-xs font-semibold">Campos esperados ausentes (informativo)</p>
            <p className="text-sm">{s.fieldsMissing.length ? s.fieldsMissing.join(', ') : 'Nenhum'}</p>
            {s.classificationMissing.length > 0 && <p className="text-sm text-amber-900">Classificação sem campo: {s.classificationMissing.join(', ')} — os perfis dependentes mostram “—”.</p>}
            <p className="mt-2 text-xs font-semibold">Edição habilitada</p>
            <ul className="flex flex-wrap gap-1 text-xs">{Object.entries(s.editable).map(([k, v]) => <li key={k} className={`rounded border px-1.5 py-0.5 ${v ? 'border-green-300 bg-green-50' : 'border-dashed border-slate-400 text-muted'}`}>{k}: {v ? 'sim' : 'campo não configurado'}</li>)}</ul>
            <details className="mt-2 text-xs"><summary className="min-h-11 cursor-pointer py-3">Propriedades encontradas ({s.fieldsFound.length})</summary>{s.fieldsFound.join(', ')}</details>
          </section>
        </>
      )}
      <section className="rounded-xl border border-line bg-card p-4 text-sm">
        <h2 className="font-bold">Instalação como app</h2>
        <p>Android/Chrome: menu ⋮ → “Instalar app”. iPhone/iPad (Safari): Compartilhar → “Adicionar à Tela de Início”. O comportamento difere entre plataformas; offline só mostra uma tela de aviso (sem dados).</p>
      </section>
      {!demoBypass && <button className={btnGhost} onClick={async () => { qc.clear(); await signOut({ callbackUrl: '/login' }); }}>Sair</button>}
      <p className="text-xs text-muted">Tokens do Notion e do login vivem apenas no servidor; nenhum campo de token existe no navegador.</p>
    </div>
  );
}
