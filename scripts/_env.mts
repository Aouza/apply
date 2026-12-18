import { createRealProvider } from '../src/lib/notion/real-provider';
import { buildFieldMap } from '../src/lib/notion/fields';
import type { DataSourceSchema } from '../src/lib/notion/types';

/** Base central (produção). As quatro fontes antigas estão aposentadas e nunca são lidas. */
export const CENTRAL_DATA_SOURCE = '4251ca8e-ab2e-8170-99dd-000b1d327957';
export const PRODUCTION_DATA_SOURCES = [CENTRAL_DATA_SOURCE];

export function loadEnv(): void {
  const file = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '.env.local';
  try { process.loadEnvFile(file); } catch { /* usa variáveis do ambiente */ }
}

export function sourceId(): string {
  const e = process.env;
  const id = (e.NOTION_DATA_SOURCE_ID ?? e.NOTION_FRONTEND_DATA_SOURCE_ID ?? '').trim();
  if (!id) { console.error('NOTION_DATA_SOURCE_ID ausente (ID da base central).'); process.exit(2); }
  return id;
}

export function provider() {
  if (!process.env.NOTION_TOKEN) { console.error('NOTION_TOKEN ausente (use .env.local ou --env=arquivo).'); process.exit(2); }
  return createRealProvider({ token: process.env.NOTION_TOKEN, version: process.env.NOTION_API_VERSION });
}

export async function readSchema(): Promise<{ id: string; schema: DataSourceSchema }> {
  const id = sourceId();
  return { id, schema: await provider().retrieveSchema(id) };
}
export { buildFieldMap };
