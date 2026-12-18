import type { DuplicateRef, JobRecord } from './types';
import { fold } from './text';

const TRACKING = /^(utm_.*|fbclid|gclid|msclkid|ref|refid|referrer|trk|trackingid|tracking_id|src|source|campaign|mc_.*|_hsenc|_hsmi|igshid|sid)$/i;
const GENERIC_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:login|signin|sign-in|careers?|carreiras?|jobs?|vagas?|trabalhe-conosco|apply)?\/?$/i;

/** URL canônica para comparação; null para destinos genéricos (login/carreiras) ou inválidos. */
export function canonicalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const kept = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  const path = u.pathname.replace(/\/+$/, '') || '/';
  if (GENERIC_PATH.test(path) && kept.length === 0) return null;
  const qs = kept.map(([k, v]) => `${k}=${v}`).join('&');
  return `${host}${path}${qs ? `?${qs}` : ''}`;
}

const cleanId = (s: string | null) => fold(s).replace(/[^a-z0-9]/g, '');
const titleKey = (s: string) =>
  fold(s).replace(/\(.*?\)/g, ' ').replace(/\b(pleno|senior|junior|sr|pl|jr|remoto|hibrido|presencial)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export interface DuplicateGroup { pageIds: string[]; strength: 'strong' | 'review'; reason: string }

/**
 * Detecta suspeitas de duplicidade. Nunca altera, funde ou apaga registros.
 * Mesmo pageId é colapsado antes (um registro por pageId).
 */
export function detectDuplicates(input: JobRecord[]): { records: JobRecord[]; groups: DuplicateGroup[]; uniqueEstimate: number; uncertain: boolean } {
  const byId = new Map<string, JobRecord>();
  for (const r of input) if (!byId.has(r.pageId)) byId.set(r.pageId, r);
  const records = [...byId.values()];

  const refs = new Map<string, Map<string, DuplicateRef>>();
  const add = (a: JobRecord, b: JobRecord, strength: 'strong' | 'review', reason: string) => {
    const m = refs.get(a.pageId) ?? new Map<string, DuplicateRef>();
    const prev = m.get(b.pageId);
    if (!prev || (prev.strength === 'review' && strength === 'strong')) {
      m.set(b.pageId, { pageId: b.pageId, title: b.title, company: b.company, collection: b.collection, notionUrl: b.notionUrl, strength, reason });
    }
    refs.set(a.pageId, m);
  };

  const groups: DuplicateGroup[] = [];
  const strongParent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (strongParent.get(r) && strongParent.get(r) !== r) r = strongParent.get(r)!; return r; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) strongParent.set(rb, ra); };
  records.forEach((r) => strongParent.set(r.pageId, r.pageId));

  const bucket = (keyOf: (r: JobRecord) => string | null, strength: 'strong' | 'review', reason: string, skip?: (a: JobRecord, b: JobRecord) => boolean) => {
    const m = new Map<string, JobRecord[]>();
    for (const r of records) { const k = keyOf(r); if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(r); }
    for (const list of m.values()) {
      if (list.length < 2) continue;
      const linked: JobRecord[] = [];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!, b = list[j]!;
        if (skip?.(a, b)) continue;
        add(a, b, strength, reason); add(b, a, strength, reason);
        if (strength === 'strong') union(a.pageId, b.pageId);
        linked.push(a, b);
      }
      if (linked.length) groups.push({ pageIds: [...new Set(linked.map((x) => x.pageId))], strength, reason });
    }
  };

  // 2a. URL canônica de candidatura (ou da fonte, se for o destino da vaga)
  bucket((r) => canonicalUrl(r.applicationUrl), 'strong', 'Mesma URL de candidatura');
  // 2b. Identificador externo + empresa (identificador sozinho pode colidir entre empresas)
  bucket((r) => { const id = cleanId(r.externalIdentifier); const c = fold(r.company); return id.length >= 4 && c ? `${c}|${id}` : null; }, 'strong', 'Mesmo identificador externo na mesma empresa');
  // 3. Empresa + cargo semelhante — só revisão. Identificadores diferentes e presentes => vagas distintas.
  bucket((r) => { const c = fold(r.company); const t = titleKey(r.title); return c && t ? `${c}|${t}` : null; }, 'review', 'Mesma empresa e cargo semelhante',
    (a, b) => { const ia = cleanId(a.externalIdentifier), ib = cleanId(b.externalIdentifier); return !!ia && !!ib && ia !== ib; });

  const out = records.map((r) => ({ ...r, duplicates: [...(refs.get(r.pageId)?.values() ?? [])] }));
  const roots = new Set(records.map((r) => find(r.pageId)));
  const uncertain = out.some((r) => r.duplicates.some((d) => d.strength === 'review'));
  return { records: out, groups, uniqueEstimate: roots.size, uncertain };
}
