/* Aplica o plano aditivo SOMENTE em bases de teste. Exige --env explícito, --confirm e confirmação digitada.
   Recusa a base central de produção (o esquema dela já está pronto; não há migração a executar). */
import { createInterface } from 'node:readline/promises';
import { Client } from '@notionhq/client';
import { actionsToUpdatePayload, computePlan } from '../src/lib/notion/schema-plan';
import { PRODUCTION_DATA_SOURCES, loadEnv, provider, readSchema } from './_env.mts';

if (!process.argv.some((a) => a.startsWith('--env='))) { console.error('Informe o destino explicitamente: --env=.env.test'); process.exit(2); }
if (!process.argv.includes('--confirm')) { console.error('Adicione --confirm para prosseguir (ainda haverá confirmação digitada).'); process.exit(2); }
loadEnv();
provider();
const { id, schema } = await readSchema();
if (PRODUCTION_DATA_SOURCES.includes(id) && process.env.ALLOW_PRODUCTION_SCHEMA_APPLY !== 'yes') {
  console.error('Recusado: esta é a base central de PRODUÇÃO e o esquema já está pronto. Nada a aplicar.');
  process.exit(3);
}
const plan = computePlan(schema).filter((a) => a.kind !== 'type_mismatch');
console.log(`${schema.title}: ${plan.length} alteração(ões) aditiva(s)`);
if (!plan.length) process.exit(0);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ans = await rl.question('Digite APLICAR para executar: ');
rl.close();
if (ans.trim() !== 'APLICAR') { console.log('Cancelado.'); process.exit(1); }
const client = new Client({ auth: process.env.NOTION_TOKEN, notionVersion: process.env.NOTION_API_VERSION } as any) as any;
await client.dataSources.update({ data_source_id: id, properties: actionsToUpdatePayload(schema, plan) });
console.log('Aplicado.');
