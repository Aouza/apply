/* Somente leitura. Gera o plano aditivo (spec §10) para revisão. Não escreve. */
import { computePlan } from '../src/lib/notion/schema-plan';
import { loadEnv, readSchemas } from './_env.mts';

loadEnv();
const res = await readSchemas();
console.log('# Plano de preparação aditiva do esquema (NÃO aplicado)\n');
for (const { collection, id, schema } of res) {
  const plan = computePlan(collection, schema);
  console.log(`## ${collection} — ${schema.title} (${id})`);
  if (!plan.length) console.log('Nada a acrescentar.');
  for (const a of plan) {
    if (a.kind === 'add_property') console.log(`- ADICIONAR propriedade "${a.name}" (${a.type})${a.options ? ` com opções: ${a.options.join(' | ')}` : ''}`);
    else if (a.kind === 'add_options') console.log(`- ACRESCENTAR opções em "${a.name}": ${a.options.join(' | ')}`);
    else console.log(`- ATENÇÃO "${a.name}" existe como ${a.actual}, esperado ${a.expected}. Nada será alterado (tipos existentes são preservados).`);
  }
  console.log('');
}
console.log('Para aplicar SOMENTE em bases de teste: pnpm schema:apply --env=.env.test --confirm');
