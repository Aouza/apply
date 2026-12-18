import { createRealProvider } from '../src/lib/notion/real-provider';
import { buildFieldMap } from '../src/lib/notion/fields';
import type { CollectionKey } from '../src/lib/domain/types';
import type { DataSourceSchema } from '../src/lib/notion/types';

export const PRODUCTION_DATA_SOURCES = [
  '4251ca8e-ab2e-8170-99dd-000b1d327957',
  '4391ca8e-ab2e-811b-940c-000be143ae7c',
  '4391ca8e-ab2e-81ce-8a7a-000b51086c7f',
];

export function loadEnv(): void {
  const file = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '.env.local';
  try { process.loadEnvFile(file); } catch { /* usa variáveis do ambiente */ }
}

export function sources() {
  const e = process.env;
  return ([
    ['frontend', e.NOTION_FRONTEND_DATA_SOURCE_ID],
    ['fullstack', e.NOTION_FULLSTACK_DATA_SOURCE_ID],
    ['future', e.NOTION_FUTURE_DATA_SOURCE_ID],
    ['mobile', e.NOTION_MOBILE_DATA_SOURCE_ID],
    ['senior', e.NOTION_SENIOR_DATA_SOURCE_ID],
  ] as [CollectionKey, string | undefined][]).filter(([c, id]) => id || !['mobile', 'senior'].includes(c));
}

export function provider() {
  if (!process.env.NOTION_TOKEN) { console.error('NOTION_TOKEN ausente (use .env.local ou --env=arquivo).'); process.exit(2); }
  return createRealProvider({ token: process.env.NOTION_TOKEN, version: process.env.NOTION_API_VERSION });
}

export async function readSchemas(): Promise<{ collection: CollectionKey; id: string; schema: DataSourceSchema }[]> {
  const p = provider();
  const out = [];
  for (const [collection, id] of sources()) {
    if (!id) { console.error(`ID da fonte ${collection} ausente.`); process.exit(2); }
    out.push({ collection, id, schema: await p.retrieveSchema(id) });
  }
  return out;
}
export { buildFieldMap };
