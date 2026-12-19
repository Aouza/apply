import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverBoards, mergeSources, normalizeFeed, collectFeed, collectSmart } from './feeds.mjs';

test('descobre boards e mantém Gupy/InHire/Workday como pesquisa manual', () => {
  const d = discoverBoards([
    { company: 'A', url: 'https://job-boards.greenhouse.io/empresa/jobs/123' },
    { company: 'A', url: 'https://job-boards.greenhouse.io/empresa/jobs/456' },
    { company: 'B', url: 'https://jobs.smartrecruiters.com/Empresa/123' },
    { company: 'C', url: 'https://empresa.gupy.io/jobs/123' },
    { company: 'D', url: 'https://empresa.inhire.app/vagas/abc/frontend' },
    { company: 'X', url: 'https://jobs.lever.co.evil.com/fake/abc' },
  ]);
  assert.equal(d.sources.length, 2);
  assert.equal(d.manual.length, 2);
});
test('configuração explícita prevalece e pode desativar board descoberto', () => {
  assert.deepEqual(mergeSources([{ type: 'ashby', board: 'Company', enabled: false }], [{ type: 'ashby', board: 'company', company: 'A' }]), []);
  assert.equal(mergeSources([{ type: 'remotive' }, { type: 'jobicy' }], []).length, 2);
});
test('GitHub ignora PR e issue fechada; não persiste dados do autor', () => {
  const j = { number: 12, state: 'open', title: '[São Paulo] Frontend React na Coodesh', body: 'A **Empresa Real** está buscando React.\n## Local:\nSão Paulo', html_url: 'https://github.com/frontendbr/vagas/issues/12', user: { email: 'private@example.com' } };
  const rows = normalizeFeed({ type: 'github', board: 'frontendbr/vagas' }, [j, { ...j, pull_request: {} }, { ...j, state: 'closed' }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].company, 'Empresa Real');
  assert.equal(JSON.stringify(rows).includes('private@example.com'), false);
});
test('feeds preservam empresa e link original com atribuição; excluem expirados', () => {
  const rows = normalizeFeed({ type: 'jobicy' }, { jobs: [{ id: 1, companyName: 'A', jobTitle: 'Frontend', jobGeo: 'Brazil', jobDescription: '<p>React</p>', url: 'https://jobicy.com/jobs/1' }, { id: 2, expiryDate: '2000-01-01' }] });
  assert.equal(rows.length, 1); assert.equal(rows[0].source, 'Jobicy'); assert.equal(rows[0].url, 'https://jobicy.com/jobs/1');
  const r = normalizeFeed({ type: 'remotive' }, { jobs: [{ id: 3, company_name: 'B', title: 'Frontend', candidate_required_location: 'LATAM', description: 'React', url: 'https://remotive.com/jobs/3' }] });
  assert.equal(r[0].source, 'Remotive'); assert.equal(r[0].location, 'LATAM');
});
test('Jobicy usa cursor até a última página e detecta ciclo', async () => {
  const urls = [];
  await collectFeed({ type: 'jobicy' }, async (url) => { urls.push(url); return { jobs: [], hasMore: urls.length === 1, nextCursor: urls.length === 1 ? 'abc+/=' : null }; });
  assert.equal(new URL(urls[1]).searchParams.get('cursor'), 'abc+/=');
  await assert.rejects(collectFeed({ type: 'jobicy' }, async () => ({ jobs: [], hasMore: true, nextCursor: 'x' })), /cíclica/);
});
test('GitHub pagina issues abertas além de 100', async () => {
  let calls = 0;
  await collectFeed({ type: 'github', board: 'frontendbr/vagas' }, async () => ++calls === 1 ? Array(100).fill({ state: 'closed' }) : []);
  assert.equal(calls, 2);
});
test('SmartRecruiters usa detalhes públicos; não segue ref fornecida pelo anúncio', async () => {
  const urls = [];
  const result = await collectSmart({ board: 'Company', company: 'A' }, async (url) => {
    urls.push(url);
    return urls.length === 1 ? { content: [{ id: '123', name: 'Frontend', ref: 'https://evil.com' }], totalFound: 1 } : { id: '123', name: 'Frontend', active: true, visibility: 'PUBLIC', location: { country: 'br' }, jobAd: { sections: { qualifications: { text: 'React' } } }, applyUrl: 'https://jobs.smartrecruiters.com/Company/123' };
  });
  assert.equal(result.length, 1); assert.match(result[0].location, /Brazil/);
  assert.equal(urls.some((u) => u.includes('evil')), false);
});
test('SmartRecruiters não confunde paginação quebrada com lista vazia', async () => {
  await assert.rejects(collectSmart({ board: 'Company' }, async () => ({ content: [], totalFound: 2 })), /incompleta/);
});
