import { safeUrl } from '../domain/text';
import type { NotionBlock, NotionProvider, RichTextItem } from '../notion/types';

export interface Span { t: string; href?: string; bold?: boolean; code?: boolean }
export interface BlockDTO {
  id: string;
  kind: 'p' | 'h1' | 'h2' | 'h3' | 'li' | 'oli' | 'todo' | 'quote' | 'divider' | 'unsupported';
  text: Span[];
  checked?: boolean;
  children?: BlockDTO[];
  unsupportedType?: string;
}

const KIND: Record<string, BlockDTO['kind']> = {
  paragraph: 'p', heading_1: 'h1', heading_2: 'h2', heading_3: 'h3', bulleted_list_item: 'li',
  numbered_list_item: 'oli', to_do: 'todo', quote: 'quote', callout: 'quote', divider: 'divider',
};

function spans(rt: unknown): Span[] {
  if (!Array.isArray(rt)) return [];
  return (rt as RichTextItem[]).map((r) => ({
    t: r.plain_text ?? '',
    href: safeUrl(r.href ?? undefined) ?? undefined,
    bold: r.annotations?.bold || undefined,
    code: r.annotations?.code || undefined,
  }));
}

/** Converte blocos em DTO seguro (texto puro + links http/https). Nunca HTML bruto. */
export async function loadBlocks(provider: NotionProvider, pageId: string, opts: { maxDepth?: number; maxCalls?: number } = {}) {
  const maxDepth = opts.maxDepth ?? 2;
  let calls = 0;
  const max = opts.maxCalls ?? 15;
  let truncated = false;
  let unsupported = false;

  async function walk(id: string, depth: number): Promise<BlockDTO[]> {
    const raw: NotionBlock[] = await provider.listBlockChildren(id);
    const out: BlockDTO[] = [];
    for (const b of raw) {
      const kind = KIND[b.type];
      const body = (b[b.type] ?? {}) as { rich_text?: unknown; checked?: boolean };
      const dto: BlockDTO = kind
        ? { id: b.id, kind, text: spans(body.rich_text), checked: b.type === 'to_do' ? !!body.checked : undefined }
        : { id: b.id, kind: 'unsupported', text: [], unsupportedType: b.type };
      if (!kind) unsupported = true;
      if (kind && b.has_children) {
        if (depth < maxDepth && calls < max) { calls++; dto.children = await walk(b.id, depth + 1); } else truncated = true;
      }
      out.push(dto);
    }
    return out;
  }
  const blocks = await walk(pageId, 1);
  return { blocks, partial: truncated || unsupported };
}
