/* Somente leitura. Mostra o plano aditivo (normalmente vazio: o esquema de produção já está pronto). Não escreve. */
import { computePlan } from '../src/lib/notion/schema-plan';
import { loadEnv, readSchema } from './_env.mts';

loadEnv();
const { id, schema } = await readSchema();
const plan = computePlan(schema);
console.log('# Plano de preparação aditiva do esquema (NÃO aplicado)\n');
console.log(`## ${schema.title} (${id})`);
if (!plan.length) console.log('Nada a acrescentar: o esquema da base central já está completo. Não rode migração nem backfill.');
for (const a of plan) {
  if (a.kind === 'add_property') console.log(`- ADICIONAR propriedade "${a.name}" (${a.type})${a.options ? ` com opções: ${a.options.join(' | ')}` : ''}`);
  else if (a.kind === 'add_options') console.log(`- ACRESCENTAR opções em "${a.name}": ${a.options.join(' | ')}`);
  else console.log(`- ATENÇÃO "${a.name}" existe como ${a.actual}, esperado ${a.expected}. Nada será alterado (tipos existentes são preservados).`);
}
