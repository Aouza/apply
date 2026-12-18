import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoProvider, DEMO_IDS } from '@/lib/notion/demo-provider';
import type { NotionProvider } from '@/lib/notion/types';
import { __setProviderForTests, getJobDetail, getSnapshot, patchJob, registerApplication, syncNow } from '@/lib/server/jobs-service';
import { ApiError } from '@/lib/server/errors';
import { buildSummary } from '@/lib/server/summary';

process.env.DEMO_MODE = 'true';
let demo: ReturnType<typeof createDemoProvider>;
let wrapped: NotionProvider;
let failDs: string | null = null;
let failWrite: 'timeout-applied' | 'timeout-lost' | 'rate' | null = null;

beforeEach(() => {
  demo = createDemoProvider();
  failDs = null; failWrite = null;
  wrapped = {
    ...demo,
    queryAll: async (id) => { if (failDs === id) throw Object.assign(new Error('boom'), { status: 403 }); return demo.queryAll(id); },
    updatePage: async (id, props) => {
      if (failWrite === 'timeout-applied') { await demo.updatePage(id, props); throw Object.assign(new Error('timeout'), { code: 'notionhq_client_request_timeout' }); }
      if (failWrite === 'timeout-lost') throw Object.assign(new Error('timeout'), { code: 'notionhq_client_request_timeout' });
      if (failWrite === 'rate') throw Object.assign(new Error('rl'), { status: 429, headers: { 'retry-after': '3' } });
      return demo.updatePage(id, props);
    },
  };
  __setProviderForTests(wrapped);
});

const fe = async () => (await getSnapshot()).sources.frontend.records;

describe('snapshot', () => {
  it('lê as três fontes; falha de uma gera leitura parcial sem virar zero', async () => {
    failDs = DEMO_IDS.future;
    const snap = await getSnapshot();
    expect(snap.complete).toBe(false);
    expect(snap.sources.future.status).toBe('error');
    expect(snap.sources.frontend.status).toBe('ok');
    const sum = buildSummary(snap);
    expect(sum.perCollection.find((c) => c.collection === 'future')!.total).toBeNull(); // indisponível ≠ 0
  });
  it('falha posterior mantém o snapshot completo anterior como stale', async () => {
    await getSnapshot();
    failDs = DEMO_IDS.fullstack;
    const snap = await getSnapshot({ force: true });
    expect(snap.sources.fullstack.status).toBe('stale');
    expect(snap.sources.fullstack.records.length).toBeGreaterThan(0);
  });
  it('sync muito frequente é limitado', async () => {
    await syncNow();
    await expect(syncNow()).rejects.toMatchObject({ status: 429 });
  });
  it('detecta duplicata forte entre registros sem apagar nada', async () => {
    const r = await fe();
    const a = r.find((x) => x.externalIdentifier === 'ALFA-1042' && x.title.startsWith('Desenvolvedor'))!;
    expect(a.duplicates.some((d) => d.strength === 'strong')).toBe(true);
    expect(r.length).toBe(9);
  });
});

describe('detalhe e escopo', () => {
  it('rejeita IDs inválidos e páginas fora das fontes', async () => {
    await expect(getJobDetail('abc')).rejects.toMatchObject({ status: 400 });
    await expect(getJobDetail('99999999-9999-4999-8999-999999999999')).rejects.toMatchObject({ status: 404 });
    const foreign = { ...(await demo.retrievePage((await fe())[0]!.pageId)), id: 'bbbbbbbb-0000-4000-8000-000000000001', parent: { type: 'data_source_id', data_source_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' } };
    __setProviderForTests({ ...wrapped, retrievePage: async () => foreign });
    await expect(getJobDetail(foreign.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('escrita', () => {
  it('altera só o campo tocado e preserva os demais', async () => {
    const before = (await fe())[0]!;
    const r = await patchJob(before.pageId, before.notionLastEditedAt, { nextAction: 'Nova ação' });
    expect(r.record.nextAction).toBe('Nova ação');
    expect(r.record.rawStatuses['Status']).toBe(before.rawStatuses['Status']);
    expect(r.record.appliedOn).toBe(before.appliedOn);
    expect(r.record.company).toBe(before.company);
  });
  it('edição concorrente => 409 e nenhuma gravação', async () => {
    const before = (await fe())[0]!;
    await demo.updatePage(before.pageId, { 'Próxima ação': { rich_text: [{ text: { content: 'agente editou' } }] } });
    await expect(patchJob(before.pageId, before.notionLastEditedAt, { nextAction: 'meu' })).rejects.toMatchObject({ status: 409, code: 'EDIT_CONFLICT' });
    expect((await demo.retrievePage(before.pageId)).properties['Próxima ação']).toMatchObject({ rich_text: [{ plain_text: 'agente editou' }] });
  });
  it('campo não configurado desabilita só a edição correspondente (422)', async () => {
    const before = (await fe())[0]!;
    await expect(patchJob(before.pageId, before.notionLastEditedAt, { availability: 'Encerrada' })).rejects.toMatchObject({ status: 422, code: 'FIELD_NOT_CONFIGURED' });
  });
  it('timeout com escrita aplicada => reconciliado, não repete a escrita', async () => {
    const before = (await fe())[0]!;
    failWrite = 'timeout-applied';
    const r = await patchJob(before.pageId, before.notionLastEditedAt, { nextAction: 'Reconciliar' });
    expect(r.reconciled).toBe(true);
    expect(r.record.nextAction).toBe('Reconciliar');
  });
  it('timeout sem efeito => erro "não confirmado", nunca "salvo"', async () => {
    const before = (await fe())[0]!;
    failWrite = 'timeout-lost';
    await expect(patchJob(before.pageId, before.notionLastEditedAt, { nextAction: 'Perdida' })).rejects.toMatchObject({ code: 'WRITE_UNCONFIRMED' });
    expect((await demo.retrievePage(before.pageId)).properties['Próxima ação']).not.toMatchObject({ rich_text: [{ plain_text: 'Perdida' }] });
  });
  it('429 na escrita informa Retry-After e não grava', async () => {
    const before = (await fe())[0]!;
    failWrite = 'rate';
    const e = await patchJob(before.pageId, before.notionLastEditedAt, { nextAction: 'x' }).catch((x) => x as ApiError);
    expect(e).toMatchObject({ status: 429 });
    expect((e as ApiError).extra?.retryAfterMs).toBe(3000);
  });
});

describe('registrar envio', () => {
  const input = (t: string) => ({ expectedLastEditedTime: t, appliedOn: '2026-12-17', confirmed: true, confirmationNote: 'E-mail do portal' });
  it('modo legado sem campos novos: bloqueia com "campo não configurado" (nada é gravado)', async () => {
    const r = (await fe()).find((x) => x.applicationStage === 'unknown' && !x.appliedOn)!;
    await expect(registerApplication(r.pageId, input(r.notionLastEditedAt))).rejects.toMatchObject({ status: 422, code: 'FIELD_NOT_CONFIGURED' });
  });
  it('exige confirmação explícita, data válida e anotação', async () => {
    const r = (await fe())[0]!;
    await expect(registerApplication(r.pageId, { ...input(r.notionLastEditedAt), confirmed: false })).rejects.toMatchObject({ code: 'CONFIRMATION_REQUIRED' });
    await expect(registerApplication(r.pageId, { ...input(r.notionLastEditedAt), appliedOn: '2026-13-01' })).rejects.toMatchObject({ code: 'INVALID_DATE' });
    await expect(registerApplication(r.pageId, { ...input(r.notionLastEditedAt), confirmationNote: '  ' })).rejects.toMatchObject({ code: 'NOTE_REQUIRED' });
  });
  it('envio prévio e "Não reenviar" bloqueiam segunda candidatura acidental', async () => {
    const r = (await fe()).find((x) => x.doNotResubmit === true && x.appliedOn)!;
    await expect(registerApplication(r.pageId, input(r.notionLastEditedAt))).rejects.toMatchObject({ status: 409, code: 'ALREADY_APPLIED' });
  });
});

describe('registrar envio com esquema aplicado', () => {
  it('registra data, etapa e confirmação; reenvio acidental continua bloqueado', async () => {
    const d = createDemoProvider({ applied: true });
    __setProviderForTests(d);
    const r = (await fe()).find((x) => x.applicationStage === 'unknown' && !x.appliedOn && x.doNotResubmit === false)!;
    const out = await registerApplication(r.pageId, { expectedLastEditedTime: r.notionLastEditedAt, appliedOn: '2026-12-17', confirmed: true, confirmationNote: 'E-mail do portal' });
    expect(out.record.applicationStage).toBe('sent');
    expect(out.record.appliedOn).toBe('2026-12-17');
    expect(out.record.applicationConfirmation).toBe('E-mail do portal');
    expect(out.record.availability).toBe('unknown'); // Enviada nunca vira Aberta confirmada
    await expect(registerApplication(r.pageId, { expectedLastEditedTime: out.record.notionLastEditedAt, appliedOn: '2026-12-18', confirmed: true, confirmationNote: 'de novo' })).rejects.toMatchObject({ code: 'ALREADY_APPLIED' });
    const fix = await registerApplication(r.pageId, { expectedLastEditedTime: out.record.notionLastEditedAt, appliedOn: '2026-12-16', confirmed: true, confirmationNote: 'correção', correctExisting: true });
    expect(fix.record.appliedOn).toBe('2026-12-16');
  });
  it('edita etiquetas estruturadas sem limpar o Status legado', async () => {
    __setProviderForTests(createDemoProvider({ applied: true }));
    const r = (await getSnapshot()).sources.fullstack.records.find((x) => x.rawStatuses['Status'] === 'Enviada')!;
    const out = await patchJob(r.pageId, r.notionLastEditedAt, { availability: 'Encerrada', analysisStage: 'Descrição lida' });
    expect(out.record.availability).toBe('closed');
    expect(out.record.analysisStage).toBe('read');
    expect(out.record.rawStatuses['Status']).toBe('Enviada');
  });
});

describe('Mobile e Sênior (tabelas de mapeamento)', () => {
  it('são lidas, mostram campos extras e não inventam candidatura', async () => {
    const snap = await getSnapshot();
    expect(snap.sources.mobile.status).toBe('ok');
    expect(snap.sources.senior.status).toBe('ok');
    const m = snap.sources.mobile.records.find((r) => r.externalIdentifier === 'KA-31')!;
    expect(m.extras).toEqual(expect.arrayContaining([{ label: 'Também exige web', value: 'Diferencial' }, { label: 'Backend obrigatório', value: 'Não' }]));
    expect(m.applicationStage).toBe('unknown');
    expect(m.availability).toBe('unknown'); // "Abertura a verificar" ≠ aberta
    expect(m.editableFields).toEqual(['notes']); // só notas; sem Status/Não reenviar nessas tabelas
    const s = snap.sources.senior.records[0]!;
    expect(s.seniority).toBe('Sênior');
    expect(s.opportunityType).toBeNull(); // "Banco de talentos" em Situação da pesquisa não vira tipo
  });
  it('não inflam a contagem de candidatura "não informada"', async () => {
    const sum = buildSummary(await getSnapshot());
    expect(sum.perCollection.map((c) => c.collection)).toEqual(['frontend', 'fullstack', 'future', 'mobile', 'senior']);
    expect(sum.applications.unknown).toBe(9); // 5 front-end + 4 full stack sem etapa; Mobile/Sênior/Futuras ficam de fora
  });
  it('registrar envio é recusado nessas tabelas', async () => {
    const m = (await getSnapshot()).sources.mobile.records[0]!;
    await expect(registerApplication(m.pageId, { expectedLastEditedTime: m.notionLastEditedAt, appliedOn: '2026-12-17', confirmed: true, confirmationNote: 'x' })).rejects.toMatchObject({ code: 'FIELD_NOT_CONFIGURED' });
  });
});
