import { beforeEach, describe, expect, it } from 'vitest';
import { civilDaysBetween, followUp, FOLLOWUP_DAYS, sentAgoLabel } from '@/lib/domain/followup';
import { resolveTransitions, TransitionError } from '@/lib/domain/transitions';
import { inRecorte, selectJobs } from '@/lib/domain/selectors';
import { applyView, parseFilters } from '@/lib/domain/filters';
import { createDemoProvider, demoPage, demoSchema, type DemoSpec } from '@/lib/notion/demo-provider';
import { computePlan } from '@/lib/notion/schema-plan';
import { __setProviderForTests, archiveJob, getSnapshot, patchJob, registerApplication } from '@/lib/server/jobs-service';
import { buildSummary } from '@/lib/server/summary';
import { todayCivil } from '@/lib/domain/text';
import { idealFe, rec } from './fixtures';
import type { NotionPage } from '@/lib/notion/types';

process.env.DEMO_MODE = 'true';
const TODAY = '2026-12-18';
const sent = (appliedOn: string | null, o = {}) => rec({ applicationStage: 'sent', appliedOn, ...o });

describe('prazo de 14 dias (calculado na leitura)', () => {
  it('limite: 13 dias = recente; 14 dias = sem retorno; dias corridos', () => {
    expect(FOLLOWUP_DAYS).toBe(14);
    expect(civilDaysBetween('2026-12-04', TODAY)).toBe(14);
    expect(followUp(sent('2026-12-05'), TODAY)).toEqual({ state: 'recent', days: 13 });
    expect(followUp(sent('2026-12-04'), TODAY)).toEqual({ state: 'no_response', days: 14 });
    expect(followUp(sent('2026-12-18'), TODAY)).toEqual({ state: 'recent', days: 0 });
    expect(followUp(sent('2025-12-18'), TODAY).state).toBe('no_response');
  });
  it('sem data (ou data inválida/futura) => "Data a confirmar", sem calcular prazo', () => {
    for (const d of [null, '', '2026-02-30', '2027-01-01']) expect(followUp(sent(d), TODAY)).toEqual({ state: 'date_missing', days: null });
  });
  it('só vale para a etapa Enviada; contato, entrevista, não avançou e pré-envio ficam de fora', () => {
    for (const st of ['contact', 'interview', 'rejected', 'not_started', 'incomplete', 'send_to_confirm', 'unknown', 'to_confirm'] as const) {
      expect(followUp(rec({ applicationStage: st, appliedOn: '2026-01-01' }), TODAY).state).toBe('not_applicable');
    }
  });
  it('arquivada sai de recentes e sem retorno, mas continua enviada (histórico)', () => {
    const a = sent('2026-11-01', { archived: true, archivedAt: '2026-12-10' });
    expect(followUp(a, TODAY).state).toBe('archived');
    const rs = [a, sent('2026-12-15', { pageId: 'r' }), sent('2026-11-01', { pageId: 'n' }), sent(null, { pageId: 'm' })];
    const ids = (envio: 'recentes' | 'sem-retorno' | 'arquivadas' | 'todas') => selectJobs(rs, { grupo: 'enviadas', envio, today: TODAY }).map((r) => r.pageId);
    expect(ids('recentes')).toEqual(['r']);
    expect(ids('sem-retorno')).toEqual(['n']);
    expect(ids('arquivadas')).toEqual(['p']);
    expect(ids('todas').sort()).toEqual(['m', 'n', 'p', 'r']); // inclui sem data e arquivada
    expect(selectJobs(rs, { grupo: 'arquivadas' }).map((r) => r.pageId)).toEqual(['p']);
  });
  it('reativar volta ao enquadramento pela data original', () => {
    const a = sent('2026-11-01', { archived: true });
    expect(followUp({ ...a, archived: false }, TODAY).state).toBe('no_response');
    const b = sent('2026-12-15', { archived: true });
    expect(followUp({ ...b, archived: false }, TODAY).state).toBe('recent');
  });
  it('rótulos', () => {
    expect(sentAgoLabel(0)).toBe('Enviada hoje'); expect(sentAgoLabel(1)).toBe('Enviada há 1 dia'); expect(sentAgoLabel(20)).toBe('Enviada há 20 dias');
  });
});

describe('recorte Sênior: React web comprovado ou React Native, sem Full Stack', () => {
  const sr = (o: Partial<Parameters<typeof idealFe>[0]> = {}) => idealFe({ seniority: 'Sênior', ...o });
  it('web Exigida exige React web Exigido ou Alternativa aceita', () => {
    expect(inRecorte(sr(), 'senior-frontend-mobile')).toBe(true);
    expect(inRecorte(sr({ reactWeb: 'Alternativa aceita' }), 'senior-frontend-mobile')).toBe(true);
    expect(inRecorte(sr({ reactWeb: 'Diferencial' }), 'senior-frontend-mobile')).toBe(false);
    expect(inRecorte(sr({ reactWeb: 'Não anunciado' }), 'senior-frontend-mobile')).toBe(false);
  });
  it('mobile Exigida exige React Native na stack; stack vazia é desconhecida, não sim', () => {
    const m = (technologies: string[]) => sr({ areas: ['Mobile'], webRole: 'Não anunciada', reactWeb: 'Não anunciado', mobileRole: 'Exigida', technologies });
    expect(inRecorte(m(['React Native', 'Expo']), 'senior-frontend-mobile')).toBe(true);
    expect(inRecorte(m(['react-native']), 'senior-frontend-mobile')).toBe(true);
    expect(inRecorte(m(['Swift', 'Kotlin']), 'senior-frontend-mobile')).toBe(false);
    expect(inRecorte(m([]), 'senior-frontend-mobile')).toBe(false);
  });
  it('Full Stack fica fora, mesmo com React comprovado', () => {
    expect(inRecorte(sr({ areas: ['Front-end', 'Full Stack'] }), 'senior-frontend-mobile')).toBe(false);
    expect(inRecorte(sr({ areas: ['Full Stack'] }), 'senior-frontend-mobile')).toBe(false);
  });
});

describe('transições coerentes', () => {
  const q = ['Avaliar vaga', 'Completar cadastro', 'Confirmar envio', 'Acompanhar candidatura', 'Acompanhar empresa', 'Encerrada', 'Fora do foco', 'Revisar histórico', 'Processo finalizado', 'Pronta para candidatar'];
  it('não permite voltar etapa após envio nem limpar etapa; Enviada só via Registrar envio', () => {
    const s = sent('2026-12-01');
    expect(() => resolveTransitions(s, { applicationStage: 'Não iniciada' }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(s, { applicationStage: null }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(idealFe(), { applicationStage: 'Enviada' }, q)).toThrow(TransitionError);
  });
  it('Não reenviar não é desligado com histórico de envio', () => {
    expect(() => resolveTransitions(sent('2026-12-01', { doNotResubmit: true }), { doNotResubmit: false }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(rec({ appliedOn: '2026-12-01', doNotResubmit: true }), { doNotResubmit: false }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(idealFe({ doNotResubmit: true }), { doNotResubmit: false }, q)).not.toThrow();
  });
  it('deriva a fila quando o usuário não a define; respeita a fila escolhida', () => {
    const fe = idealFe();
    expect(resolveTransitions(fe, { availability: 'Encerrada' }, q).derived.queue).toBe('Encerrada');
    expect(resolveTransitions(fe, { availability: 'Congelada' }, q).derived.queue).toBe('Acompanhar empresa');
    expect(resolveTransitions(fe, { applicationStage: 'Cadastro incompleto' }, q).derived.queue).toBe('Completar cadastro');
    expect(resolveTransitions(fe, { availability: 'Encerrada', queue: 'Fora do foco' }, q).derived.queue).toBeUndefined();
    const s = sent('2026-12-01', { queue: 'Acompanhar candidatura' });
    expect(resolveTransitions(s, { applicationStage: 'Não avançou' }, q).derived.queue).toBe('Processo finalizado');
    expect(resolveTransitions(s, { applicationStage: 'Entrevista' }, q).derived.queue).toBeUndefined(); // já coerente
    expect(resolveTransitions(s, { availability: 'Encerrada' }, q).derived.queue).toBeUndefined(); // enviada mantém a fila
  });
  it('reabrir vaga encerrada tira da fila Encerrada', () => {
    const closed = idealFe({ availability: 'closed', queue: 'Encerrada' });
    expect(resolveTransitions(closed, { availability: 'A verificar' }, q).derived.queue).toBe('Avaliar vaga');
  });
  it('valida a fila escolhida', () => {
    expect(() => resolveTransitions(idealFe(), { queue: 'Encerrada' }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(idealFe(), { queue: 'Acompanhar candidatura' }, q)).toThrow(TransitionError);
    expect(() => resolveTransitions(sent('2026-12-01'), { queue: 'Avaliar vaga' }, q)).toThrow(TransitionError);
  });
});

// ---------- serviço (provider demo em memória) ----------
const daysAgo = (n: number) => { const d = new Date(`${todayCivil()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const base: DemoSpec = { title: 'x', company: 'c', areas: ['Front-end'], seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' };
const sentSpec = (t: string, appliedOn?: string, o: Partial<DemoSpec> = {}): DemoSpec => ({ ...base, title: t, stage: 'Enviada', queue: 'Acompanhar candidatura', appliedOn, confirmation: 'Comprovante', doNotResubmit: true, ...o });
let pages: () => NotionPage[];
function install(p: () => NotionPage[], schema = demoSchema()) { pages = p; __setProviderForTests(createDemoProvider({ pages: p, schema })); }
const find = async (t: string) => (await getSnapshot({ force: true })).records.find((r) => r.title === t)!;

describe('arquivar e reativar (serviço)', () => {
  beforeEach(() => install(() => [
    demoPage(sentSpec('antiga', daysAgo(20), { availability: 'Aberta confirmada', verifiedAt: '2026-11-01' })),
    demoPage(sentSpec('limite', daysAgo(14))),
    demoPage(sentSpec('recente', daysAgo(13))),
    demoPage(sentSpec('semdata')),
    demoPage({ ...base, title: 'contato', stage: 'Contato recebido', queue: 'Acompanhar candidatura', appliedOn: daysAgo(30), confirmation: 'ok' }),
    demoPage({ ...base, title: 'nao-enviada' }),
  ]));
  it('arquiva só com 14+ dias, grava só Arquivada/Arquivada em e preserva todo o resto', async () => {
    const r = await find('antiga');
    const out = await archiveJob(r.pageId, r.notionLastEditedAt, 'archive');
    expect(out.record).toMatchObject({ archived: true, archivedAt: todayCivil() });
    for (const k of ['applicationStage', 'availability', 'availabilityVerifiedAt', 'queue', 'doNotResubmit', 'appliedOn', 'applicationConfirmation', 'pageId'] as const) expect(out.record[k]).toEqual(r[k]);
    expect(out.record.applicationStage).toBe('sent'); // nunca Não avançou/Encerrada/Expirada
    const snap = await getSnapshot({ force: true });
    expect(snap.records).toHaveLength(6); // nada duplicado/removido
    expect(selectJobs(snap.records, { grupo: 'enviadas', envio: 'sem-retorno' }).map((x) => x.title)).toEqual(['limite']);
    expect(selectJobs(snap.records, { grupo: 'enviadas', envio: 'arquivadas' }).map((x) => x.title)).toEqual(['antiga']);
    expect(selectJobs(snap.records, { grupo: 'todas' }).map((x) => x.title)).toContain('antiga'); // histórico completo
  });
  it('reativar remove o arquivamento e volta ao enquadramento pela data original', async () => {
    const r = await find('antiga');
    const a = await archiveJob(r.pageId, r.notionLastEditedAt, 'archive');
    const b = await archiveJob(r.pageId, a.record.notionLastEditedAt, 'reactivate');
    expect(b.record).toMatchObject({ archived: false, archivedAt: null, appliedOn: r.appliedOn, applicationStage: 'sent', doNotResubmit: true });
    expect(followUp(b.record).state).toBe('no_response');
  });
  it('recusa o que não é elegível', async () => {
    const e = async (t: string, action: 'archive' | 'reactivate' = 'archive') => { const r = await find(t); return archiveJob(r.pageId, r.notionLastEditedAt, action); };
    await expect(e('recente')).rejects.toMatchObject({ status: 422, code: 'NOT_ELIGIBLE' });
    await expect(e('semdata')).rejects.toMatchObject({ status: 422, code: 'NOT_ELIGIBLE' });
    await expect(e('contato')).rejects.toMatchObject({ status: 422, code: 'NOT_ELIGIBLE' });
    await expect(e('nao-enviada')).rejects.toMatchObject({ status: 422 });
    await expect(e('antiga', 'reactivate')).rejects.toMatchObject({ status: 409, code: 'NOT_ARCHIVED' });
    const r = await find('antiga');
    const a = await archiveJob(r.pageId, r.notionLastEditedAt, 'archive');
    await expect(archiveJob(r.pageId, a.record.notionLastEditedAt, 'archive')).rejects.toMatchObject({ status: 409, code: 'ALREADY_ARCHIVED' });
    await expect(archiveJob(r.pageId, r.notionLastEditedAt, 'reactivate')).rejects.toMatchObject({ status: 409, code: 'EDIT_CONFLICT' });
  });
  it('contadores da Home == totais das listas (sem totais fixos)', async () => {
    const snap = await getSnapshot({ force: true });
    const c = buildSummary(snap).counts!.shortcuts.sent;
    const total = (g: string) => applyView(snap.records, 'enviadas', parseFilters({ grupo: g })).length;
    expect(c).toMatchObject({ recent: total('recentes'), noResponse: total('sem-retorno'), archived: total('arquivadas'), all: total('todas') });
    expect(c.dateMissing).toBe(1);
    expect(c.recent + c.noResponse + (c.archived ?? 0) + c.dateMissing).toBe(c.all);
  });
});

describe('arquivamento sem os campos no Notion', () => {
  it('não grava; o plano de esquema propõe os dois campos; contador "Arquivadas" fica indisponível (não zero)', async () => {
    const schema = demoSchema();
    delete schema.properties['Arquivada']; delete schema.properties['Arquivada em'];
    install(() => [demoPage(sentSpec('antiga', daysAgo(20)))], schema);
    const r = await find('antiga');
    expect(r.archived).toBeNull();
    await expect(archiveJob(r.pageId, r.notionLastEditedAt, 'archive')).rejects.toMatchObject({ status: 422, code: 'FIELD_NOT_CONFIGURED' });
    expect(buildSummary(await getSnapshot({ force: true })).counts!.shortcuts.sent.archived).toBeNull();
    const names = computePlan(schema).filter((a) => a.kind === 'add_property').map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(['Arquivada', 'Arquivada em']));
  });
});

describe('registrar envio e edições (serviço)', () => {
  beforeEach(() => install(() => [
    demoPage({ ...base, title: 'a-verificar', availability: 'A verificar', verifiedAt: '2026-11-20' }),
    demoPage({ ...base, title: 'pend', reasons: ['CAPTCHA', 'Login/acesso'], queue: 'Completar cadastro', stage: 'Cadastro incompleto' }),
    demoPage(sentSpec('enviada', daysAgo(2))),
  ]));
  it('registrar envio não altera disponibilidade nem Verificada em', async () => {
    const r = await find('a-verificar');
    const out = await registerApplication(r.pageId, { expectedLastEditedTime: r.notionLastEditedAt, appliedOn: daysAgo(0), confirmed: true, confirmationNote: 'E-mail' });
    expect(out.record).toMatchObject({ availability: 'to_verify', availabilityVerifiedAt: '2026-11-20', applicationStage: 'sent', doNotResubmit: true });
  });
  it('motivos de pendência: remover um, adicionar outro, limpar tudo; opção inválida é recusada', async () => {
    let r = await find('pend');
    let o = await patchJob(r.pageId, r.notionLastEditedAt, { pendencyReasons: ['Login/acesso', 'Confirmar e-mail'] });
    expect(o.record.pendencyReasons.sort()).toEqual(['Confirmar e-mail', 'Login/acesso']);
    o = await patchJob(r.pageId, o.record.notionLastEditedAt, { pendencyReasons: [] });
    expect(o.record.pendencyReasons).toEqual([]);
    r = o.record;
    await expect(patchJob(r.pageId, r.notionLastEditedAt, { pendencyReasons: ['Inexistente'] })).rejects.toBeTruthy();
    const same = await patchJob(r.pageId, r.notionLastEditedAt, { pendencyReasons: [] });
    expect(same.unchanged).toBe(true);
  });
  it('transições: fila acompanha a disponibilidade; etapa de enviada não retrocede; Não reenviar protegido', async () => {
    const r = await find('a-verificar');
    const o = await patchJob(r.pageId, r.notionLastEditedAt, { availability: 'Encerrada' });
    expect(o.record).toMatchObject({ availability: 'closed', queue: 'Encerrada', availabilityVerifiedAt: '2026-11-20' });
    expect((o.notes ?? []).join(' ')).toMatch(/Fila ajustada/);
    const s = await find('enviada');
    await expect(patchJob(s.pageId, s.notionLastEditedAt, { applicationStage: 'Não iniciada' })).rejects.toMatchObject({ status: 422, code: 'INVALID_TRANSITION' });
    await expect(patchJob(s.pageId, s.notionLastEditedAt, { doNotResubmit: false })).rejects.toMatchObject({ status: 422, code: 'INVALID_TRANSITION' });
    const t = await patchJob(s.pageId, s.notionLastEditedAt, { applicationStage: 'Não avançou' });
    expect(t.record).toMatchObject({ applicationStage: 'rejected', queue: 'Processo finalizado', appliedOn: s.appliedOn, doNotResubmit: true });
  });
});
