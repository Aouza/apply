import { describe, expect, it } from 'vitest';
import { normalizeStatus, type RawStatusInput } from '@/lib/domain/status';
import { canonicalUrl, detectDuplicates } from '@/lib/domain/dedup';
import { applyFilters, parseFilters, serializeFilters } from '@/lib/domain/filters';
import { fold, formatCivil, isCivilDate, safeUrl, todayCivil } from '@/lib/domain/text';
import type { JobRecord } from '@/lib/domain/types';

const base: RawStatusInput = { availability: null, applicationStage: null, analysisStage: null, legacyStatus: null, followReason: null, researchSituation: null, opportunityType: null, appliedOn: null };
const st = (o: Partial<RawStatusInput>) => normalizeStatus({ ...base, ...o });

describe('status', () => {
  it('vaga mapeada sem status é desconhecida, nunca aberta/enviada', () => {
    const s = st({});
    expect(s.availability).toBe('unknown');
    expect(s.applicationStage).toBe('unknown');
    expect(s.analysisStage).toBe('unknown');
  });
  it('Futuras com "Abertura não confirmada" não vira encerrada', () => {
    expect(st({ followReason: 'Abertura não confirmada' }).availability).toBe('unknown');
    expect(st({ followReason: 'Vaga encerrada' }).availability).toBe('closed');
  });
  it('Enviada + Encerrada coexistem; data de envio permanece', () => {
    const s = st({ legacyStatus: 'Enviada', researchSituation: 'Encerrada', appliedOn: '2026-12-02' });
    expect(s.applicationStage).toBe('sent');
    expect(s.availability).toBe('closed');
    expect(s.warnings).toEqual([]);
  });
  it('Banco de talentos e Não avançou não definem abertura/encerramento', () => {
    expect(st({ legacyStatus: 'Banco de talentos' }).availability).toBe('unknown');
    expect(st({ legacyStatus: 'Banco de talentos' }).opportunityType).toBe('Banco de talentos');
    const r = st({ legacyStatus: 'Não avançou' });
    expect(r.availability).toBe('unknown');
    expect(r.applicationStage).toBe('rejected');
  });
  it('Descartada é decisão, não encerramento', () => {
    const s = st({ legacyStatus: 'Descartada' });
    expect(s.discarded).toBe(true);
    expect(s.availability).toBe('unknown');
    expect(s.applicationStage).toBe('unknown');
  });
  it('Encerrada/Congelada legados não inventam etapa de candidatura', () => {
    expect(st({ legacyStatus: 'Congelada' })).toMatchObject({ availability: 'frozen', applicationStage: 'unknown' });
  });
  it('Enviada nunca vira Aberta confirmada', () => {
    expect(st({ legacyStatus: 'Enviada' }).availability).toBe('unknown');
  });
  it('Aberta confirmada × encerramento legado gera alerta de divergência', () => {
    const s = st({ availability: 'Aberta confirmada', legacyStatus: 'Encerrada' });
    expect(s.availability).toBe('open');
    expect(s.warnings.join(' ')).toMatch(/divergentes/);
  });
  it('campo estruturado tem precedência, mas conflito é exibido', () => {
    const s = st({ applicationStage: 'Entrevista', legacyStatus: 'Enviada' });
    expect(s.applicationStage).toBe('interview');
    expect(s.warnings.join(' ')).toMatch(/divergentes/);
  });
  it('data de envio sem etapa gera alerta', () => {
    expect(st({ appliedOn: '2026-12-01' }).warnings.length).toBe(1);
  });
});

describe('datas e textos', () => {
  it('data civil não muda de dia', () => {
    expect(formatCivil('2026-12-01')).toBe('01/12/2026');
    expect(isCivilDate('2026-02-30')).toBe(false);
    expect(isCivilDate('2026-12-31')).toBe(true);
    // 01h UTC ainda é dia anterior em São Paulo
    expect(todayCivil(new Date('2026-12-18T01:00:00Z'))).toBe('2026-12-17');
  });
  it('fold ignora caixa e acentos', () => { expect(fold('  Pléno  REACT ')).toBe('pleno react'); });
  it('safeUrl bloqueia javascript:', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
    expect(safeUrl('https://a.test/x')).toBe('https://a.test/x');
  });
});

const rec = (o: Partial<JobRecord>): JobRecord => ({
  pageId: 'p', sourceDataSourceId: 'ds', collection: 'frontend', notionUrl: 'https://n.test/p', title: 'Dev', company: null,
  externalIdentifier: null, applicationUrl: null, sourceUrl: null, sourceLabel: null, profile: null, inferredProfile: null, seniority: null,
  technologies: [], workMode: null, contract: null, availability: 'unknown', availabilityOrigin: null, applicationStage: 'unknown', applicationStageOrigin: null,
  analysisStage: 'unknown', opportunityType: null, priority: null, discarded: false, followReason: null, researchSituation: null, doNotResubmit: null,
  nextAction: null, notes: null, appliedOn: null, applicationConfirmation: null, availabilityVerifiedAt: null, availabilityEvidenceUrl: null, lastChecked: null,
  operationalUpdatedAt: null, notionLastEditedAt: '2026-12-01T00:00:00.000Z', fetchedAt: '2026-12-17T00:00:00.000Z', rawStatuses: {}, warnings: [],
  duplicates: [], editableFields: [], editBlocked: {}, extras: [], ...o,
});

describe('duplicidade', () => {
  it('canonicaliza URL sem tracking e ignora destinos genéricos', () => {
    expect(canonicalUrl('https://WWW.x.test/job/1/?utm_source=a&id=7#top')).toBe('x.test/job/1?id=7');
    expect(canonicalUrl('https://x.test/careers')).toBeNull();
    expect(canonicalUrl('https://x.test/login')).toBeNull();
    expect(canonicalUrl('ftp://x.test/a')).toBeNull();
  });
  it('mesma empresa com IDs diferentes não funde', () => {
    const r = detectDuplicates([
      rec({ pageId: 'a', company: 'Beta', title: 'Dev React', externalIdentifier: 'BT-77', applicationUrl: 'https://b.test/jobs/77' }),
      rec({ pageId: 'b', company: 'Beta', title: 'Dev React', externalIdentifier: 'BT-91', applicationUrl: 'https://b.test/jobs/91' }),
    ]);
    expect(r.records.every((x) => x.duplicates.length === 0)).toBe(true);
    expect(r.uniqueEstimate).toBe(2);
  });
  it('mesmo identificador/URL => suspeita forte, sem excluir nada', () => {
    const r = detectDuplicates([
      rec({ pageId: 'a', company: 'Alfa', externalIdentifier: 'ALFA-1042', applicationUrl: 'https://v.test/1042?utm_x=1' }),
      rec({ pageId: 'b', collection: 'fullstack', company: 'Alfa', externalIdentifier: 'alfa 1042', applicationUrl: 'https://v.test/1042' }),
    ]);
    expect(r.records).toHaveLength(2);
    expect(r.records[0]!.duplicates[0]!.strength).toBe('strong');
    expect(r.uniqueEstimate).toBe(1);
  });
  it('empresa + cargo semelhante sem IDs => apenas revisão', () => {
    const r = detectDuplicates([rec({ pageId: 'a', company: 'X', title: 'Dev React Pleno' }), rec({ pageId: 'b', company: 'X', title: 'Dev React (Remoto)' })]);
    expect(r.records[0]!.duplicates[0]!.strength).toBe('review');
    expect(r.uniqueEstimate).toBe(2);
    expect(r.uncertain).toBe(true);
  });
  it('mesmo pageId repetido vira um registro', () => {
    expect(detectDuplicates([rec({ pageId: 'a' }), rec({ pageId: 'a' })]).records).toHaveLength(1);
  });
});

describe('filtros', () => {
  const rs = [
    rec({ pageId: '1', title: 'Pleno React', company: 'Açaí Ltda', contract: 'CLT', availability: 'open', technologies: ['React'] }),
    rec({ pageId: '2', title: 'Outro', company: 'Zeta', contract: null, availability: 'unknown' }),
  ];
  it('busca ignora caixa e acentos', () => { expect(applyFilters(rs, parseFilters({ q: 'ACAI react' })).map((r) => r.pageId)).toEqual(['1']); });
  it('"Não informado" filtra valores ausentes', () => { expect(applyFilters(rs, parseFilters({ contract: '__none__' })).map((r) => r.pageId)).toEqual(['2']); });
  it('URL ↔ filtros é reversível', () => {
    const f = parseFilters({ q: 'x', avail: 'open,frozen', sort: 'company', page: '3' });
    expect(parseFilters(serializeFilters(f))).toEqual(f);
  });
  it('ordenação desempata por edição e ID', () => {
    const a = rec({ pageId: 'b', operationalUpdatedAt: '2026-12-01' }), b = rec({ pageId: 'a', operationalUpdatedAt: '2026-12-01' });
    expect(applyFilters([a, b], parseFilters({})).map((r) => r.pageId)).toEqual(['a', 'b']);
  });
});
