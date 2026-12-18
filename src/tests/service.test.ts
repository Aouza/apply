import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoProvider, demoPage, demoSeed, DEMO_DATA_SOURCE_ID, type DemoSpec } from '@/lib/notion/demo-provider';
import type { NotionPage, NotionProvider } from '@/lib/notion/types';
import { __setProviderForTests, getJobDetail, getSnapshot, patchJob, registerApplication, syncNow } from '@/lib/server/jobs-service';
import { dataProblems } from '@/lib/server/config';
import { ApiError } from '@/lib/server/errors';
import { buildSummary } from '@/lib/server/summary';
import { buildCompanies } from '@/lib/server/companies';
import { applyView, parseFilters, PAGE_SIZE } from '@/lib/domain/filters';
import { PROFILE_RECORTES, canBePending, selectJobs } from '@/lib/domain/selectors';

process.env.DEMO_MODE = 'true';
let demo: ReturnType<typeof createDemoProvider>;
let wrapped: NotionProvider;
let failRead = false;
let failWrite: 'timeout-applied' | 'timeout-lost' | 'rate' | null = null;

function install(pages?: () => NotionPage[]) {
  demo = createDemoProvider({ pages });
  failRead = false; failWrite = null;
  wrapped = {
    ...demo,
    queryAll: async (id) => { if (failRead) throw Object.assign(new Error('boom'), { status: 403 }); return demo.queryAll(id); },
    updatePage: async (id, props) => {
      if (failWrite === 'timeout-applied') { await demo.updatePage(id, props); throw Object.assign(new Error('timeout'), { code: 'notionhq_client_request_timeout' }); }
      if (failWrite === 'timeout-lost') throw Object.assign(new Error('timeout'), { code: 'notionhq_client_request_timeout' });
      if (failWrite === 'rate') throw Object.assign(new Error('rl'), { status: 429, headers: { 'retry-after': '3' } });
      return demo.updatePage(id, props);
    },
  };
  __setProviderForTests(wrapped);
}
beforeEach(() => install());

const records = async () => (await getSnapshot()).records;
const find = async (title: string) => (await records()).find((r) => r.title.includes(title))!;

describe('snapshot da fonte única', () => {
  it('lê a base central inteira; nenhuma fonte antiga é consultada', async () => {
    const queried: string[] = [];
    __setProviderForTests({ ...wrapped, queryAll: async (id) => { queried.push(id); return demo.queryAll(id); } });
    const s = await getSnapshot();
    expect(s.source.status).toBe('ok'); expect(s.complete).toBe(true);
    expect(s.records.length).toBe(demoSeed().length);
    expect(queried).toEqual([DEMO_DATA_SOURCE_ID]);
  });
  it('falha na primeira leitura => erro explícito, sem registros nem contadores (nunca zero)', async () => {
    failRead = true;
    const s = await getSnapshot({ force: true });
    expect(s.available).toBe(false); expect(s.source.status).toBe('error'); expect(s.source.error?.message).toBeTruthy();
    expect(buildSummary(s).counts).toBeNull();
  });
  it('falha posterior mantém o snapshot completo anterior como stale', async () => {
    const ok = await getSnapshot({ force: true });
    failRead = true;
    const s = await getSnapshot({ force: true });
    expect(s.source.status).toBe('stale'); expect(s.available).toBe(true); expect(s.complete).toBe(false);
    expect(s.records.length).toBe(ok.records.length);
    expect(buildSummary(s).counts).not.toBeNull();
  });
  it('sync muito frequente é limitado', async () => {
    await syncNow();
    await expect(syncNow()).rejects.toMatchObject({ status: 429, code: 'SYNC_TOO_FREQUENT' });
  });
  it('detecta duplicata forte sem apagar nada', async () => {
    const rs = await records();
    const dup = rs.filter((r) => r.externalIdentifier === 'ALFA-1042');
    expect(dup).toHaveLength(2);
    expect(dup[0]!.duplicates[0]!.strength).toBe('strong');
  });
  it('configuração: ID de fonte antiga aposentada é recusado', () => {
    const saved = { ...process.env };
    process.env.DEMO_MODE = 'false'; process.env.NOTION_TOKEN = 't';
    process.env.NOTION_DATA_SOURCE_ID = '4391ca8e-ab2e-811b-940c-000be143ae7c';
    expect(dataProblems().join(' ')).toMatch(/aposentada/);
    process.env.NOTION_DATA_SOURCE_ID = '4251ca8e-ab2e-8170-99dd-000b1d327957';
    expect(dataProblems()).toEqual([]);
    delete process.env.NOTION_DATA_SOURCE_ID; process.env.NOTION_FRONTEND_DATA_SOURCE_ID = '4251ca8e-ab2e-8170-99dd-000b1d327957';
    expect(dataProblems()).toEqual([]); // variável antiga do Front-end = base central
    process.env.DEMO_MODE = 'true';
    Object.assign(process.env, saved);
  });
});

describe('detalhe e escopo', () => {
  it('rejeita IDs inválidos e páginas fora da fonte única (mesma resposta que inexistente)', async () => {
    await expect(getJobDetail('nao-e-uuid')).rejects.toMatchObject({ status: 400 });
    const stray = demoPage({ title: 'x', company: 'y' });
    stray.parent = { type: 'data_source_id', data_source_id: '4391ca8e-ab2e-811b-940c-000be143ae7c' };
    install(() => [...demoSeed(), stray]);
    await expect(getJobDetail(stray.id)).rejects.toMatchObject({ status: 404 });
    await expect(getJobDetail('aaaaaaaa-0000-4000-8000-00000000ffff')).rejects.toMatchObject({ status: 404 });
  });
  it('detalhe devolve registro, corpo e opções reais', async () => {
    const r = await find('Jobii');
    const d = await getJobDetail(r.pageId);
    expect(d.record.pendencyReasons).toEqual(['CAPTCHA', 'Login/acesso']);
    expect(d.body?.length).toBeGreaterThan(0);
    expect(d.options.dependsOn).toContain('Alison');
    expect(d.capabilities.registerApplication.ok).toBe(true);
  });
});

describe('escrita', () => {
  it('altera só o campo tocado e preserva os demais (incluindo classificações "A confirmar")', async () => {
    const r = await find('Burh') ?? (await records()).find((x) => x.company === 'Burh Demo')!;
    const out = await patchJob(r.pageId, r.notionLastEditedAt, { dependsOn: 'Alison' });
    expect(out.record.dependsOn).toBe('Alison');
    expect(out.record.applicationStage).toBe('to_confirm'); expect(out.record.reactWeb).toBe('A confirmar'); expect(out.record.areas).toEqual(['A confirmar']);
    expect(out.record.pendencyDetail).toBe(r.pendencyDetail);
  });
  it('edição concorrente => 409 e nenhuma gravação', async () => {
    const r = await find('Desenvolvedor Front-end React Pleno');
    await patchJob(r.pageId, r.notionLastEditedAt, { notes: 'a' });
    await expect(patchJob(r.pageId, r.notionLastEditedAt, { notes: 'b' })).rejects.toMatchObject({ status: 409, code: 'EDIT_CONFLICT' });
    expect((await getJobDetail(r.pageId)).record.notes).toBe('a');
  });
  it('Enviada não é gravável pelo PATCH genérico', async () => {
    const r = await find('Desenvolvedor Front-end React Pleno');
    await expect(patchJob(r.pageId, r.notionLastEditedAt, { applicationStage: 'Enviada' })).rejects.toMatchObject({ status: 422, code: 'INVALID_TRANSITION' });
  });
  it('timeout com escrita aplicada => reconciliado; sem efeito => nunca "salvo"; 429 informa Retry-After', async () => {
    const r = await find('Desenvolvedor Front-end React Pleno');
    failWrite = 'timeout-applied';
    const ok = await patchJob(r.pageId, r.notionLastEditedAt, { notes: 'x' });
    expect(ok.reconciled).toBe(true);
    failWrite = 'timeout-lost';
    const cur = (await getJobDetail(r.pageId)).record;
    await expect(patchJob(r.pageId, cur.notionLastEditedAt, { notes: 'y' })).rejects.toMatchObject({ code: 'WRITE_UNCONFIRMED' });
    failWrite = 'rate';
    await expect(patchJob(r.pageId, cur.notionLastEditedAt, { notes: 'z' })).rejects.toMatchObject({ status: 429, extra: { retryAfterMs: 3000 } });
  });
});

describe('registrar envio (coerente, com evidência)', () => {
  const base = { appliedOn: '2026-12-17', confirmed: true, confirmationNote: 'E-mail de confirmação do portal.' };
  it('exige confirmação explícita, data válida e evidência', async () => {
    const r = await find('Desenvolvedor Front-end React Pleno');
    const e = r.notionLastEditedAt;
    await expect(registerApplication(r.pageId, { ...base, expectedLastEditedTime: e, confirmed: false })).rejects.toMatchObject({ code: 'CONFIRMATION_REQUIRED' });
    await expect(registerApplication(r.pageId, { ...base, expectedLastEditedTime: e, appliedOn: '2026-02-30' })).rejects.toMatchObject({ code: 'INVALID_DATE' });
    await expect(registerApplication(r.pageId, { ...base, expectedLastEditedTime: e, confirmationNote: '  ' })).rejects.toMatchObject({ code: 'NOTE_REQUIRED' });
  });
  it('atualiza etapa, data, confirmação, proteção, fila e disponibilidade juntas; some das pendências; não duplica páginas', async () => {
    const before = await records();
    const r = before.find((x) => x.title === 'Desenvolvedor Front-end React Pleno')!;
    expect(canBePending(r)).toBe(true);
    const out = await registerApplication(r.pageId, { ...base, expectedLastEditedTime: r.notionLastEditedAt });
    expect(out.record).toMatchObject({ applicationStage: 'sent', appliedOn: '2026-12-17', doNotResubmit: true, queue: 'Acompanhar candidatura', availability: r.availability, availabilityVerifiedAt: r.availabilityVerifiedAt });
    expect(out.record.applicationConfirmation).toBe(base.confirmationNote);
    const after = await getSnapshot({ force: true });
    expect(after.records).toHaveLength(before.length);
    expect(after.records.find((x) => x.pageId === r.pageId)!.applicationStage).toBe('sent');
    expect(selectJobs(after.records, { grupo: 'enviadas' }).map((x) => x.pageId)).toContain(r.pageId);
    expect(selectJobs(after.records, { pendente: 'todas' }).map((x) => x.pageId)).not.toContain(r.pageId);
  });
  it('anúncio encerrado continua encerrado ao registrar envio', async () => {
    const rs = await records();
    const r = rs.find((x) => x.title.includes('anúncio antigo'))!;
    const out = await registerApplication(r.pageId, { ...base, expectedLastEditedTime: r.notionLastEditedAt });
    expect(out.record.availability).toBe('closed'); expect(out.record.queue).toBe('Encerrada'); expect(out.record.applicationStage).toBe('sent');
  });
  it('registrar sobre "Envio a confirmar" é permitido; envio prévio e "Não reenviar" bloqueiam segunda candidatura', async () => {
    const rs = await records();
    const pending = rs.find((x) => x.title.includes('ICON') || x.title.includes('BFF'))!;
    expect(pending.applicationStage).toBe('send_to_confirm');
    await expect(registerApplication(pending.pageId, { ...base, expectedLastEditedTime: pending.notionLastEditedAt })).rejects.toMatchObject({ code: 'DO_NOT_RESUBMIT' });
    const sent = rs.find((x) => x.applicationStage === 'sent' && x.availability === 'open')!;
    await expect(registerApplication(sent.pageId, { ...base, expectedLastEditedTime: sent.notionLastEditedAt })).rejects.toMatchObject({ code: 'ALREADY_APPLIED' });
    const fixed = await registerApplication(sent.pageId, { ...base, expectedLastEditedTime: sent.notionLastEditedAt, correctExisting: true });
    expect(fixed.record.appliedOn).toBe('2026-12-17');
    expect((await getSnapshot({ force: true })).records.filter((x) => x.externalIdentifier === sent.externalIdentifier)).toHaveLength(1);
  });
  it('falha de gravação nunca aparece como sucesso', async () => {
    const r = await find('Desenvolvedor Front-end React Pleno');
    failWrite = 'timeout-lost';
    await expect(registerApplication(r.pageId, { ...base, expectedLastEditedTime: r.notionLastEditedAt })).rejects.toBeInstanceOf(ApiError);
    failWrite = null;
    expect((await getJobDetail(r.pageId)).record.applicationStage).toBe('not_started');
  });
});

describe('contadores × listas com mais de 100 registros (mesmo snapshot)', () => {
  // Volume sintético gerado a partir de combinações; nenhum número histórico (302/214/39/29) é fixado.
  function bulk(): NotionPage[] {
    const out: NotionPage[] = [];
    const areas: string[][] = [['Front-end'], ['Full Stack'], ['Mobile'], ['Front-end', 'Mobile'], ['A confirmar']];
    const senior = ['Pleno', 'Pleno/Sênior', 'Sênior', 'A confirmar', 'Júnior/Pleno'];
    const stage = ['Não iniciada', 'Não iniciada', 'Não iniciada', 'Cadastro incompleto', 'Envio a confirmar', 'Enviada', 'A confirmar', 'Contato recebido'];
    const avail = ['A verificar', 'A verificar', 'A verificar', 'Aberta confirmada', 'Encerrada', 'Banco de talentos', 'Congelada'];
    const role = ['Exigida', 'Exigida', 'Não anunciada', 'Diferencial', 'A confirmar'];
    const react = ['Exigido', 'Alternativa aceita', 'Diferencial', 'Não anunciado', 'A confirmar'];
    for (let i = 0; i < 260; i++) {
      const spec: DemoSpec = {
        title: `Vaga ${i}`, company: `Empresa ${i % 40}`, identifier: `ID-${i}`, link: `https://x.test/${i}`,
        areas: areas[i % 5], seniority: senior[(i * 3) % 5], stage: stage[i % 8], availability: avail[(i * 5) % 7],
        web: role[(i * 7) % 5], mobile: role[(i * 11) % 5], react: react[(i * 13) % 5],
        reasons: i % 17 === 0 ? ['CAPTCHA'] : i % 19 === 0 ? ['Confirmar e-mail'] : undefined,
        queue: i % 23 === 0 ? 'Revisar histórico' : i % 29 === 0 ? 'Fora do foco' : 'Avaliar vaga',
        dependsOn: i % 31 === 0 ? 'Alison' : undefined,
      };
      out.push(demoPage(spec));
    }
    return out;
  }
  beforeEach(() => install(bulk));

  it('lê todas as páginas (> 100) e as listas paginam sobre o total completo', async () => {
    const snap = await getSnapshot({ force: true });
    expect(snap.records).toHaveLength(260);
    const f = parseFilters({ grupo: 'todas' });
    const all = applyView(snap.records, 'vagas', f);
    expect(all).toHaveLength(260);
    expect(Math.ceil(all.length / PAGE_SIZE)).toBe(11);
  });
  it('cada número da Home é igual ao total da lista correspondente', async () => {
    const snap = await getSnapshot({ force: true });
    const c = buildSummary(snap).counts!;
    for (const p of c.profiles) {
      if (!p.available) throw new Error('campos presentes');
      const total = (grupo: string) => applyView(snap.records, 'vagas', parseFilters({ recorte: p.id, grupo })).length;
      expect(p.notSent).toBe(total('nao-enviadas'));
      expect(p.blocked).toBe(total('bloqueadas'));
      expect(p.sendToConfirm).toBe(total('confirmar-envio'));
      expect(p.historyToReview).toBe(total('revisar-historico'));
      expect(p.toClassify).toBe(total('classificar'));
      expect(p.sent).toBe(applyView(snap.records, 'enviadas', parseFilters({ recorte: p.id })).length);
      expect(p.closed).toBe(applyView(snap.records, 'encerradas', parseFilters({ recorte: p.id })).length);
      expect(p.confirmed).toBe(applyView(snap.records, 'vagas', parseFilters({ recorte: p.id })).length);
    }
    expect(c.pending.total).toBe(applyView(snap.records, 'pendencias', parseFilters({})).length);
    for (const g of c.pending.groups) expect(g.count).toBe(applyView(snap.records, 'pendencias', parseFilters({ grupo: g.id })).length);
    expect(c.pending.groups.reduce((s, g) => s + g.count, 0)).toBe(c.pending.total); // partição
    expect(c.pending.needsAlison).toBe(applyView(snap.records, 'pendencias', parseFilters({ depende: 'Alison' })).length);
    const sentCount = (grupo: string) => applyView(snap.records, 'enviadas', parseFilters({ grupo })).length;
    expect(c.shortcuts.sent.recent).toBe(sentCount('recentes'));
    expect(c.shortcuts.sent.noResponse).toBe(sentCount('sem-retorno'));
    expect(c.shortcuts.sent.archived).toBe(sentCount('arquivadas'));
    expect(c.shortcuts.sent.all).toBe(sentCount('todas'));
    expect(c.shortcuts.sent.all).toBe(applyView(snap.records, 'enviadas', parseFilters({})).length);
    expect(c.shortcuts.closed).toBe(applyView(snap.records, 'encerradas', parseFilters({})).length);
    expect(PROFILE_RECORTES).toHaveLength(c.profiles.length);
  });
  it('contato/entrevista/não avançou não entram em Enviadas e banco/congelada/encerrada não são pendências', async () => {
    const rs = (await getSnapshot({ force: true })).records;
    expect(applyView(rs, 'enviadas', parseFilters({})).every((r) => r.applicationStage === 'sent')).toBe(true);
    expect(applyView(rs, 'pendencias', parseFilters({})).every((r) => r.availability === 'open' || r.availability === 'to_verify')).toBe(true);
  });
  it('empresas agregam registros existentes sem criar nada', async () => {
    const rs = (await getSnapshot({ force: true })).records;
    const cs = buildCompanies(rs);
    expect(cs).toHaveLength(40);
    expect(cs.reduce((s, c) => s + c.total, 0)).toBe(rs.length);
  });
});

describe('classificação incompleta (campos ausentes ≠ zero)', () => {
  it('sem os campos de classificação no esquema, os cartões ficam indisponíveis e o resumo avisa', async () => {
    const schema = (await demo.retrieveSchema(DEMO_DATA_SOURCE_ID));
    for (const n of ['Atuação web', 'Atuação mobile', 'React web na vaga']) delete schema.properties[n];
    __setProviderForTests(createDemoProvider({ schema }));
    const snap = await getSnapshot({ force: true });
    const sum = buildSummary(snap);
    expect(sum.classificationMissing.sort()).toEqual(['mobileRole', 'reactWeb', 'webRole']);
    expect(sum.counts!.profiles.every((p) => !p.available)).toBe(true);
    expect(sum.counts!.classification.reactWebToClassify).toBeNull();
    expect(sum.counts!.pending.total).toBeGreaterThan(0); // pendências independem desses campos
  });
  it('registros reais com "A confirmar" são contados como "para classificar", não ignorados', async () => {
    const c = buildSummary(await getSnapshot({ force: true })).counts!;
    const fe = c.profiles.find((p) => p.id === 'frontend-react-pleno')!;
    if (!fe.available) throw new Error('disponível');
    expect(fe.toClassify).toBeGreaterThan(0);
    expect(fe.confirmed).toBeGreaterThan(0);
  });
});
