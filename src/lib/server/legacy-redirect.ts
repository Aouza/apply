import { redirect } from 'next/navigation';

/** Parâmetros das abas antigas que continuam válidos no novo modelo. Os demais (avail, stage, analysis, priority) mudaram de significado e são descartados. */
const COMPATIBLE = ['q', 'page', 'sort', 'contract', 'mode', 'level', 'tech', 'dup', 'next', 'noresend'];

export function redirectLegacy(path: string, recorte: string | null, sp: Record<string, string | string[] | undefined>): never {
  const u = new URLSearchParams();
  if (recorte) u.set('recorte', recorte);
  for (const k of COMPATIBLE) {
    const v = sp[k];
    const val = Array.isArray(v) ? v[0] : v;
    if (val) u.set(k, val);
  }
  const qs = u.toString();
  redirect(qs ? `${path}?${qs}` : path);
}
