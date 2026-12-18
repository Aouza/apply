/** Minúsculas, sem acentos, espaços colapsados — usado em busca e deduplicação. */
export function fold(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHttpUrl(u: string | null | undefined): u is string {
  if (!u) return false;
  try {
    const p = new URL(u);
    return p.protocol === 'http:' || p.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Retorna a URL somente se for http(s); caso contrário null (bloqueia javascript:, data: etc.). */
export function safeUrl(u: string | null | undefined): string | null {
  return isHttpUrl(u) ? u : null;
}

/** Hoje como data civil no fuso de São Paulo. */
export function todayCivil(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return parts; // en-CA => YYYY-MM-DD
}

const civilRe = /^\d{4}-\d{2}-\d{2}$/;
export function isCivilDate(s: string): boolean {
  if (!civilRe.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Data civil → dd/mm/aaaa sem passar por fuso. */
export function formatCivil(s: string | null): string {
  if (!s) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

export function formatInstant(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
  }).format(d);
}
