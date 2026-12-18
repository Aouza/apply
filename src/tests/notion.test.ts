import { describe, expect, it, vi } from 'vitest';
import { createDemoProvider, demoPage, demoSchema, demoSeed, DEMO_DATA_SOURCE_ID } from '@/lib/notion/demo-provider';
import { buildFieldMap, missingClassification, missingFields } from '@/lib/notion/fields';
import { pageToJob, editSupport } from '@/lib/notion/adapter';
import { buildUpdateProperties, richTextPayload, WriteMappingError, patchChangesSchema } from '@/lib/notion/write-mapping';
import { computePlan, actionsToUpdatePayload } from '@/lib/notion/schema-plan';
import { classifyError, createLimiter, withRetry } from '@/lib/notion/resilience';
import { createRealProvider } from '@/lib/notion/real-provider';
import { isAllowedUser, isPageInSource, isSameOrigin } from '@/lib/server/authorization';
import { loadBlocks } from '@/lib/server/blocks';

const demo = createDemoProvider();
const schema = demoSchema();
const map = buildFieldMap(schema);

describe('esquema da base central', () => {
  it('todos os campos esperados, inclusive os sete novos, são resolvidos', () => {
    expect(missingFields(map)).toEqual([]);
    expect(missingClassification(map)).toEqual([]);
    for (const k of ['pendencyReasons', 'dependsOn', 'pendencyDetail', 'pendencyUrl', 'webRole', 'mobileRole', 'reactWeb'] as const) expect(map[k], k).toBeTruthy();
  });
  it('"Disponibilidade" (legado) e "Disponibilidade da vaga" não se confundem', () => {
    expect(map.availability?.name).toBe('Disponibilidade da vaga');
    expect(map.legacyAvailability?.name).toBe('Disponibilidade');
  });
  it('plano aditivo é vazio: nada a migrar nem recriar', () => { expect(computePlan(schema)).toEqual([]); });
  it('esquema sem os campos novos: plano só acrescenta e os campos ficam ausentes (nunca zero)', () => {
    const old = structuredClone(schema);
    for (const n of ['Atuação web', 'Atuação mobile', 'React web na vaga', 'Depende de']) delete old.properties[n];
    const plan = computePlan(old);
    expect(plan.map((a) => a.name).sort()).toEqual(['Atuação mobile', 'Atuação web', 'Depende de', 'React web na vaga']);
    expect(plan.every((a) => a.kind === 'add_property')).toBe(true);
    expect(missingClassification(buildFieldMap(old)).sort()).toEqual(['mobileRole', 'reactWeb', 'webRole']);
    const payload = actionsToUpdatePayload(old, plan);
    expect(Object.keys(payload)).not.toContain('Vaga');
  });
  it('opção nova em campo existente é acrescentada preservando as atuais', () => {
    const s = structuredClone(schema);
    s.properties['Disponibilidade da vaga']!.options = ['Aberta confirmada', 'A verificar', 'Encerrada'];
    const plan = computePlan(s);
    expect(plan).toEqual([{ kind: 'add_options', name: 'Disponibilidade da vaga', options: ['Congelada', 'Banco de talentos'] }]);
    expect(actionsToUpdatePayload(s, plan)['Disponibilidade da vaga']).toEqual({ select: { options: ['Aberta confirmada', 'A verificar', 'Encerrada', 'Congelada', 'Banco de talentos'].map((name) => ({ name })) } });
  });
});

describe('adapter', () => {
  const pages = demoSeed();
  const jobs = pages.map((p) => pageToJob(p, DEMO_DATA_SOURCE_ID, map, 'now'));
  it('lê campos novos: áreas, senioridade, etapa, motivos, responsável, link e classificações', () => {
    const j = jobs.find((x) => x.title.includes('Jobii'))!;
    expect(j.areas).toEqual(['Front-end']);
    expect(j.pendencyReasons).toEqual(['CAPTCHA', 'Login/acesso']);
    expect(j.dependsOn).toBe('Alison');
    expect(j.pendencyUrl).toBe('https://south.exemplo.test/entrar');
    expect(j.webRole).toBe('Exigida'); expect(j.reactWeb).toBe('Exigido');
    expect(j.applicationStage).toBe('not_started'); expect(j.availability).toBe('to_verify');
  });
  it('"A confirmar" é preservado como valor, não apagado nem transformado em ausência', () => {
    const j = jobs.find((x) => x.company === 'Burh Demo')!;
    expect(j.areas).toEqual(['A confirmar']); expect(j.seniority).toBe('A confirmar');
    expect(j.applicationStage).toBe('to_confirm'); expect(j.mobileRole).toBe('A confirmar');
  });
  it('campos antigos ficam só no histórico e não geram divergência', () => {
    const p = demoPage({ title: 'X', company: 'Y', availability: 'A verificar', stage: 'Não iniciada', legacyStatus: 'Encerrada' });
    const j = pageToJob(p, DEMO_DATA_SOURCE_ID, map, 'now');
    expect(j.legacy.Status).toBe('Encerrada');
    expect(j.availability).toBe('to_verify'); expect(j.applicationStage).toBe('not_started'); expect(j.warnings).toEqual([]);
  });
  it('preserva quebras de linha; URL javascript: é descartada; Não reenviar lido como booleano', () => {
    expect(jobs.find((x) => x.company === 'Beta Tecnologia' && x.appliedOn)!.doNotResubmit).toBe(true);
    expect(jobs.find((x) => x.company === 'Zeta Corp')!.applicationUrl).toBeNull();
    expect(pageToJob(demoPage({ title: 't', company: 'c', detail: 'a\nb' }), DEMO_DATA_SOURCE_ID, map, 'now').pendencyDetail).toBe('a\nb');
  });
  it('todas as edições existem no esquema da base central', () => { expect(editSupport(map).blocked).toEqual({}); });
});

describe('write mapping', () => {
  it('só envia campos tocados e valida opções contra o esquema real', () => {
    expect(buildUpdateProperties(map, { notes: 'x' })).toEqual({ 'Observações e próxima ação': { rich_text: [{ type: 'text', text: { content: 'x' } }] } });
    expect(buildUpdateProperties(map, { availability: 'banco de talentos' })).toEqual({ 'Disponibilidade da vaga': { select: { name: 'Banco de talentos' } } });
    expect(buildUpdateProperties(map, { dependsOn: 'Alison', queue: 'Acompanhar empresa' })).toEqual({ 'Depende de': { select: { name: 'Alison' } }, 'Fila de trabalho': { select: { name: 'Acompanhar empresa' } } });
    expect(() => buildUpdateProperties(map, { availability: 'Quase aberta' })).toThrow(WriteMappingError);
  });
  it('etapa "Enviada" não pode ser gravada pelo PATCH genérico (só por Registrar envio)', () => {
    expect(() => buildUpdateProperties(map, { applicationStage: 'Enviada' })).toThrow(/Registrar envio/);
    expect(buildUpdateProperties(map, { applicationStage: 'Envio a confirmar' })).toEqual({ 'Etapa da candidatura': { select: { name: 'Envio a confirmar' } } });
  });
  it('campo ausente do esquema => não configurado (nada é gravado)', () => {
    const s = structuredClone(schema); delete s.properties['Depende de'];
    expect(() => buildUpdateProperties(buildFieldMap(s), { dependsOn: 'Alison' })).toThrow(/não configurado/);
  });
  it('textos longos são fatiados em 2000 caracteres', () => { expect(richTextPayload('a'.repeat(4500))).toHaveLength(3); });
  it('PATCH rejeita campos fora da allowlist', () => {
    expect(patchChangesSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(patchChangesSchema.safeParse({ priority: 'Alta' }).success).toBe(false);
    expect(patchChangesSchema.safeParse({ notes: 'ok', dependsOn: 'Alison' }).success).toBe(true);
  });
});

describe('resiliência', () => {
  it('429 respeita Retry-After e é limitado; 401 não tenta de novo', async () => {
    const sleeps: number[] = [];
    let n = 0;
    const ok = await withRetry(async () => { if (++n < 3) throw Object.assign(new Error('rl'), { status: 429, headers: { 'retry-after': '2' } }); return 'ok'; }, { sleep: async (ms) => { sleeps.push(ms); } });
    expect(ok).toBe('ok'); expect(sleeps).toEqual([2000, 2000]);
    let m = 0;
    await expect(withRetry(async () => { m++; throw Object.assign(new Error('x'), { status: 401 }); }, { sleep: async () => {} })).rejects.toBeTruthy();
    expect(m).toBe(1);
    expect(classifyError({ status: 429 }).kind).toBe('rate_limited');
  });
  it('limitador respeita concorrência', async () => {
    const run = createLimiter({ concurrency: 1, minIntervalMs: 0 });
    let active = 0, max = 0;
    await Promise.all([1, 2, 3].map(() => run(async () => { active++; max = Math.max(max, active); await new Promise((r) => setTimeout(r, 5)); active--; })));
    expect(max).toBe(1);
  });
});

describe('paginação completa (provider real com fetch simulado)', () => {
  it('lê 250 registros em 3 páginas, sempre pela fonte única (data source)', async () => {
    const mk = (i: number) => ({ object: 'page', id: `id-${i}`, url: 'u', last_edited_time: 't', properties: { Vaga: { type: 'title', title: [] } }, parent: {} });
    const pages = [100, 100, 50];
    let call = 0;
    const fetchMock = vi.fn(async () => {
      const i = call++;
      const body = { object: 'list', results: Array.from({ length: pages[i]! }, (_, j) => mk(i * 100 + j)), has_more: i < 2, next_cursor: i < 2 ? `c${i + 1}` : null };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const p = createRealProvider({ token: 'secret_test', fetch: fetchMock as unknown as typeof fetch, minIntervalMs: 0 });
    expect(await p.queryAll('ds')).toHaveLength(250);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.every((u) => u.includes('/data_sources/ds/query'))).toBe(true);
  });
  it('falha numa página lança erro (nunca devolve parcial)', async () => {
    let call = 0;
    const fetchMock = async () => {
      if (call++ === 0) return new Response(JSON.stringify({ object: 'list', results: [], has_more: true, next_cursor: 'c' }), { status: 200, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify({ object: 'error', status: 403, code: 'restricted_resource', message: 'no' }), { status: 403, headers: { 'content-type': 'application/json' } });
    };
    const p = createRealProvider({ token: 't', fetch: fetchMock as unknown as typeof fetch, minIntervalMs: 0 });
    await expect(p.queryAll('ds')).rejects.toBeTruthy();
  });
});

describe('autorização', () => {
  const allowed = { dataSourceId: '4251ca8e-ab2e-8170-99dd-000b1d327957', databaseId: '4251ca8e-ab2e-819b-be06-d7f489ecc9cd' };
  it('só páginas da fonte única; as fontes antigas aposentadas são recusadas', () => {
    expect(isPageInSource({ parent: { type: 'data_source_id', data_source_id: '4251ca8eab2e817099dd000b1d327957' } }, allowed)).toBe(true);
    expect(isPageInSource({ parent: { type: 'data_source_id', data_source_id: '4391ca8e-ab2e-811b-940c-000be143ae7c' } }, allowed)).toBe(false);
    expect(isPageInSource({ parent: { type: 'database_id', database_id: '4251ca8eab2e819bbe06d7f489ecc9cd' } }, allowed)).toBe(true);
    expect(isPageInSource({ parent: { type: 'page_id' } }, allowed)).toBe(false);
    expect(isPageInSource({ parent: undefined }, allowed)).toBe(false);
  });
  it('usuário por ID imutável; origem das mutações', () => {
    expect(isAllowedUser('123', '123')).toBe(true);
    expect(isAllowedUser('124', '123')).toBe(false);
    expect(isSameOrigin('https://app.test', 'app.test', null)).toBe(true);
    expect(isSameOrigin('https://evil.test', 'app.test', 'https://app.test')).toBe(false);
  });
});

describe('blocos', () => {
  it('converte para DTO seguro e marca não suportados', async () => {
    const r = await loadBlocks(demo, 'x');
    expect(r.blocks.find((b) => b.kind === 'unsupported')?.unsupportedType).toBe('synced_block');
    expect(r.partial).toBe(true);
  });
});
