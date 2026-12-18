import { describe, expect, it, vi } from 'vitest';
import { createDemoProvider, DEMO_IDS } from '@/lib/notion/demo-provider';
import { buildFieldMap } from '@/lib/notion/fields';
import { pageToJob, editSupport } from '@/lib/notion/adapter';
import { buildUpdateProperties, richTextPayload, WriteMappingError, patchChangesSchema } from '@/lib/notion/write-mapping';
import { computePlan, actionsToUpdatePayload } from '@/lib/notion/schema-plan';
import { classifyError, createLimiter, withRetry } from '@/lib/notion/resilience';
import { createRealProvider } from '@/lib/notion/real-provider';
import { collectionOfPage, isAllowedUser, isSameOrigin } from '@/lib/server/authorization';
import { loadBlocks } from '@/lib/server/blocks';

const demo = createDemoProvider();

describe('adapter', () => {
  it('modo legado: frontend sem Stack/Disponibilidade, edição só do que existe', async () => {
    const schema = await demo.retrieveSchema(DEMO_IDS.frontend);
    const map = buildFieldMap(schema);
    expect(map.stack).toBeUndefined();
    const { editable, blocked } = editSupport('frontend', map);
    expect(editable).toEqual(expect.arrayContaining(['nextAction', 'legacyStatus', 'doNotResubmit']));
    expect(editable).not.toContain('availability');
    expect(blocked.availability).toBe('Campo ainda não configurado no Notion');
  });
  it('preserva quebras de linha e une segmentos; campo vazio é null', async () => {
    const map = buildFieldMap(await demo.retrieveSchema(DEMO_IDS.frontend));
    const [p] = await demo.queryAll(DEMO_IDS.frontend);
    const j = pageToJob(p!, 'frontend', DEMO_IDS.frontend, map, 'now');
    expect(j.nextAction).toContain('\n');
    expect(j.technologies).toEqual([]);
    expect(j.applicationStage).toBe('sent');
    expect(j.appliedOn).toBe('2026-12-02');
  });
  it('URL javascript: é descartada', async () => {
    const map = buildFieldMap(await demo.retrieveSchema(DEMO_IDS.frontend));
    const pages = await demo.queryAll(DEMO_IDS.frontend);
    const bad = pages.find((p) => (p.properties['Link'] as { url?: string }).url?.startsWith('javascript'))!;
    expect(pageToJob(bad, 'frontend', DEMO_IDS.frontend, map, 'now').applicationUrl).toBeNull();
  });
});

describe('write mapping', () => {
  it('só envia campos tocados e valida opções contra o esquema real', async () => {
    const map = buildFieldMap(await demo.retrieveSchema(DEMO_IDS.fullstack));
    expect(buildUpdateProperties(map, { notes: 'x' })).toEqual({ 'Observações e próxima ação': { rich_text: [{ type: 'text', text: { content: 'x' } }] } });
    expect(() => buildUpdateProperties(map, { availability: 'Congelada' })).toThrow(WriteMappingError); // opção ainda não existe
    expect(buildUpdateProperties(map, { availability: 'aberta confirmada' })).toEqual({ Disponibilidade: { select: { name: 'Aberta confirmada' } } });
    expect(() => buildUpdateProperties(map, { priority: 'Alta' })).toThrow(/não configurado/);
  });
  it('textos longos são fatiados em 2000 caracteres', () => { expect(richTextPayload('a'.repeat(4500))).toHaveLength(3); });
  it('PATCH rejeita campos fora da allowlist', () => {
    expect(patchChangesSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(patchChangesSchema.safeParse({ notes: 'ok' }).success).toBe(true);
  });
});

describe('plano de esquema (somente acréscimos)', () => {
  it('não recria nem altera existentes; adiciona opções faltantes', async () => {
    const schema = await demo.retrieveSchema(DEMO_IDS.fullstack);
    const plan = computePlan('fullstack', schema);
    expect(plan.find((a) => a.kind === 'add_property' && a.name === 'Disponibilidade')).toBeUndefined();
    expect(plan.find((a) => a.kind === 'add_options' && a.name === 'Disponibilidade')).toMatchObject({ options: ['A verificar', 'Congelada', 'Encerrada'] });
    expect(plan.find((a) => a.kind === 'add_property' && a.name === 'Etapa da candidatura')).toBeTruthy();
    expect(plan.find((a) => a.kind === 'add_property' && a.name === 'Stack')).toBeUndefined();
    const payload = actionsToUpdatePayload(schema, plan);
    expect(payload['Disponibilidade']).toEqual({ select: { options: [{ name: 'Aberta confirmada' }, { name: 'A verificar' }, { name: 'Congelada' }, { name: 'Encerrada' }] } });
    expect(Object.keys(payload)).not.toContain('Vaga');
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
    let k = 0;
    await expect(withRetry(async () => { k++; throw Object.assign(new Error('x'), { status: 429 }); }, { sleep: async () => {} })).rejects.toBeTruthy();
    expect(k).toBe(3);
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
  it('lê 250 registros em 3 páginas', async () => {
    const mk = (i: number) => ({ object: 'page', id: `id-${i}`, url: 'u', last_edited_time: 't', properties: { Vaga: { type: 'title', title: [] } }, parent: {} });
    const pages = [100, 100, 50];
    let call = 0;
    const fetchMock = vi.fn(async () => {
      const i = call++;
      const start = i * 100;
      const body = { object: 'list', results: Array.from({ length: pages[i]! }, (_, j) => mk(start + j)), has_more: i < 2, next_cursor: i < 2 ? `c${i + 1}` : null };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const p = createRealProvider({ token: 'secret_test', fetch: fetchMock as unknown as typeof fetch, minIntervalMs: 0 });
    const all = await p.queryAll('ds');
    expect(all).toHaveLength(250);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.every((u) => u.includes('/data_sources/ds/query'))).toBe(true);
    expect(urls.some((u) => u.includes('/databases/'))).toBe(false);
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
  const allowed = [{ collection: 'frontend' as const, dataSourceId: '4251ca8e-ab2e-8170-99dd-000b1d327957', databaseId: '4251ca8e-ab2e-819b-be06-d7f489ecc9cd' }];
  it('só páginas das fontes permitidas', () => {
    expect(collectionOfPage({ parent: { type: 'data_source_id', data_source_id: '4251ca8eab2e817099dd000b1d327957' } }, allowed)?.collection).toBe('frontend');
    expect(collectionOfPage({ parent: { type: 'data_source_id', data_source_id: 'ffffffff-ab2e-8170-99dd-000b1d327957' } }, allowed)).toBeNull();
    expect(collectionOfPage({ parent: { type: 'page_id' } }, allowed)).toBeNull();
    expect(collectionOfPage({ parent: undefined }, allowed)).toBeNull();
  });
  it('usuário por ID imutável; origem das mutações', () => {
    expect(isAllowedUser('123', '123')).toBe(true);
    expect(isAllowedUser('124', '123')).toBe(false);
    expect(isAllowedUser('123', null)).toBe(false);
    expect(isSameOrigin('https://app.test', 'app.test', null)).toBe(true);
    expect(isSameOrigin('https://evil.test', 'app.test', 'https://app.test')).toBe(false);
    expect(isSameOrigin(null, 'app.test', null)).toBe(false);
  });
});

describe('blocos', () => {
  it('converte para DTO seguro e marca não suportados', async () => {
    const r = await loadBlocks(demo, 'x');
    expect(r.blocks.find((b) => b.kind === 'unsupported')?.unsupportedType).toBe('synced_block');
    expect(r.partial).toBe(true);
    expect(JSON.stringify(r.blocks)).not.toContain('<script');
  });
});
