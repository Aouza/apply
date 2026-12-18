'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { fetchJson, ApiClientError } from '@/components/api';
import { btnGhost } from '@/components/ui';

export function SyncButton() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => fetchJson('/api/sync', { method: 'POST', body: '{}' }),
    onSuccess: async () => { setMsg('Atualizado.'); await qc.invalidateQueries(); },
    onError: (e: unknown) => setMsg(e instanceof ApiClientError ? e.message : 'Falha ao atualizar.'),
  });
  return (
    <div className="flex flex-col items-end">
      <button type="button" className={btnGhost} onClick={() => { setMsg(null); m.mutate(); }} disabled={m.isPending} aria-label="Atualizar dados do Notion">
        <RefreshCw aria-hidden className={`size-4 ${m.isPending ? 'animate-spin' : ''}`} />Atualizar
      </button>
      <span role="status" className="text-xs text-muted">{msg}</span>
    </div>
  );
}
