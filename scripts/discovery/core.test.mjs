import test from 'node:test';
import assert from 'node:assert/strict';
import { plain, canonical, duplicate, possibleDuplicate, queryAll, triage, normalize, collect, properties, validateSchema, REQUIRED_SCHEMA } from './core.mjs';

const job = { id: 'abcdef-123456', company: 'Empresa', title: 'Frontend React Pleno', location: 'Brazil, Remote', description: 'React e TypeScript', url: 'https://jobs.lever.co/empresa/abcdef-123456' };
test('normaliza tracking e /apply, mas preserva identificador da requisição', () => {
  assert.equal(canonical(job.url + '/apply?utm_source=x'), canonical(job.url));
  assert.notEqual(canonical(job.url), canonical(job.url + 'other'));
  assert.equal(canonical('javascript:alert(1)'), '');
});
test('protege registro legado enviado mesmo com link diferente', () => {
  assert.equal(duplicate(job, [{ identifier: 'ID abcdef-123456', url: 'https://other.com', company: 'Empresa', title: 'Outro' }]), true);
});
test('deduplica empresa/cargo e não confunde empresas', () => {
  assert.equal(duplicate(job, [{ identifier: '', url: '', company: 'Empresa', title: 'Empresa — Frontend React Pleno' }]), true);
  assert.equal(duplicate(job, [{ identifier: '', url: '', company: 'Outra', title: job.title }]), false);
});
test('variação de cargo da mesma empresa/stack pede revisão, não vira nova automática', () => {
  assert.equal(Boolean(possibleDuplicate({ ...job, title: 'React Engineer - Brasil' }, [{ company: 'Empresa', title: 'React Developer LATAM' }])), true);
  assert.equal(Boolean(possibleDuplicate({ ...job, title: 'Golang React Developer' }, [{ company: 'Empresa', title: 'React Developer LATAM' }])), false);
  assert.equal(Boolean(possibleDuplicate({ ...job, company: 'Bluelight Consulting', title: 'React Engineer Brazil' }, [{ company: 'Bluelight', title: 'Bluelight — React Engineer LATAM' }])), true);
});
test('Notion pagina integralmente e inclui a última página do histórico', async () => {
  const calls = [];
  const rows = await queryAll(async (body) => {
    calls.push(body);
    return calls.length === 1 ? { results: [], has_more: true, next_cursor: 'second' } : { results: [{ properties: { Vaga: { title: [{ plain_text: 'Enviada antiga' }] } } }], has_more: false };
  });
  assert.equal(calls[1].start_cursor, 'second');
  assert.equal(rows[0].title, 'Enviada antiga');
});
test('paginação quebrada ou cíclica bloqueia leitura parcial do histórico', async () => {
  await assert.rejects(queryAll(async () => ({ results: [], has_more: true })), /incompleto/);
  await assert.rejects(queryAll(async () => ({ results: [], has_more: true, next_cursor: 'same' })), /incompleto/);
});
test('aceita React Pleno e React com Angular; rejeita Angular exclusivo', () => {
  assert.equal(triage(job).eligible, true);
  assert.equal(triage({ ...job, description: 'React e Angular' }).eligible, true);
  assert.equal(triage({ ...job, title: 'Frontend Pleno', description: 'Angular' }).eligible, false);
});
test('sênior só frontend/mobile explícito, fullstack pleno secundário', () => {
  assert.equal(triage({ ...job, title: 'Senior Frontend Engineer' }).eligible, true);
  assert.equal(triage({ ...job, title: 'Senior React Native Mobile Engineer' }).area, 'Mobile');
  assert.equal(triage({ ...job, title: 'Senior Full Stack Engineer' }).eligible, false);
  assert.equal(triage({ ...job, title: 'Fullstack Web Engineer', description: 'React. We are hiring a Senior Web Engineer.' }).eligible, false);
  assert.equal(triage({ ...job, title: 'Fullstack Web Engineer', description: 'React. Senior Web Application Engineer.' }).eligible, false);
  assert.equal(triage({ ...job, title: 'Senior Software Engineer' }).eligible, false);
  assert.equal(triage({ ...job, title: 'Fullstack Pleno' }).area, 'Full Stack');
});
test('exclui banco e limpa HTML escapado antes de guardar descrição', () => {
  assert.equal(triage({ ...job, title: 'React Developer - Banco de currículos' }).eligible, false);
  assert.equal(plain('&lt;p class=&quot;data&quot;&gt;React &amp; Next.js&lt;/p&gt;'), 'React & Next.js');
});
test('localização desconhecida/US exclusivo não vira elegível por ser remoto', () => {
  assert.equal(triage({ ...job, location: 'United States - Remote' }).eligible, false);
  assert.equal(triage({ ...job, location: 'Remote' }).eligible, false);
  assert.equal(triage({ ...job, location: 'LATAM' }).eligible, true);
});
test('não inventa senioridade de título genérico', () => {
  assert.equal(triage({ ...job, title: 'Software Engineer' }).seniority, 'A confirmar');
  assert.equal(triage({ ...job, title: 'Analista de Testes Mobile Pleno' }).eligible, false);
});
test('normaliza formatos das três fontes e exclui Ashby não listado', () => {
  const a = normalize({ type: 'ashby', company: 'A', board: 'a' }, { jobs: [{ title: 'Frontend', jobUrl: job.url, location: 'US', secondaryLocations: [{ location: 'Brazil' }], descriptionPlain: 'React' }, { isListed: false }] });
  assert.equal(a.length, 1);
  assert.match(a[0].location, /Brazil/);
  const g = normalize({ type: 'greenhouse', company: 'G' }, { jobs: [{ id: 123, title: 'Frontend', absolute_url: job.url, location: { name: 'Brazil' }, content: '<p>React</p>' }] });
  assert.equal(g[0].description, 'React');
  const l = normalize({ type: 'lever', company: 'L' }, [{ id: '123', text: 'Frontend', hostedUrl: job.url, categories: { location: 'Brazil' }, lists: [{ text: 'Requisitos', content: '<li>React</li>' }] }]);
  assert.match(l[0].description, /React/);
  assert.equal(l[0].location, 'Brazil');
});
test('Lever lê páginas além dos primeiros 100 anúncios', async () => {
  const urls = [];
  const item = { id: 'x', text: 'Frontend', hostedUrl: job.url, description: 'React' };
  const rows = await collect({ type: 'lever', company: 'L', board: 'lever' }, async (url) => {
    urls.push(url); return urls.length === 1 ? Array(100).fill(item) : [item];
  });
  assert.equal(rows.length, 101);
  assert.match(urls[1], /skip=100/);
});
test('resposta inválida falha, sem confundir erro com zero vagas', async () => {
  await assert.rejects(collect({ type: 'ashby', company: 'A', board: 'a' }, async () => ({ error: 'fail' })));
});
test('criação conservadora não marca enviada, aberta ou requisito confirmado', () => {
  const p = properties(job, triage(job), '2026-12-18');
  assert.equal(p['Etapa da candidatura'].select.name, 'Não iniciada');
  assert.equal(p['Disponibilidade da vaga'].select.name, 'A verificar');
  assert.equal(p['React web na vaga'].select.name, 'A confirmar');
  assert.equal('Data de envio' in p, false);
  assert.equal('Não reenviar' in p, false);
  assert.equal('Stack' in p, false);
});
test('valida esquema e opções antes de gravar; não cria opções por engano', () => {
  const schema = { properties: Object.fromEntries(Object.entries(REQUIRED_SCHEMA).map(([name, [type, ...options]]) => [name, { type, [type]: { options: options.map((name) => ({ name })) } }])) };
  assert.doesNotThrow(() => validateSchema(schema));
  schema.properties.Senioridade.select.options = [];
  assert.throws(() => validateSchema(schema), /Senioridade/);
});
