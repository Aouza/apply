import { PLAN_SPECS } from './schema-plan';
import type { DataSourceSchema, NotionBlock, NotionPage, NotionProperty, NotionProvider, SchemaProperty } from './types';

/** Dados 100% fictícios. Empresas, vagas e links não existem. Mesmo formato da base central real. */
export const DEMO_DATA_SOURCE_ID = '11111111-1111-4111-8111-111111111111';

const opts = (name: string) => PLAN_SPECS.find((s) => s.name === name)?.options;

/** Esquema da base central (igual ao de produção, após a preparação de 18/12). */
export function demoSchema(): DataSourceSchema {
  const defs: Record<string, [string, string[]?]> = {
    Vaga: ['title'], Empresa: ['rich_text'], Identificador: ['rich_text'], Link: ['url'], Fonte: ['url'], Stack: ['rich_text'],
    Contrato: ['select', ['CLT', 'PJ', 'PJ ou cooperado', 'Não informado']],
    Modalidade: ['select', ['Remoto', 'Híbrido', 'Presencial', 'Não informada', 'A esclarecer']],
    Área: ['multi_select', opts('Área')], Senioridade: ['select', opts('Senioridade')],
    'Etapa da candidatura': ['select', opts('Etapa da candidatura')],
    'Disponibilidade da vaga': ['select', opts('Disponibilidade da vaga')],
    'Fila de trabalho': ['select', opts('Fila de trabalho')],
    'Origem do registro': ['select', ['Histórico', 'Mapeamento']], 'Motivo da organização': ['rich_text'], 'Organizado em': ['date'],
    'Confirmação da candidatura': ['rich_text'], 'Verificada em': ['date'], 'Evidência de disponibilidade': ['url'],
    Arquivada: ['checkbox'], 'Arquivada em': ['date'],
    'Não reenviar': ['checkbox'], 'Data de envio': ['date'], 'Próxima ação': ['rich_text'], 'Observações e próxima ação': ['rich_text'],
    'Restrições e lacunas': ['rich_text'], 'Backend obrigatório': ['checkbox'], 'Também exige web': ['select', ['Sim', 'Diferencial', 'Não mencionado', 'A confirmar']],
    'Atualização do registro': ['date'], 'Última checagem': ['date'],
    'Motivos de pendência': ['multi_select', opts('Motivos de pendência')], 'Depende de': ['select', opts('Depende de')],
    'Detalhe da pendência': ['rich_text'], 'Link da pendência': ['url'],
    'Atuação web': ['select', opts('Atuação web')], 'Atuação mobile': ['select', opts('Atuação mobile')], 'React web na vaga': ['select', opts('React web na vaga')],
    // legados (apenas histórico)
    Status: ['select', ['Enviada', 'Inscrição existente', 'Entrevista', 'Contato recebido', 'Cadastro incompleto', 'Encerrada', 'Descartada']],
    Nível: ['select', ['Pleno', 'Sênior']], Perfil: ['select', ['Front-end', 'Full Stack']], Disponibilidade: ['select', ['Aberta confirmada', 'A verificar']],
    'Situação da pesquisa': ['select', ['A verificar', 'Encerrada']], 'Motivo para acompanhar': ['select', ['Vaga encerrada']],
  };
  const properties: Record<string, SchemaProperty> = {};
  let i = 0;
  for (const [name, [type, options]] of Object.entries(defs)) properties[name] = { id: `p${i++}`, name, type, options };
  return { id: DEMO_DATA_SOURCE_ID, title: 'Vagas — base central (demo)', properties };
}

const sel = (n: string | null | undefined): NotionProperty => ({ type: 'select', select: n ? { name: n } : null });
const multi = (xs: string[] | undefined): NotionProperty => ({ type: 'multi_select', multi_select: (xs ?? []).map((name) => ({ name })) });
const rt = (s: string | null | undefined): NotionProperty => ({ type: 'rich_text', rich_text: s ? [{ plain_text: s }] : [] });
const url = (s: string | null | undefined): NotionProperty => ({ type: 'url', url: s ?? null });
const date = (s: string | null | undefined): NotionProperty => ({ type: 'date', date: s ? { start: s } : null });
const chk = (b: boolean | undefined): NotionProperty => ({ type: 'checkbox', checkbox: b === true });

export interface DemoSpec {
  title: string; company: string; identifier?: string; link?: string | null; source?: string | null; stack?: string;
  areas?: string[]; seniority?: string; availability?: string; stage?: string; queue?: string;
  reasons?: string[]; dependsOn?: string; detail?: string; detailUrl?: string;
  web?: string; mobile?: string; react?: string;
  doNotResubmit?: boolean; archived?: boolean; archivedAt?: string; appliedOn?: string; confirmation?: string;
  mode?: string; contract?: string; notes?: string; nextAction?: string; verifiedAt?: string; lastChecked?: string; operationalUpdatedAt?: string;
  legacyStatus?: string; edited?: string; id?: string;
}

let counter = 0;
/** Data civil N dias antes de hoje (o seed demo é relativo ao dia, para o prazo de 14 dias fazer sentido). */
const daysAgo = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Cria uma página no formato da API do Notion. Campos omitidos ficam vazios (nunca "zero"). */
export function demoPage(s: DemoSpec): NotionPage {
  const id = s.id ?? `aaaaaaaa-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
  return {
    id, url: `https://www.notion.so/demo-${id.replace(/-/g, '')}`,
    last_edited_time: s.edited ?? '2026-12-10T12:00:00.000Z',
    parent: { type: 'data_source_id', data_source_id: DEMO_DATA_SOURCE_ID },
    properties: {
      Vaga: { type: 'title', title: [{ plain_text: s.title }] }, Empresa: rt(s.company), Identificador: rt(s.identifier), Link: url(s.link), Fonte: url(s.source),
      Stack: rt(s.stack), Contrato: sel(s.contract), Modalidade: sel(s.mode),
      Área: multi(s.areas), Senioridade: sel(s.seniority), 'Etapa da candidatura': sel(s.stage), 'Disponibilidade da vaga': sel(s.availability),
      'Fila de trabalho': sel(s.queue), 'Origem do registro': sel(null), 'Motivo da organização': rt(null), 'Organizado em': date('2026-12-18'),
      'Confirmação da candidatura': rt(s.confirmation), 'Verificada em': date(s.verifiedAt), 'Evidência de disponibilidade': url(null),
      Arquivada: chk(s.archived), 'Arquivada em': date(s.archivedAt),
      'Não reenviar': chk(s.doNotResubmit), 'Data de envio': date(s.appliedOn), 'Próxima ação': rt(s.nextAction), 'Observações e próxima ação': rt(s.notes),
      'Restrições e lacunas': rt(null), 'Backend obrigatório': chk(false), 'Também exige web': sel(null),
      'Atualização do registro': date(s.operationalUpdatedAt), 'Última checagem': date(s.lastChecked),
      'Motivos de pendência': multi(s.reasons), 'Depende de': sel(s.dependsOn), 'Detalhe da pendência': rt(s.detail), 'Link da pendência': url(s.detailUrl),
      'Atuação web': sel(s.web), 'Atuação mobile': sel(s.mobile), 'React web na vaga': sel(s.react),
      Status: sel(s.legacyStatus), Nível: sel(null), Perfil: sel(null), Disponibilidade: sel(null), 'Situação da pesquisa': sel(null), 'Motivo para acompanhar': sel(null),
    },
  };
}

/** Conjunto de demonstração: cobre cada cartão de perfil, grupo de pendência e caso de borda. */
export function demoSeed(): NotionPage[] {
  counter = 0;
  const FE = ['Front-end'], FS = ['Full Stack'], MB = ['Mobile'];
  return [
    // Front-end React Pleno
    demoPage({ title: 'Desenvolvedor Front-end React Pleno', company: 'Alfa Soluções', identifier: 'ALFA-1042', link: 'https://vagas.exemplo.test/alfa/1042?utm_source=feed', stack: 'React, TypeScript', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', mode: 'Remoto', contract: 'CLT', notes: 'Descrição lida; requisitos compatíveis.', edited: '2026-12-14T11:00:00.000Z', operationalUpdatedAt: '2026-12-14' }),
    demoPage({ title: 'Front-end React Pleno (anúncio repetido)', company: 'Alfa Soluções', identifier: 'ALFA-1042', link: 'https://vagas.exemplo.test/alfa/1042', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', mode: 'Remoto', contract: 'CLT' }),
    demoPage({ title: 'Engenheiro Front-end React/TypeScript', company: 'Beta Tecnologia', identifier: 'BT-77', link: 'https://beta.exemplo.test/jobs/77', areas: FE, seniority: 'Pleno', availability: 'Aberta confirmada', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'Não anunciada', react: 'Exigido', appliedOn: daysAgo(16), confirmation: 'E-mail de confirmação do portal.', doNotResubmit: true, verifiedAt: '2026-12-02', nextAction: 'Aguardar retorno; revisar em 7 dias.', mode: 'Híbrido', contract: 'CLT', edited: '2026-12-09T15:00:00.000Z', operationalUpdatedAt: '2026-12-09' }),
    demoPage({ title: 'Desenvolvedor React Pleno', company: 'Beta Tecnologia', identifier: 'BT-91', link: 'https://beta.exemplo.test/jobs/91', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Cadastro incompleto', queue: 'Completar cadastro', reasons: ['Completar cadastro'], dependsOn: 'Alison', detail: 'Concluir cadastro: faltam perguntas da etapa 4.', detailUrl: 'https://beta.exemplo.test/cadastro', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', mode: 'Remoto', contract: 'PJ' }),
    demoPage({ title: 'Front-end Angular e React', company: 'Gama Sistemas', identifier: 'G-5521', link: 'https://gama.exemplo.test/vaga/5521', areas: FE, seniority: 'Pleno', availability: 'Encerrada', stage: 'Enviada', queue: 'Encerrada', web: 'Exigida', mobile: 'A confirmar', react: 'Alternativa aceita', appliedOn: '2026-10-15', confirmation: 'Comprovante do portal.', lastChecked: '2026-12-05', verifiedAt: '2026-12-05', doNotResubmit: true, mode: 'Híbrido', contract: 'CLT' }),
    demoPage({ title: 'Front-end Pleno/Sênior React', company: 'Tau Seguros', identifier: 'TAU-88', link: 'https://tau.exemplo.test/vagas/88', areas: FE, seniority: 'Pleno/Sênior', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React (nível a confirmar)', company: 'Ro Fintech', identifier: 'RO-3', link: 'https://ro.exemplo.test/jobs/3', areas: FE, seniority: 'A confirmar', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end Next.js (React web a confirmar)', company: 'Ro Fintech', identifier: 'RO-4', link: 'https://ro.exemplo.test/jobs/4', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'A confirmar' }),
    demoPage({ title: 'Front-end Vue (React só diferencial)', company: 'Quick Tech', identifier: 'QT-1', link: 'https://quick.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'Não anunciada', react: 'Diferencial' }),
    // Full Stack
    demoPage({ title: 'Desenvolvedor Full Stack React + Node', company: 'Sigma Cloud', identifier: 'SC-2001', link: 'https://sigma.exemplo.test/2001', areas: FS, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', stack: 'React, Node.js, PostgreSQL', mode: 'Remoto', contract: 'CLT' }),
    demoPage({ title: 'Full Stack Sênior (React, Java)', company: 'Tau Seguros', identifier: 'TAU-90', link: 'https://tau.exemplo.test/vagas/90', areas: FS, seniority: 'Sênior', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end IA Pleno (BFF Node)', company: 'ICON Demo', identifier: 'ICON-1', link: 'https://icon.exemplo.test/1', areas: ['Front-end', 'Full Stack'], seniority: 'Pleno', availability: 'A verificar', stage: 'Envio a confirmar', queue: 'Confirmar envio', reasons: ['Confirmar envio'], dependsOn: 'Agente', detail: 'Resposta 201 sem confirmação visível; conferir e-mail específico. Não reenviar.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', doNotResubmit: true }),
    demoPage({ title: 'Full Stack Genérico (requisitos web explícitos)', company: 'Sigma Cloud', identifier: 'SC-2002', link: 'https://sigma.exemplo.test/2002', areas: FS, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Alternativa aceita' }),
    // Mobile / Web e Mobile
    demoPage({ title: 'Desenvolvedor React Native Pleno', company: 'Kappa Apps', identifier: 'KA-31', link: 'https://kappa.exemplo.test/vagas/31', areas: MB, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Não anunciada', mobile: 'Exigida', react: 'Não anunciado', stack: 'React Native, Expo' }),
    demoPage({ title: 'React Native e React Web', company: 'Lambda Pay', identifier: 'LP-7', link: 'https://lambda.exemplo.test/7', areas: ['Front-end', 'Mobile'], seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'Exigida', react: 'Exigido' }),
    demoPage({ title: 'Mobile com web como diferencial', company: 'Lambda Pay', identifier: 'LP-8', link: 'https://lambda.exemplo.test/8', areas: ['Front-end', 'Mobile'], seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Diferencial', mobile: 'Exigida', react: 'Diferencial' }),
    // Envios para o prazo de 14 dias (datas relativas a hoje)
    demoPage({ title: 'Front-end React (enviada há 3 dias)', company: 'Recente Demo', identifier: 'RC-1', link: 'https://recente.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', appliedOn: daysAgo(3), confirmation: 'Comprovante na tela do portal.', doNotResubmit: true }),
    demoPage({ title: 'Front-end React (enviada há 13 dias)', company: 'Recente Demo', identifier: 'RC-2', link: 'https://recente.exemplo.test/2', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', appliedOn: daysAgo(13), confirmation: 'E-mail do portal.', doNotResubmit: true }),
    demoPage({ title: 'Front-end React (enviada há 14 dias)', company: 'Limite Demo', identifier: 'LM-1', link: 'https://limite.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', appliedOn: daysAgo(14), confirmation: 'E-mail do portal.', doNotResubmit: true }),
    demoPage({ title: 'Front-end React (envio sem data)', company: 'Sem Data Demo', identifier: 'SD-1', link: 'https://semdata.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', doNotResubmit: true }),
    demoPage({ title: 'Front-end React (enviada e arquivada)', company: 'Arquivo Demo', identifier: 'AR-1', link: 'https://arquivo.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Enviada', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', appliedOn: daysAgo(40), confirmation: 'Comprovante do portal.', doNotResubmit: true, archived: true, archivedAt: daysAgo(2) }),
    // Sênior
    demoPage({ title: 'Front-end Sênior React', company: 'Mu Cloud', identifier: 'MU-9', link: 'https://mu.exemplo.test/9', areas: FE, seniority: 'Sênior', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Especialista Mobile React Native', company: 'Mu Cloud', identifier: 'MU-10', link: 'https://mu.exemplo.test/10', areas: MB, seniority: 'Especialista', availability: 'A verificar', stage: 'Não iniciada', queue: 'Avaliar vaga', web: 'Não anunciada', mobile: 'Exigida', react: 'Não anunciado', stack: 'React Native, TypeScript' }),
    // Pendências com motivo
    demoPage({ title: 'Front-end Júnior/Pleno (Jobii)', company: 'SOUTH Demo', identifier: 'SO-1', link: 'https://south.exemplo.test/1', areas: FE, seniority: 'Júnior/Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Completar cadastro', reasons: ['CAPTCHA', 'Login/acesso'], dependsOn: 'Alison', detail: 'Conta criada e e-mail já validado. Falta resolver reCAPTCHA manual para entrar.', detailUrl: 'https://south.exemplo.test/entrar', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React (portal em manutenção)', company: 'Smart Demo', identifier: 'SM-2', link: 'https://smart.exemplo.test/2', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Completar cadastro', reasons: ['Erro da plataforma', 'CAPTCHA'], dependsOn: 'Empresa/plataforma', detail: 'Último estado: erro 405 e manutenção em 02/12; revalidar o portal.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React (confirmar e-mail da conta)', company: 'Email Demo', identifier: 'EM-3', link: 'https://email.exemplo.test/3', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Completar cadastro', reasons: ['Confirmar e-mail'], dependsOn: 'Alison', detail: 'Validar o e-mail da conta antes de continuar.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React (documentos pedidos)', company: 'Docs Demo', identifier: 'DC-4', link: 'https://docs.exemplo.test/4', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Completar cadastro', reasons: ['Dados/documentos'], dependsOn: 'Empresa/plataforma', detail: 'Esclarecer necessidade de documentos antes da entrevista.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React (formulário RHF)', company: 'RHF Demo', identifier: 'RH-5', link: 'https://rhf.exemplo.test/5', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Envio a confirmar', queue: 'Confirmar envio', reasons: ['Confirmar e-mail', 'Confirmar envio'], dependsOn: 'Agente', detail: 'Formulário enviado; falta localizar o e-mail de conclusão. Não reenviar.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', doNotResubmit: true }),
    // Histórico incerto
    demoPage({ title: 'Perfil sem vaga identificada', company: 'Burh Demo', areas: ['A confirmar'], seniority: 'A confirmar', availability: 'A verificar', stage: 'A confirmar', queue: 'Revisar histórico', dependsOn: 'Agente', detail: 'Registro histórico de perfil sem vaga identificada.', web: 'A confirmar', mobile: 'A confirmar', react: 'A confirmar' }),
    demoPage({ title: 'Front-end Pleno (histórico incerto)', company: 'Hist Demo', identifier: 'HI-1', link: 'https://hist.exemplo.test/1', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'A confirmar', queue: 'Revisar histórico', dependsOn: 'Agente', detail: 'Conferir evidência de envio antes de qualquer nova ação.', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    // Processos, encerradas, bancos, descartadas
    demoPage({ title: 'Front-end React Pleno — entrevista', company: 'Ômega Labs', identifier: 'OM-300', link: 'https://omega.exemplo.test/300', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Entrevista', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React — contato recebido', company: 'Ômega Labs', identifier: 'OM-301', link: 'https://omega.exemplo.test/301', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Contato recebido', queue: 'Acompanhar candidatura', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React — não avançou', company: 'Ômega Labs', identifier: 'OM-302', link: 'https://omega.exemplo.test/302', areas: FE, seniority: 'Pleno', availability: 'Encerrada', stage: 'Não avançou', queue: 'Processo finalizado', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end Sênior (Angular)', company: 'Delta Bank', link: 'https://delta.exemplo.test/carreiras/angular-senior', areas: FE, seniority: 'Sênior', availability: 'Congelada', stage: 'Não iniciada', queue: 'Acompanhar empresa', web: 'Exigida', mobile: 'A confirmar', react: 'Não anunciado' }),
    demoPage({ title: 'Banco de talentos — Front-end', company: 'Épsilon Digital', link: 'https://epsilon.exemplo.test/talentos', areas: FE, seniority: 'A confirmar', availability: 'Banco de talentos', stage: 'Não iniciada', queue: 'Acompanhar empresa', web: 'A confirmar', mobile: 'A confirmar', react: 'A confirmar' }),
    demoPage({ title: 'Dev Front-end Pleno (descartada)', company: 'Zeta Corp', identifier: 'Z-12', link: 'javascript:alert(1)', areas: FE, seniority: 'Pleno', availability: 'A verificar', stage: 'Não iniciada', queue: 'Fora do foco', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido' }),
    demoPage({ title: 'Front-end React Pleno (anúncio antigo)', company: 'Alfa Soluções', link: 'https://vagas.exemplo.test/alfa/archive/900', areas: FE, seniority: 'Pleno', availability: 'Encerrada', stage: 'Não iniciada', queue: 'Encerrada', lastChecked: '2026-12-10', web: 'Exigida', mobile: 'A confirmar', react: 'Exigido', notes: 'Pesquisar novamente em janeiro.' }),
  ];
}

function toStored(prop: NotionProperty, payload: any): NotionProperty {
  if ('rich_text' in payload) return { ...prop, rich_text: payload.rich_text.map((t: any) => ({ plain_text: t.text.content })) };
  return { ...prop, ...payload };
}

/** `pages` permite a testes injetar qualquer volume de registros (ex.: > 100) sem tocar no Notion. */
export function createDemoProvider(opts: { pages?: () => NotionPage[]; schema?: DataSourceSchema } = {}): NotionProvider & { reset(): void } {
  const schema = opts.schema ?? demoSchema();
  const build = () => (opts.pages ? opts.pages() : demoSeed());
  let store = build();
  const find = (id: string) => {
    const p = store.find((x) => x.id === id);
    if (p) return p;
    throw Object.assign(new Error('Página não encontrada (demo)'), { status: 404, code: 'object_not_found' });
  };
  return {
    mode: 'demo',
    reset() { store = build(); },
    async retrieveSchema(id) {
      if (id !== schema.id) throw Object.assign(new Error('Fonte desconhecida (demo)'), { status: 404 });
      return structuredClone(schema);
    },
    async queryAll(id) {
      if (id !== schema.id) throw Object.assign(new Error('Fonte desconhecida (demo)'), { status: 404 });
      return structuredClone(store);
    },
    async retrievePage(id) { return structuredClone(find(id)); },
    async updatePage(id, properties) {
      const p = find(id);
      for (const [name, payload] of Object.entries(properties)) {
        const cur = p.properties[name];
        if (!cur) throw Object.assign(new Error(`Propriedade ${name} não existe`), { status: 400, code: 'validation_error' });
        p.properties[name] = toStored(cur, payload);
      }
      p.last_edited_time = new Date().toISOString();
      return structuredClone(p);
    },
    async listBlockChildren(): Promise<NotionBlock[]> {
      const t = (s: string) => [{ plain_text: s }];
      return [
        { id: 'b1', type: 'heading_2', heading_2: { rich_text: t('Notas da análise (demo)') } },
        { id: 'b2', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Descrição lida em 12/12. Detalhes em ', href: null }, { plain_text: 'link de exemplo', href: 'https://exemplo.test/descricao' }] } },
        { id: 'b3', type: 'bulleted_list_item', has_children: false, bulleted_list_item: { rich_text: t('React + TypeScript obrigatórios') } },
        { id: 'b4', type: 'bulleted_list_item', has_children: false, bulleted_list_item: { rich_text: t('Backend em Node.js desejável') } },
        { id: 'b5', type: 'synced_block', synced_block: {} },
      ];
    },
  };
}
