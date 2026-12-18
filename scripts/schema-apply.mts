/* Aplica o plano aditivo. Exige --env explícito e confirmação digitada no terminal.
   Recusa as fontes de produção, salvo ALLOW_PRODUCTION_SCHEMA_APPLY=yes (não recomendado: entregue o plano para revisão). */
import { createInterface } from 'node:readline/promises';
import { actionsToUpdatePayload, computePlan } from '../src/lib/notion/schema-plan';
import { PRODUCTION_DATA_SOURCES, loadEnv, provider, readSchemas } from './_env.mts';
 
import { Client } from '@notionhq/client';

if (!process.argv.some((a) => a.startsWith('--env='))) { console.error('Informe o destino explicitamente: --env=.env.test'); process.exit(2); }
if (!process.argv.includes('--confirm')) { console.error('Adicione --confirm para prosseguir (ainda haverá confirmação digitada).'); process.exit(2); }
loadEnv();
provider();
const res = await readSchemas();
const prod = res.filter((r) => PRODUCTION_DATA_SOURCES.includes(r.id));
if (prod.length && process.env.ALLOW_PRODUCTION_SCHEMA_APPLY !== 'yes') {
  console.error(`Recusado: ${prod.map((p) => p.collection).join(', ')} são fontes de PRODUÇÃO. Revise o plano (pnpm schema:plan) e peça aprovação de Alison.`);
  process.exit(3);
}
const plans = res.map((r) => ({ ...r, plan: computePlan(r.collection, r.schema).filter((a) => a.kind !== 'type_mismatch') }));
for (const p of plans) console.log(`${p.collection}: ${p.plan.length} alteração(ões) aditiva(s)`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ans = await rl.question('Digite APLICAR para executar: ');
rl.close();
if (ans.trim() !== 'APLICAR') { console.log('Cancelado.'); process.exit(1); }
 
const client = new Client({ auth: process.env.NOTION_TOKEN, notionVersion: process.env.NOTION_API_VERSION } as any) as any;
for (const p of plans) {
  if (!p.plan.length) continue;
  await client.dataSources.update({ data_source_id: p.id, properties: actionsToUpdatePayload(p.schema, p.plan) });
  console.log(`${p.collection}: aplicado.`);
}
