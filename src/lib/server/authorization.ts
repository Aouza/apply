import type { CollectionKey } from '../domain/types';
import type { NotionPage } from '../notion/types';

export const normId = (s: string | null | undefined) => (s ?? '').replace(/-/g, '').toLowerCase();
export const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s);

export interface AllowedSource { collection: CollectionKey; dataSourceId: string; databaseId?: string | null }

/**
 * A página pertence a uma das três fontes permitidas? Retorna a coleção ou null.
 * Nunca confia em parent enviado pelo navegador: o `parent` vem da resposta do Notion.
 */
export function collectionOfPage(page: Pick<NotionPage, 'parent'>, allowed: AllowedSource[]): AllowedSource | null {
  const ds = normId(page.parent?.data_source_id);
  const db = normId(page.parent?.database_id);
  for (const a of allowed) {
    if (ds && ds === normId(a.dataSourceId)) return a;
    if (!ds && db && a.databaseId && db === normId(a.databaseId)) return a;
  }
  return null;
}

/** Autorização do usuário: ID numérico imutável do GitHub. */
export function isAllowedUser(githubId: string | number | null | undefined, allowed: string | null): boolean {
  if (githubId == null || !allowed) return false;
  return String(githubId) === allowed;
}

/** Origem das mutações: compara Origin com o host da aplicação. */
export function isSameOrigin(origin: string | null, host: string | null, appUrl: string | null): boolean {
  if (!origin) return false;
  try {
    const o = new URL(origin);
    if (appUrl && o.origin === new URL(appUrl).origin) return true;
    return !!host && o.host === host;
  } catch { return false; }
}
