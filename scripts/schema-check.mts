/* Somente leitura. Confere a base central: campos esperados, classificação e plano aditivo. */
import { EXPECTED_FIELDS, FIELD_DEFS, buildFieldMap, missingClassification } from '../src/lib/notion/fields';
import { computePlan } from '../src/lib/notion/schema-plan';
import { loadEnv, readSchema } from './_env.mts';

loadEnv();
const { id, schema } = await readSchema();
const map = buildFieldMap(schema);
const missing = EXPECTED_FIELDS.filter((k) => !map[k]);
console.log(`\n## ${schema.title} (${id})`);
console.log(`Propriedades reais: ${Object.values(schema.properties).map((p) => `${p.name}:${p.type}`).join(', ')}`);
console.log(`Campos esperados ausentes: ${missing.map((k) => FIELD_DEFS[k].label).join(', ') || 'nenhum'}`);
console.log(`Classificação sem campo: ${missingClassification(map).join(', ') || 'nenhuma'}`);
const plan = computePlan(schema);
console.log(`Plano aditivo: ${plan.length ? plan.map((a) => `${a.kind} ${a.name}`).join('; ') : 'vazio (esquema pronto)'}`);
console.log('\nNenhuma escrita realizada.');
