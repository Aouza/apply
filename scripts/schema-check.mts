/* Somente leitura. Mostra campos encontrados/ausentes por fonte. */
import { EXPECTED_TODAY, FIELD_DEFS, buildFieldMap, type FieldKey } from '../src/lib/notion/fields';
import { loadEnv, readSchemas } from './_env.mts';

loadEnv();
const res = await readSchemas();
for (const { collection, id, schema } of res) {
  const map = buildFieldMap(schema);
  const missing = EXPECTED_TODAY[collection].filter((k) => !map[k]);
  const extra = (Object.keys(FIELD_DEFS) as FieldKey[]).filter((k) => map[k] && !EXPECTED_TODAY[collection].includes(k));
  console.log(`\n## ${collection} — ${schema.title} (${id})`);
  console.log(`Propriedades reais: ${Object.values(schema.properties).map((p) => `${p.name}:${p.type}`).join(', ')}`);
  console.log(`Esperadas hoje e ausentes: ${missing.map((k) => FIELD_DEFS[k].label).join(', ') || 'nenhuma'}`);
  console.log(`Campos novos já presentes: ${extra.map((k) => FIELD_DEFS[k].label).join(', ') || 'nenhum'}`);
}
console.log('\nNenhuma escrita realizada.');
