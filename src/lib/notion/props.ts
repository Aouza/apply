import type { NotionPage, NotionProperty, RichTextItem } from './types';
import type { ResolvedField } from './fields';

/** Une todos os segmentos preservando quebras de linha. */
export function joinRich(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return (items as RichTextItem[]).map((t) => t.plain_text ?? '').join('');
}

export function getProp(page: NotionPage, field: ResolvedField | undefined): NotionProperty | undefined {
  if (!field) return undefined;
  const byName = page.properties[field.name];
  if (byName && (!byName.id || byName.id === field.id)) return byName;
  // renomeada: procurar por ID
  return Object.values(page.properties).find((p) => p.id === field.id) ?? byName;
}

/** Leitura genérica como texto; vazio => null. */
export function readText(p: NotionProperty | undefined): string | null {
  if (!p) return null;
  let v: string | null = null;
  switch (p.type) {
    case 'title': v = joinRich(p.title); break;
    case 'rich_text': v = joinRich(p.rich_text); break;
    case 'select': case 'status': v = (p[p.type] as { name?: string } | null)?.name ?? null; break;
    case 'multi_select': v = ((p.multi_select as { name: string }[]) ?? []).map((o) => o.name).join(', '); break;
    case 'url': v = (p.url as string | null) ?? null; break;
    case 'email': v = (p.email as string | null) ?? null; break;
    case 'number': v = p.number == null ? null : String(p.number); break;
    case 'formula': { const f = p.formula as { type?: string; string?: string | null } | undefined; v = f?.type === 'string' ? f.string ?? null : null; break; }
    default: v = null;
  }
  return v && v.trim() !== '' ? v : null;
}

/** Data civil (YYYY-MM-DD) — usa os 10 primeiros caracteres, sem converter fuso. */
export function readDate(p: NotionProperty | undefined): string | null {
  if (!p || p.type !== 'date') return null;
  const start = (p.date as { start?: string } | null)?.start;
  return start ? start.slice(0, 10) : null;
}

/** null quando a propriedade não existe (não confundir ausência com "false"). */
export function readCheckbox(p: NotionProperty | undefined): boolean | null {
  if (!p || p.type !== 'checkbox') return null;
  return p.checkbox === true;
}

export function readTechnologies(p: NotionProperty | undefined): string[] {
  if (!p) return [];
  const raw = p.type === 'multi_select' ? ((p.multi_select as { name: string }[]) ?? []).map((o) => o.name) : (readText(p) ?? '').split(/[,;/|\n]+/);
  const seen = new Set<string>();
  return raw.map((s) => s.trim()).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}

/** Opções de uma multi-seleção (vazio => []). Retorna null quando a propriedade não existe. */
export function readMulti(p: NotionProperty | undefined): string[] | null {
  if (!p) return null;
  if (p.type === 'multi_select') return ((p.multi_select as { name: string }[]) ?? []).map((o) => o.name);
  const t = readText(p);
  return t ? t.split(/\s*,\s*/).filter(Boolean) : [];
}
