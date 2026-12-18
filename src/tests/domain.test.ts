import { describe, expect, it } from 'vitest';
import { normalizeStatus } from '@/lib/domain/status';
import { canonicalUrl, detectDuplicates } from '@/lib/domain/dedup';
import { applyView, parseFilters, selectionFor, serializeFilters, viewHeading } from '@/lib/domain/filters';
import { fold, formatCivil, isCivilDate, safeUrl, todayCivil } from '@/lib/domain/text';
import {
  PENDING_GROUPS, PROFILE_RECORTES, blockedNotSent, canBePending, evalRecorte, historyToReview, inRecorte, incompleteForRecorte,
  isClosed, isSent, notSentUnblocked, pendingGroup, selectJobs, sendToVerify,
} from '@/lib/domain/selectors';
import { primaryAction } from '@/lib/domain/actions';
import { idealFe, rec } from './fixtures';

describe('status (campos novos; legados nunca prevalecem)', () => {
  const st = (availability: string | null, applicationStage: string | null, appliedOn: string | null = null) => normalizeStatus({ availability, applicationStage, appliedOn });
  it('campos vazios => desconhecido, nunca aberta/enviada/não iniciada', () => {
    expect(st(null, null)).toMatchObject({ availability: 'unknown', applicationStage: 'unknown', warnings: [] });
  });
  it('reconhece todas as opções do Notion, incluindo Banco de talentos, Envio a confirmar e A confirmar', () => {
    expect(st('Banco de talentos', 'Envio a confirmar')).toMatchObject({ availability: 'talent_bank', applicationStage: 'send_to_confirm' });
    expect(st('Aberta confirmada', 'Não iniciada')).toMatchObject({ availability: 'open', applicationStage: 'not_started' });
    expect(st('Congelada', 'A confirmar')).toMatchObject({ availability: 'frozen', applicationStage: 'to_confirm' });
    expect(st('Encerrada', 'Enviada')).toMatchObject({ availability: 'closed', applicationStage: 'sent' });
  });
  it('valor não reconhecido vira alerta, não enviada', () => {
    const s = st('Talvez', 'Inscrição existente');
    expect(s.availability).toBe('unknown'); expect(s.applicationStage).toBe('unknown'); expect(s.warnings).toHaveLength(2);
  });
  it('data de envio sem etapa de envio gera alerta', () => {
    expect(st('A verificar', 'Não iniciada', '2026-12-01').warnings).toHaveLength(1);
    expect(st('A verificar', 'Enviada', '2026-12-01').warnings).toEqual([]);
  });
});

describe('datas e textos', () => {
  it('data civil não muda de dia', () => {
    expect(formatCivil('2026-12-01')).toBe('01/12/2026');
    expect(isCivilDate('2026-02-30')).toBe(false);
    expect(todayCivil(new Date('2026-12-18T01:00:00Z'))).toBe('2026-12-17');
  });
  it('fold ignora caixa e acentos', () => { expect(fold('  Pléno  REACT ')).toBe('pleno react'); });
  it('safeUrl bloqueia javascript:', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('https://a.test/x')).toBe('https://a.test/x');
  });
});

describe('duplicidade', () => {
  it('canonicaliza URL sem tracking e ignora destinos genéricos', () => {
    expect(canonicalUrl('https://WWW.x.test/job/1/?utm_source=a&id=7#top')).toBe('x.test/job/1?id=7');
    expect(canonicalUrl('https://x.test/careers')).toBeNull();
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
      rec({ pageId: 'b', company: 'Alfa', externalIdentifier: 'alfa 1042', applicationUrl: 'https://v.test/1042' }),
    ]);
    expect(r.records).toHaveLength(2);
    expect(r.records[0]!.duplicates[0]!.strength).toBe('strong');
    expect(r.uniqueEstimate).toBe(1);
  });
});

describe('filtros e URL', () => {
  it('URL ↔ filtros é reversível (inclui recorte, grupo, nível e depende)', () => {
    const f = parseFilters({ q: 'x', recorte: 'frontend-react-pleno', nivel: 'pleno-senior', grupo: 'nao-enviadas', depende: 'Alison', disp: 'open,frozen', sort: 'company', page: '3' });
    expect(f.recorte).toBe('frontend-react-pleno');
    expect(parseFilters(serializeFilters(f))).toEqual(f);
  });
  it('valores inválidos de recorte/nível são ignorados', () => {
    const f = parseFilters({ recorte: 'xx', nivel: 'yy' });
    expect(f.recorte).toBeNull(); expect(f.nivel).toBeNull();
  });
  it('busca ignora caixa e acentos e "Não informado" filtra ausentes', () => {
    const rs = [rec({ pageId: '1', title: 'Pleno React', company: 'Açaí Ltda', contract: 'CLT' }), rec({ pageId: '2', title: 'Outro', company: 'Zeta' })];
    expect(applyView(rs, 'vagas', parseFilters({ q: 'ACAI react' })).map((r) => r.pageId)).toEqual(['1']);
    expect(applyView(rs, 'vagas', parseFilters({ contract: '__none__' })).map((r) => r.pageId)).toEqual(['2']);
  });
  it('cabeçalho legível', () => {
    expect(viewHeading('vagas', parseFilters({ recorte: 'frontend-react-pleno', grupo: 'nao-enviadas' }))).toBe('Front-end React Pleno · Ainda não enviadas');
    expect(viewHeading('pendencias', parseFilters({ grupo: 'captcha-acesso', depende: 'Alison' }))).toBe('CAPTCHA / acesso · depende de Alison');
  });
});

// ---------------- seletores / critérios de aceite ----------------

const pendingKinds = {
  notSent: idealFe({ pageId: 'ns' }),
  blockedCaptcha: idealFe({ pageId: 'cap', pendencyReasons: ['CAPTCHA'], dependsOn: 'Alison' }),
  blockedEmail: idealFe({ pageId: 'em', pendencyReasons: ['Confirmar e-mail'] }),
  blockedData: idealFe({ pageId: 'dt', pendencyReasons: ['Dados/documentos'] }),
  blockedOther: idealFe({ pageId: 'ot', pendencyReasons: ['Outro'] }),
  incomplete: idealFe({ pageId: 'inc', applicationStage: 'incomplete' }),
  sendToConfirm: idealFe({ pageId: 'stc', applicationStage: 'send_to_confirm' }),
  historyStage: idealFe({ pageId: 'hs', applicationStage: 'to_confirm' }),
  historyQueue: idealFe({ pageId: 'hq', queue: 'Revisar histórico' }),
};
const nonPending = {
  sent: idealFe({ pageId: 'sent', applicationStage: 'sent', availability: 'open' }),
  sentClosed: idealFe({ pageId: 'sc', applicationStage: 'sent', availability: 'closed' }),
  contact: idealFe({ pageId: 'ct', applicationStage: 'contact' }),
  interview: idealFe({ pageId: 'iv', applicationStage: 'interview' }),
  rejected: idealFe({ pageId: 'rj', applicationStage: 'rejected', availability: 'closed' }),
  closed: idealFe({ pageId: 'cl', availability: 'closed' }),
  frozen: idealFe({ pageId: 'fz', availability: 'frozen' }),
  bank: idealFe({ pageId: 'bk', availability: 'talent_bank' }),
  discarded: idealFe({ pageId: 'ds', queue: 'Fora do foco' }),
  unknownAvail: idealFe({ pageId: 'ua', availability: 'unknown' }),
};
const all = [...Object.values(pendingKinds), ...Object.values(nonPending)];

describe('seletores de pendência (AC: partição e grupos)', () => {
  it('canBePending exclui banco, congelada, encerrada, descartada e qualquer envio/processo', () => {
    expect(all.filter(canBePending).map((r) => r.pageId).sort()).toEqual(Object.values(pendingKinds).map((r) => r.pageId).sort());
  });
  it('partição disjunta: não enviadas + bloqueadas + envio a conferir + histórico = pendentes', () => {
    const pend = all.filter(canBePending);
    const parts = [notSentUnblocked, blockedNotSent, sendToVerify, (r: typeof pend[number]) => historyToReview(r)];
    for (const r of pend) expect(parts.filter((p) => p(r)).length, r.pageId).toBe(1);
    expect(pend.length).toBe(parts.reduce((s, p) => s + pend.filter(p).length, 0));
  });
  it('cada pendente tem exatamente um grupo principal; não pendentes não têm', () => {
    for (const r of all) expect(pendingGroup(r) !== null).toBe(canBePending(r));
    const total = PENDING_GROUPS.reduce((s, g) => s + selectJobs(all, { pendente: g.id }).length, 0);
    expect(total).toBe(all.filter(canBePending).length);
  });
  it('precedência dos grupos', () => {
    expect(pendingGroup(pendingKinds.blockedCaptcha)).toBe('captcha-acesso');
    expect(pendingGroup(pendingKinds.blockedEmail)).toBe('confirmar-email');
    expect(pendingGroup(pendingKinds.blockedData)).toBe('dados-erro-outro');
    expect(pendingGroup(pendingKinds.incomplete)).toBe('completar-cadastro');
    expect(pendingGroup(pendingKinds.sendToConfirm)).toBe('conferir-envio');
    expect(pendingGroup(pendingKinds.historyStage)).toBe('revisar-historico');
    expect(pendingGroup(pendingKinds.notSent)).toBe('nao-enviadas');
    // histórico sobrepõe motivo; envio a conferir sobrepõe e-mail; confirmar envio fica em "conferir envio"
    expect(pendingGroup(idealFe({ applicationStage: 'to_confirm', pendencyReasons: ['CAPTCHA'] }))).toBe('revisar-historico');
    expect(pendingGroup(idealFe({ applicationStage: 'send_to_confirm', pendencyReasons: ['Confirmar e-mail', 'Confirmar envio'] }))).toBe('conferir-envio');
  });
  it('dois motivos => duas etiquetas, um grupo principal (CAPTCHA antes de erro da plataforma)', () => {
    const r = idealFe({ pendencyReasons: ['Erro da plataforma', 'CAPTCHA'] });
    expect(r.pendencyReasons).toHaveLength(2);
    expect(pendingGroup(r)).toBe('captcha-acesso');
    expect(selectJobs([r], { pendente: 'bloqueadas' })).toHaveLength(1);
  });
  it('Envio a confirmar e histórico incerto não contam como enviada nem como "não enviada"', () => {
    for (const r of [pendingKinds.sendToConfirm, pendingKinds.historyStage]) {
      expect(isSent(r)).toBe(false); expect(notSentUnblocked(r)).toBe(false); expect(blockedNotSent(r)).toBe(false);
    }
    expect(historyToReview(rec({ applicationStage: 'unknown' }))).toBe(true); // etapa ausente: nunca "não enviada"
  });
  it('enviada e depois encerrada aparece em Enviadas e Encerradas, não em Pendências', () => {
    const r = nonPending.sentClosed;
    expect(isSent(r) && isClosed(r)).toBe(true);
    expect(canBePending(r)).toBe(false);
    expect(selectJobs(all, { grupo: 'enviadas' }).map((x) => x.pageId)).toContain('sc');
    expect(selectJobs(all, { grupo: 'encerradas' }).map((x) => x.pageId)).toContain('sc');
    expect(selectJobs(all, { pendente: 'todas' }).map((x) => x.pageId)).not.toContain('sc');
  });
  it('contato, entrevista e não avançou não inflam Enviadas', () => {
    expect(selectJobs(all, { grupo: 'enviadas' }).map((r) => r.pageId).sort()).toEqual(['sc', 'sent']);
  });
  it('"Não reenviar" não é prova de envio', () => {
    expect(isSent(idealFe({ doNotResubmit: true }))).toBe(false);
  });
  it('depende=Alison considera apenas pendências', () => {
    expect(selectJobs(all, { pendente: 'todas', depende: 'alison' }).map((r) => r.pageId)).toEqual(['cap']);
  });
  it('bloqueio sem motivo é "Motivo a detalhar"', () => {
    expect(primaryAction(pendingKinds.incomplete).label).toBe('Continuar cadastro');
    expect(primaryAction(pendingKinds.blockedCaptcha).label).toBe('Resolver acesso');
    expect(primaryAction(pendingKinds.blockedEmail).label).toBe('Abrir validação de e-mail');
    expect(primaryAction(pendingKinds.sendToConfirm).label).toBe('Conferir envio');
    expect(primaryAction(nonPending.sent).label).toBe('Ver candidatura');
    expect(primaryAction(pendingKinds.notSent).label).toBe('Avaliar vaga');
  });
});

describe('recortes de perfil (AC: cinco cartões)', () => {
  const by = (id: Parameters<typeof inRecorte>[1], rs = all, nivel?: Parameters<typeof inRecorte>[2]) => rs.filter((r) => inRecorte(r, id, nivel)).map((r) => r.pageId);

  it('React Native sem React web fica fora de Front-end React Pleno e entra em Somente Mobile', () => {
    const rn = idealFe({ pageId: 'rn', areas: ['Mobile'], webRole: 'Não anunciada', mobileRole: 'Exigida', reactWeb: 'Não anunciado' });
    expect(inRecorte(rn, 'frontend-react-pleno')).toBe(false);
    expect(inRecorte(rn, 'somente-mobile')).toBe(true);
  });
  it('Pleno é exato: Pleno/Sênior, Júnior/Pleno e nível desconhecido ficam fora, mas alcançáveis pelos chips', () => {
    const ps = idealFe({ pageId: 'ps', seniority: 'Pleno/Sênior' });
    const jp = idealFe({ pageId: 'jp', seniority: 'Júnior/Pleno' });
    const unk = idealFe({ pageId: 'unk', seniority: 'A confirmar' });
    const empty = idealFe({ pageId: 'emp', seniority: undefined });
    const rs = [idealFe({ pageId: 'ok' }), ps, jp, unk, empty];
    expect(by('frontend-react-pleno', rs)).toEqual(['ok']);
    expect(by('frontend-react-pleno', rs, 'pleno-senior').sort()).toEqual(['jp', 'ok', 'ps']);
    expect(by('frontend-react-pleno', rs, 'a-confirmar').sort()).toEqual(['emp', 'unk']);
  });
  it('Web e Mobile: obrigatório nos dois aparece em ambos os recortes compatíveis; web opcional não é Web e Mobile', () => {
    const both = idealFe({ pageId: 'both', areas: ['Front-end', 'Mobile'], mobileRole: 'Exigida' });
    const optionalWeb = idealFe({ pageId: 'opt', areas: ['Mobile'], webRole: 'Diferencial', mobileRole: 'Exigida' });
    expect(inRecorte(both, 'web-mobile')).toBe(true);
    expect(inRecorte(both, 'frontend-react-pleno')).toBe(true);
    expect(inRecorte(optionalWeb, 'web-mobile')).toBe(false);
    expect(inRecorte(optionalWeb, 'somente-mobile')).toBe(false);
  });
  it('Full Stack Sênior não entra no atalho Sênior Front-end/Mobile; Full Stack + Front-end Pleno não entra em Front-end React Pleno', () => {
    expect(inRecorte(idealFe({ areas: ['Full Stack'], seniority: 'Sênior' }), 'senior-frontend-mobile')).toBe(false);
    expect(inRecorte(idealFe({ areas: ['Front-end', 'Full Stack'], seniority: 'Sênior' }), 'senior-frontend-mobile')).toBe(false);
    expect(inRecorte(idealFe({ areas: ['Front-end'], seniority: 'Sênior' }), 'senior-frontend-mobile')).toBe(true);
    expect(inRecorte(idealFe({ areas: ['Mobile'], seniority: 'Especialista', webRole: 'Não anunciada', mobileRole: 'Exigida', technologies: ['React Native'] }), 'senior-frontend-mobile')).toBe(true);
    const fs = idealFe({ areas: ['Front-end', 'Full Stack'] });
    expect(inRecorte(fs, 'frontend-react-pleno')).toBe(false);
    expect(inRecorte(fs, 'fullstack-react-pleno')).toBe(true);
  });
  it('título genérico com requisitos explícitos entra; React só como diferencial não entra (o título é irrelevante)', () => {
    expect(inRecorte(idealFe({ title: 'Desenvolvedor de Software', reactWeb: 'Exigido' }), 'frontend-react-pleno')).toBe(true);
    expect(inRecorte(idealFe({ title: 'Front-end React', reactWeb: 'Diferencial' }), 'frontend-react-pleno')).toBe(false);
    expect(inRecorte(idealFe({ title: 'Front-end Next.js', reactWeb: 'Não anunciado' }), 'frontend-react-pleno')).toBe(false);
    expect(inRecorte(idealFe({ reactWeb: 'Alternativa aceita' }), 'frontend-react-pleno')).toBe(true);
  });
  it('"A confirmar" nunca vira exclusão silenciosa: classificação incompleta é contada à parte, não como zero', () => {
    const unknownReact = idealFe({ pageId: 'u1', reactWeb: 'A confirmar' });
    const missingWeb = idealFe({ pageId: 'u2', webRole: undefined as unknown as string | null });
    const sure = idealFe({ pageId: 's1' });
    const rs = [unknownReact, missingWeb, sure];
    expect(evalRecorte(unknownReact, 'frontend-react-pleno')).toBe('unknown');
    expect(rs.filter((r) => incompleteForRecorte(r, 'frontend-react-pleno')).map((r) => r.pageId).sort()).toEqual(['u1', 'u2']);
    expect(selectJobs(rs, { recorte: 'frontend-react-pleno' }).map((r) => r.pageId)).toEqual(['s1']);
    expect(selectJobs(rs, { recorte: 'frontend-react-pleno', grupo: 'classificar' })).toHaveLength(2);
  });
  it('campos independentes: mobile desconhecido não impede entrar no card web ideal; só falta para Web e Mobile', () => {
    const r = idealFe({ mobileRole: 'A confirmar' });
    expect(inRecorte(r, 'frontend-react-pleno')).toBe(true);
    expect(evalRecorte(r, 'web-mobile')).toBe('unknown');
    expect(evalRecorte(idealFe({ mobileRole: 'A confirmar', areas: ['Front-end'] }), 'somente-mobile')).toBe('no'); // web Exigida contradiz "somente mobile"
  });
  it('recortes sobrepõem-se e cada contador usa o mesmo seletor da lista', () => {
    for (const rc of PROFILE_RECORTES) {
      const sel = selectJobs(all, { recorte: rc.id, grupo: 'nao-enviadas' });
      expect(applyView(all, 'vagas', parseFilters({ recorte: rc.id, grupo: 'nao-enviadas' })).map((r) => r.pageId).sort()).toEqual(sel.map((r) => r.pageId).sort());
    }
  });
  it('seleção por visão: pendências usa o grupo; enviadas/encerradas fixam o grupo', () => {
    expect(selectionFor('pendencias', parseFilters({ grupo: 'captcha-acesso' }))).toMatchObject({ pendente: 'captcha-acesso' });
    expect(selectionFor('pendencias', parseFilters({ grupo: 'qualquer' }))).toMatchObject({ pendente: 'todas' });
    expect(selectionFor('enviadas', parseFilters({ grupo: 'encerradas' }))).toMatchObject({ grupo: 'enviadas' });
  });
});
