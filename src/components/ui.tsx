'use client';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export const btn = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
export const btnPrimary = `${btn} bg-accent text-white hover:brightness-110`;
export const btnGhost = `${btn} border border-line bg-white text-ink hover:bg-slate-50`;
export const input = 'min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base';

/** Diálogo nativo: prende o foco, fecha com Esc e devolve o foco ao elemento que o abriu. */
export function Modal({ open, onClose, title, children, sheet = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) { opener.current = document.activeElement; d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onClose={() => { onClose(); (opener.current as HTMLElement | null)?.focus?.(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={`${sheet ? 'mt-auto mb-0 w-full max-w-lg rounded-t-2xl sm:m-auto sm:rounded-2xl' : 'm-auto w-[min(92vw,34rem)] rounded-2xl'} bg-card p-0 text-ink shadow-xl`}
    >
      {open && (
        <div className="max-h-[85dvh] overflow-y-auto p-4 safe-b">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="modal-title" className="text-lg font-bold">{title}</h2>
            <button type="button" onClick={onClose} className={btnGhost} aria-label="Fechar"><X aria-hidden className="size-5" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
