import { Client } from '@notionhq/client';
import { createLimiter, withRetry } from './resilience';
import type { DataSourceSchema, NotionBlock, NotionPage, NotionProvider, SchemaProperty } from './types';

interface Opts { token: string; version?: string; timeoutMs?: number; fetch?: typeof fetch; minIntervalMs?: number }

 
export function createRealProvider({ token, version, timeoutMs = 30_000, fetch: f, minIntervalMs = 350 }: Opts): NotionProvider {
  // Leituras: o SDK já respeita Retry-After em 429; somamos retry limitado a 5xx.
  const read = new Client({ auth: token, notionVersion: version, timeoutMs, maxRetries: 2, ...(f ? { fetch: f } : {}) } as any) as any;
  // Escritas: sem retry automático (reconciliação é feita pelo serviço).
  const write = new Client({ auth: token, notionVersion: version, timeoutMs, maxRetries: 0, ...(f ? { fetch: f } : {}) } as any) as any;
  const limit = createLimiter({ concurrency: 2, minIntervalMs });
  const q = <T>(fn: () => Promise<T>) => limit(() => withRetry(fn));

  return {
    mode: 'real',
    async retrieveSchema(id): Promise<DataSourceSchema> {
      const r: any = await q<any>(() => read.dataSources.retrieve({ data_source_id: id }));
      const properties: Record<string, SchemaProperty> = {};
      for (const [name, p] of Object.entries<any>(r.properties ?? {})) {
        const opts = p.select?.options ?? p.status?.options ?? p.multi_select?.options;
        properties[name] = { id: p.id, name: p.name ?? name, type: p.type, options: opts?.map((o: any) => o.name) };
      }
      const title = Array.isArray(r.title) ? r.title.map((t: any) => t.plain_text).join('') : id;
      return { id, title, properties };
    },
    async queryAll(id) {
      const pages: NotionPage[] = [];
      let cursor: string | undefined;
      do {
        const r: any = await q<any>(() => read.dataSources.query({ data_source_id: id, start_cursor: cursor, page_size: 100 }));
        for (const p of r.results ?? []) if (p.object === 'page' && p.properties && !p.in_trash && !p.archived) pages.push(p as NotionPage);
        cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
      } while (cursor);
      return pages;
    },
    retrievePage: (pageId) => q(() => read.pages.retrieve({ page_id: pageId })) as Promise<NotionPage>,
    updatePage: (pageId, properties) => limit(() => write.pages.update({ page_id: pageId, properties })) as Promise<NotionPage>,
    async listBlockChildren(blockId) {
      const out: NotionBlock[] = [];
      let cursor: string | undefined;
      do {
        const r: any = await q<any>(() => read.blocks.children.list({ block_id: blockId, start_cursor: cursor, page_size: 100 }));
        out.push(...(r.results ?? []));
        cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
      } while (cursor);
      return out;
    },
  };
}
