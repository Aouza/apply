import { z } from 'zod';
import type { EditKey } from '../domain/types';
import { isCivilDate } from '../domain/text';
import type { FieldMap, ResolvedField } from './fields';
import { EDIT_TARGET, NOT_CONFIGURED } from './adapter';

export const MAX_TEXT = 8000;

/** Allowlist de campos aceitos no PATCH. */
export const patchChangesSchema = z.object({
  nextAction: z.string().max(MAX_TEXT).nullable().optional(),
  notes: z.string().max(MAX_TEXT).nullable().optional(),
  availability: z.string().max(100).nullable().optional(),
  applicationStage: z.string().max(100).nullable().optional(),
  queue: z.string().max(100).nullable().optional(),
  dependsOn: z.string().max(100).nullable().optional(),
  pendencyDetail: z.string().max(MAX_TEXT).nullable().optional(),
  pendencyReasons: z.array(z.string().max(100)).max(20).optional(),
  doNotResubmit: z.boolean().optional(),
}).strict();
export type PatchChanges = z.infer<typeof patchChangesSchema>;

export class WriteMappingError extends Error {
  constructor(public code: 'FIELD_NOT_CONFIGURED' | 'INVALID_OPTION' | 'INVALID_VALUE' | 'NOT_EDITABLE', message: string, public field?: string) { super(message); }
}

/** Notion limita cada objeto de texto a 2000 caracteres. */
export function richTextPayload(text: string | null) {
  if (!text) return [];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += 2000) chunks.push(text.slice(i, i + 2000));
  return chunks.map((content) => ({ type: 'text', text: { content } }));
}

export function encode(f: ResolvedField, v: unknown, key: string): unknown {
  switch (f.type) {
    case 'rich_text': return { rich_text: richTextPayload(v == null ? null : String(v)) };
    case 'checkbox': return { checkbox: v === true };
    case 'url': return { url: v ? String(v) : null };
    case 'date':
      if (v == null || v === '') return { date: null };
      if (typeof v !== 'string' || !isCivilDate(v)) throw new WriteMappingError('INVALID_VALUE', `Data inválida em ${f.name}.`, key);
      return { date: { start: v } };
    case 'select': case 'status': {
      if (v == null || v === '') return { [f.type]: null };
      const name = String(v);
      const match = f.options.find((o) => o.toLowerCase() === name.toLowerCase());
      if (!match) throw new WriteMappingError('INVALID_OPTION', `Opção "${name}" não existe em ${f.name}.`, key);
      return { [f.type]: { name: match } };
    }
    case 'multi_select': {
      const names = Array.isArray(v) ? v.map(String) : v == null || v === '' ? [] : [String(v)];
      const out: string[] = [];
      for (const n of names) {
        const match = f.options.find((o) => o.toLowerCase() === n.toLowerCase());
        if (!match) throw new WriteMappingError('INVALID_OPTION', `Opção "${n}" não existe em ${f.name}.`, key);
        if (!out.includes(match)) out.push(match);
      }
      return { multi_select: out.map((name) => ({ name })) };
    }
    default: throw new WriteMappingError('NOT_EDITABLE', `Tipo ${f.type} não suportado para escrita.`, key);
  }
}

/**
 * Converte mudanças → payload de properties do Notion, só dos campos tocados e existentes no esquema real.
 * Etapa "Enviada" só é gravada pelo fluxo de registro de envio (com evidência), nunca pelo PATCH genérico.
 */
export function buildUpdateProperties(map: FieldMap, changes: Partial<Record<EditKey, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    const key = k as EditKey;
    const field = map[EDIT_TARGET[key]];
    if (!field) throw new WriteMappingError('FIELD_NOT_CONFIGURED', `${NOT_CONFIGURED}: ${k}.`, k);
    if (key === 'applicationStage' && typeof v === 'string' && v.trim().toLowerCase() === 'enviada') {
      throw new WriteMappingError('NOT_EDITABLE', 'Para marcar como Enviada use "Registrar envio" (exige evidência).', k);
    }
    out[field.name] = encode(field, v, k);
  }
  return out;
}
