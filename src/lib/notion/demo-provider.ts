import { actionsToUpdatePayload, computePlan } from './schema-plan';
import type { DataSourceSchema, NotionBlock, NotionPage, NotionProperty, NotionProvider, SchemaProperty } from './types';

/** Dados 100% fictícios. Empresas, vagas e links não existem. */
export const DEMO_IDS = {
  frontend: '11111111-1111-4111-8111-111111111111',
  fullstack: '22222222-2222-4222-8222-222222222222',
  future: '33333333-3333-4333-8333-333333333333',
  mobile: '44444444-4444-4444-8444-444444444444',
  senior: '55555555-5555-4555-8555-555555555555',
} as const;

const sel = (name: string | null): NotionProperty => ({ type: 'select', select: name ? { name } : null });
const rt = (s: string | null): NotionProperty => ({ type: 'rich_text', rich_text: s ? [{ plain_text: s }] : [] });
const title = (s: string): NotionProperty => ({ type: 'title', title: [{ plain_text: s }] });
const url = (s: string | null): NotionProperty => ({ type: 'url', url: s });
const date = (s: string | null): NotionProperty => ({ type: 'date', date: s ? { start: s } : null });
const chk = (b: boolean): NotionProperty => ({ type: 'checkbox', checkbox: b });

function schemaOf(id: string, name: string, defs: Record<string, [string, string[]?]>): DataSourceSchema {
  const properties: Record<string, SchemaProperty> = {};
  let i = 0;
  for (const [n, [type, options]] of Object.entries(defs)) properties[n] = { id: `p${i++}`, name: n, type, options };
  return { id, title: name, properties };
}

const CONTRACTS = ['CLT', 'PJ', 'PJ ou cooperado', 'Não informado'];
const MODES = ['Remoto', 'Híbrido', 'Presencial', 'Não informada', 'A esclarecer'];
const LEGACY_STATUS = ['Enviada', 'Inscrição existente', 'Entrevista', 'Contato recebido', 'Cadastro incompleto', 'Confirmação pendente', 'Não avançou', 'Encerrada', 'Congelada', 'Banco de talentos', 'Descartada', 'A verificar'];
const LEVELS = ['Pleno', 'Pleno/Sênior', 'Júnior/Pleno', 'A confirmar'];

const MAPPING_PROPS: Record<string, [string, string[]?]> = {
  Vaga: ['title'], Empresa: ['rich_text'], Identificador: ['rich_text'], Link: ['url'], Fonte: ['url'], Stack: ['rich_text'],
  Nível: ['select', ['Pleno', 'Pleno/Sênior', 'Sênior', 'Especialista', 'Liderança', 'A confirmar']],
  Perfil: ['select', ['Front-end', 'Mobile', 'Web e Mobile']], Modalidade: ['select', ['Remoto', 'Híbrido', 'Presencial', 'A esclarecer']],
  Contrato: ['select', ['CLT', 'PJ', 'Não informado']], 'Observações e próxima ação': ['rich_text'], 'Última checagem': ['date'],
  'Situação da pesquisa': ['select', ['A verificar', 'Restrição identificada', 'Banco de talentos', 'Encerrada']],
  'Backend obrigatório': ['checkbox'], 'Também exige web': ['select', ['Sim', 'Diferencial', 'Não mencionado', 'A confirmar']], 'Restrições e lacunas': ['rich_text'],
};

const SCHEMAS: Record<keyof typeof DEMO_IDS, DataSourceSchema> = {
  // Modo legado: sem Stack/Nível/Perfil/Disponibilidade e sem campos novos.
  frontend: schemaOf(DEMO_IDS.frontend, 'Controle de candidaturas (demo)', {
    Vaga: ['title'], Empresa: ['rich_text'], Identificador: ['rich_text'], Link: ['url'],
    Status: ['select', LEGACY_STATUS], Modalidade: ['select', MODES], Contrato: ['select', CONTRACTS],
    'Próxima ação': ['rich_text'], 'Não reenviar': ['checkbox'], 'Data de envio': ['date'], 'Atualização do registro': ['date'],
  }),
  fullstack: schemaOf(DEMO_IDS.fullstack, 'Full Stack — vagas mapeadas (demo)', {
    Vaga: ['title'], Empresa: ['rich_text'], Identificador: ['rich_text'], Link: ['url'], Fonte: ['rich_text'],
    Stack: ['rich_text'], Nível: ['select', LEVELS], Perfil: ['select', ['Full Stack']], Modalidade: ['select', MODES], Contrato: ['select', CONTRACTS],
    'Observações e próxima ação': ['rich_text'], 'Última checagem': ['date'], Disponibilidade: ['select', ['Aberta confirmada']],
    'Situação da pesquisa': ['select', ['Histórico de candidatura', 'A verificar', 'Encerrada', 'Restrição identificada']],
    Status: ['select', LEGACY_STATUS], 'Próxima ação': ['rich_text'], 'Não reenviar': ['checkbox'], 'Atualização do registro': ['date'],
    'Motivo para acompanhar': ['select', ['Vaga encerrada', 'Abertura não confirmada', 'Condições a avaliar']],
  }),
  future: schemaOf(DEMO_IDS.future, 'Mapa de empresas (demo)', {
    Vaga: ['title'], Empresa: ['rich_text'], Link: ['url'], Fonte: ['rich_text'], Perfil: ['select', ['Front-end', 'Full Stack', 'A confirmar']],
    Nível: ['select', LEVELS], Stack: ['rich_text'], Modalidade: ['select', MODES], Contrato: ['select', CONTRACTS],
    'Motivo para acompanhar': ['select', ['Vaga encerrada', 'Abertura não confirmada', 'Condições a avaliar']],
    'Situação da pesquisa': ['select', ['Histórico de candidatura', 'A verificar', 'Encerrada', 'Restrição identificada']],
    'Observações e próxima ação': ['rich_text'], 'Última checagem': ['date'],
  }),
  mobile: schemaOf(DEMO_IDS.mobile, 'Mobile React Native — vagas mapeadas (demo)', MAPPING_PROPS),
  senior: schemaOf(DEMO_IDS.senior, 'Sênior — Front-end e Mobile React (demo)', MAPPING_PROPS),
};

let n = 0;
const pid = () => `aaaaaaaa-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function page(ds: keyof typeof DEMO_IDS, props: Record<string, NotionProperty>, edited = '2026-12-10T12:00:00.000Z'): NotionPage {
  const id = pid();
  return { id, url: `https://www.notion.so/demo-${id.replace(/-/g, '')}`, last_edited_time: edited, parent: { type: 'data_source_id', data_source_id: DEMO_IDS[ds] }, properties: props };
}

function seed(): Record<keyof typeof DEMO_IDS, NotionPage[]> {
  n = 0;
  const fe: NotionPage[] = [
    page('frontend', { Vaga: title('Desenvolvedor Front-end React Pleno'), Empresa: rt('Alfa Soluções'), Identificador: rt('ALFA-1042'), Link: url('https://vagas.exemplo.test/alfa/1042?utm_source=feed'), Status: sel('Enviada'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Próxima ação': rt('Aguardar retorno do recrutamento.\nRevisar em 7 dias.'), 'Não reenviar': chk(true), 'Data de envio': date('2026-12-02'), 'Atualização do registro': date('2026-12-09') }, '2026-12-09T15:00:00.000Z'),
    page('frontend', { Vaga: title('Front-end React Pleno (duplicada)'), Empresa: rt('Alfa Soluções'), Identificador: rt('ALFA-1042'), Link: url('https://vagas.exemplo.test/alfa/1042'), Status: sel(null), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Data de envio': date(null), 'Atualização do registro': date('2026-12-01') }),
    page('frontend', { Vaga: title('Engenheiro Front-end React/TypeScript'), Empresa: rt('Beta Tecnologia'), Identificador: rt('BT-77'), Link: url('https://beta.exemplo.test/jobs/77'), Status: sel('Entrevista'), Modalidade: sel('Híbrido'), Contrato: sel('CLT'), 'Próxima ação': rt('Entrevista técnica na quinta, 14h.'), 'Não reenviar': chk(true), 'Data de envio': date('2026-11-20'), 'Atualização do registro': date('2026-12-12') }, '2026-12-12T09:00:00.000Z'),
    page('frontend', { Vaga: title('Desenvolvedor React Pleno'), Empresa: rt('Beta Tecnologia'), Identificador: rt('BT-91'), Link: url('https://beta.exemplo.test/jobs/91'), Status: sel('Cadastro incompleto'), Modalidade: sel('Remoto'), Contrato: sel('PJ'), 'Próxima ação': rt('Concluir cadastro: faltam etapas de perguntas.'), 'Não reenviar': chk(false), 'Data de envio': date(null), 'Atualização do registro': date('2026-12-05') }),
    page('frontend', { Vaga: title('Front-end Angular e React'), Empresa: rt('Gama Sistemas'), Identificador: rt('G-5521'), Link: url('https://gama.exemplo.test/vaga/5521'), Status: sel('Encerrada'), Modalidade: sel('Híbrido'), Contrato: sel('CLT'), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Data de envio': date('2026-10-15'), 'Atualização do registro': date('2026-11-30') }),
    page('frontend', { Vaga: title('Front-end Sênior (Angular)'), Empresa: rt('Delta Bank'), Identificador: rt(null), Link: url('https://delta.exemplo.test/carreiras/angular-senior'), Status: sel('Congelada'), Modalidade: sel('Presencial'), Contrato: sel('CLT'), 'Próxima ação': rt('Empresa informou congelamento por e-mail (anotado em 03/12).'), 'Não reenviar': chk(false), 'Data de envio': date(null), 'Atualização do registro': date('2026-12-03') }),
    page('frontend', { Vaga: title('Banco de talentos — Front-end'), Empresa: rt('Épsilon Digital'), Identificador: rt(null), Link: url('https://epsilon.exemplo.test/talentos'), Status: sel('Banco de talentos'), Modalidade: sel('Não informada'), Contrato: sel('Não informado'), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Data de envio': date(null), 'Atualização do registro': date(null) }, '2026-11-02T10:00:00.000Z'),
    page('frontend', { Vaga: title('Dev Front-end Pleno (descartada)'), Empresa: rt('Zeta Corp'), Identificador: rt('Z-12'), Link: url('javascript:alert(1)'), Status: sel('Descartada'), Modalidade: sel('A esclarecer'), Contrato: sel('PJ ou cooperado'), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Data de envio': date(null), 'Atualização do registro': date('2026-10-01') }, '2026-10-01T10:00:00.000Z'),
    page('frontend', { Vaga: title('Front-end React Pleno — Contato recebido'), Empresa: rt('Ômega Labs'), Identificador: rt('OM-300'), Link: url('https://omega.exemplo.test/300'), Status: sel('Contato recebido'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Próxima ação': rt('Responder e-mail do recrutador (texto precisa de aprovação antes).'), 'Não reenviar': chk(false), 'Data de envio': date('2026-12-08'), 'Atualização do registro': date('2026-12-11') }, '2026-12-11T18:00:00.000Z'),
  ];
  const fs: NotionPage[] = [
    page('fullstack', { Vaga: title('Desenvolvedor Full Stack React + Node'), Empresa: rt('Sigma Cloud'), Identificador: rt('SC-2001'), Link: url('https://sigma.exemplo.test/2001'), Fonte: rt('https://portal.exemplo.test/busca?id=2001'), Stack: rt('React, Node.js, PostgreSQL, TypeScript'), Nível: sel('Pleno'), Perfil: sel('Full Stack'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Observações e próxima ação': rt('Descrição lida. Requisitos de backend a revisar.'), 'Última checagem': date('2026-12-14'), Disponibilidade: sel('Aberta confirmada'), 'Situação da pesquisa': sel('A verificar'), Status: sel(null), 'Próxima ação': rt('Revisar requisitos de backend'), 'Não reenviar': chk(false), 'Atualização do registro': date('2026-12-14'), 'Motivo para acompanhar': sel(null) }, '2026-12-14T11:00:00.000Z'),
    page('fullstack', { Vaga: title('Full Stack Pleno/Sênior (React, Java)'), Empresa: rt('Tau Seguros'), Identificador: rt('TAU-88'), Link: url('https://tau.exemplo.test/vagas/88'), Fonte: rt('Portal Exemplo'), Stack: rt('React; Java; AWS'), Nível: sel('Pleno/Sênior'), Perfil: sel('Full Stack'), Modalidade: sel('Híbrido'), Contrato: sel('CLT'), 'Observações e próxima ação': rt(null), 'Última checagem': date(null), Disponibilidade: sel(null), 'Situação da pesquisa': sel(null), Status: sel(null), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Atualização do registro': date(null), 'Motivo para acompanhar': sel(null) }),
    page('fullstack', { Vaga: title('Full Stack React/Node — Enviada'), Empresa: rt('Upsilon'), Identificador: rt('UP-14'), Link: url('https://upsilon.exemplo.test/14'), Fonte: rt(null), Stack: rt('React, Node'), Nível: sel('Júnior/Pleno'), Perfil: sel('Full Stack'), Modalidade: sel('Remoto'), Contrato: sel('PJ'), 'Observações e próxima ação': rt('Inscrição feita pelo portal; vaga depois encerrada.'), 'Última checagem': date('2026-12-06'), Disponibilidade: sel(null), 'Situação da pesquisa': sel('Encerrada'), Status: sel('Enviada'), 'Próxima ação': rt('Nenhuma — acompanhar reabertura.'), 'Não reenviar': chk(true), 'Atualização do registro': date('2026-12-06'), 'Motivo para acompanhar': sel(null) }),
    page('fullstack', { Vaga: title('Full Stack React — conflito de dados'), Empresa: rt('Phi Retail'), Identificador: rt('PHI-5'), Link: url('https://phi.exemplo.test/5'), Fonte: rt(null), Stack: rt('React, Python'), Nível: sel('A confirmar'), Perfil: sel('Full Stack'), Modalidade: sel('Não informada'), Contrato: sel('Não informado'), 'Observações e próxima ação': rt('Marcada como aberta, mas o legado diz encerrada.'), 'Última checagem': date('2026-12-01'), Disponibilidade: sel('Aberta confirmada'), 'Situação da pesquisa': sel('Restrição identificada'), Status: sel('Encerrada'), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Atualização do registro': date('2026-12-01'), 'Motivo para acompanhar': sel(null) }),
    page('fullstack', { Vaga: title('Full Stack Pleno'), Empresa: rt('Sigma Cloud'), Identificador: rt('SC-2002'), Link: url('https://sigma.exemplo.test/2002'), Fonte: rt(null), Stack: rt('React, Node.js'), Nível: sel('Pleno'), Perfil: sel('Full Stack'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Observações e próxima ação': rt(null), 'Última checagem': date(null), Disponibilidade: sel(null), 'Situação da pesquisa': sel(null), Status: sel(null), 'Próxima ação': rt(null), 'Não reenviar': chk(false), 'Atualização do registro': date(null), 'Motivo para acompanhar': sel(null) }),
  ];
  const fu: NotionPage[] = [
    page('future', { Vaga: title('Front-end React Pleno'), Empresa: rt('Alfa Soluções'), Link: url('https://vagas.exemplo.test/alfa/archive/900'), Fonte: rt('https://vagas.exemplo.test/alfa'), Perfil: sel('Front-end'), Nível: sel('Pleno'), Stack: rt('React, TypeScript'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Motivo para acompanhar': sel('Vaga encerrada'), 'Situação da pesquisa': sel('Encerrada'), 'Observações e próxima ação': rt('Pesquisar novamente em janeiro.'), 'Última checagem': date('2026-12-10') }),
    page('future', { Vaga: title('Full Stack (abertura não confirmada)'), Empresa: rt('Ro Fintech'), Link: url(null), Fonte: rt(null), Perfil: sel('Full Stack'), Nível: sel('A confirmar'), Stack: rt('React, Node'), Modalidade: sel('A esclarecer'), Contrato: sel('Não informado'), 'Motivo para acompanhar': sel('Abertura não confirmada'), 'Situação da pesquisa': sel('A verificar'), 'Observações e próxima ação': rt('Site de carreiras pediu login; não indica encerramento.'), 'Última checagem': date('2026-12-04') }),
    page('future', { Vaga: title('Dev Front-end — condições a avaliar'), Empresa: rt('Ro Fintech'), Link: url('https://ro.exemplo.test/jobs/f1'), Fonte: rt(null), Perfil: sel('Front-end'), Nível: sel('Pleno/Sênior'), Stack: rt('React'), Modalidade: sel('Presencial'), Contrato: sel('PJ'), 'Motivo para acompanhar': sel('Condições a avaliar'), 'Situação da pesquisa': sel('A verificar'), 'Observações e próxima ação': rt(null), 'Última checagem': date(null) }),
  ];
  const mb: NotionPage[] = [
    page('mobile', { Vaga: title('Desenvolvedor React Native Pleno'), Empresa: rt('Kappa Apps'), Identificador: rt('KA-31'), Link: url('https://kappa.exemplo.test/vagas/31'), Fonte: url('https://portal.exemplo.test/kappa'), Stack: rt('React Native, TypeScript, Expo'), Nível: sel('Pleno'), Perfil: sel('Mobile'), Modalidade: sel('Remoto'), Contrato: sel('CLT'), 'Observações e próxima ação': rt('Requisitos mobile não comprovam experiência. Abertura a verificar.'), 'Última checagem': date('2026-12-12'), 'Situação da pesquisa': sel('A verificar'), 'Backend obrigatório': chk(false), 'Também exige web': sel('Diferencial'), 'Restrições e lacunas': rt('Pede publicação em lojas.') }),
    page('mobile', { Vaga: title('React Native / React Web'), Empresa: rt('Lambda Pay'), Identificador: rt(null), Link: url(null), Fonte: url(null), Stack: rt('React Native, React'), Nível: sel('A confirmar'), Perfil: sel('Web e Mobile'), Modalidade: sel('A esclarecer'), Contrato: sel('Não informado'), 'Observações e próxima ação': rt(null), 'Última checagem': date(null), 'Situação da pesquisa': sel(null), 'Backend obrigatório': chk(true), 'Também exige web': sel('Sim'), 'Restrições e lacunas': rt(null) }),
  ];
  const sr: NotionPage[] = [
    page('senior', { Vaga: title('Front-end Sênior React'), Empresa: rt('Mu Cloud'), Identificador: rt('MU-9'), Link: url('https://mu.exemplo.test/9'), Fonte: url(null), Stack: rt('React, Next.js'), Nível: sel('Sênior'), Perfil: sel('Front-end'), Modalidade: sel('Remoto'), Contrato: sel('PJ'), 'Observações e próxima ação': rt(null), 'Última checagem': date('2026-12-09'), 'Situação da pesquisa': sel('Banco de talentos'), 'Backend obrigatório': chk(false), 'Também exige web': sel('Não mencionado'), 'Restrições e lacunas': rt(null) }),
  ];
  return { frontend: fe, fullstack: fs, future: fu, mobile: mb, senior: sr };
}

function toStored(prop: NotionProperty, payload: any): NotionProperty {  
  if ('rich_text' in payload) return { ...prop, rich_text: payload.rich_text.map((t: any) => ({ plain_text: t.text.content })) };  
  return { ...prop, ...payload };
}

const BLANK: Record<string, NotionProperty> = {
  select: { type: 'select', select: null }, url: { type: 'url', url: null }, date: { type: 'date', date: null },
  rich_text: { type: 'rich_text', rich_text: [] }, checkbox: { type: 'checkbox', checkbox: false },
};

/** `applied: true` simula o plano aditivo (schema:apply) já executado: campos novos presentes e vazios. */
export function createDemoProvider(opts: { applied?: boolean } = {}): NotionProvider & { reset(): void } {
  const schemas = structuredClone(SCHEMAS);
  const withPlan = (k: keyof typeof DEMO_IDS, pages: NotionPage[]) => {
    if (!opts.applied) return pages;
    const plan = computePlan(k, schemas[k]).filter((a) => a.kind !== 'type_mismatch');
    const payload = actionsToUpdatePayload(schemas[k], plan) as Record<string, Record<string, { options?: { name: string }[] }>>;
    for (const [name, def] of Object.entries(payload)) {
      const type = Object.keys(def)[0]!;
      schemas[k].properties[name] = { id: `n-${name}`, name, type, options: def[type]?.options?.map((o) => o.name) };
      for (const p of pages) if (!p.properties[name]) p.properties[name] = structuredClone(BLANK[type]!);
    }
    return pages;
  };
  const build = () => { const s = seed(); (Object.keys(s) as (keyof typeof DEMO_IDS)[]).forEach((k) => withPlan(k, s[k])); return s; };
  let store = build();
  const find = (id: string) => {
    for (const list of Object.values(store)) { const p = list.find((x) => x.id === id); if (p) return p; }
    throw Object.assign(new Error('Página não encontrada (demo)'), { status: 404, code: 'object_not_found' });
  };
  return {
    mode: 'demo',
    reset() { store = build(); },
    async retrieveSchema(id) {
      const k = (Object.keys(DEMO_IDS) as (keyof typeof DEMO_IDS)[]).find((x) => DEMO_IDS[x] === id);
      if (!k) throw Object.assign(new Error('Fonte desconhecida (demo)'), { status: 404 });
      return structuredClone(schemas[k]);
    },
    async queryAll(id) {
      const k = (Object.keys(DEMO_IDS) as (keyof typeof DEMO_IDS)[]).find((x) => DEMO_IDS[x] === id);
      if (!k) throw Object.assign(new Error('Fonte desconhecida (demo)'), { status: 404 });
      return structuredClone(store[k]);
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
