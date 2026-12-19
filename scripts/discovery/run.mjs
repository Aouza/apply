import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { collect, duplicate, possibleDuplicate, queryAll, triage, properties, validateSchema } from './core.mjs';
import { discoverBoards, mergeSources, collectFeed, collectSmart } from './feeds.mjs';

const args = process.argv.slice(2);
const write = args.includes('--write');
if (args.includes('--write') && args.includes('--dry-run')) throw new Error('Escolha --write OU --dry-run');
const envArg = args.find((a) => a.startsWith('--env='))?.slice(6);
try { process.loadEnvFile(envArg ?? '.env.local'); } catch (e) { if (envArg || e.code !== 'ENOENT') throw e; }
const config = JSON.parse(await readFile(new URL('./sources.json', import.meta.url), 'utf8'));
if (!Number.isInteger(config.maxCreatesPerRun) || config.maxCreatesPerRun < 1 || config.maxCreatesPerRun > 50) throw new Error('Limite de criação inválido');
const reportPath = resolve('reports/vagas/latest.json');
const report = { startedAt: new Date().toISOString(), mode: write ? 'write' : 'dry-run', historyChecked: false, historyCount: 0, sources: [], manualSources: [], candidates: [], possibleDuplicates: [], duplicates: 0, rejected: 0, rejectionReasons: {}, created: 0, deferred: 0, errors: [] };
const centralId = '4251ca8eab2e817099dd000b1d327957';
const sourceId = process.env.NOTION_DATA_SOURCE_ID ?? process.env.NOTION_FRONTEND_DATA_SOURCE_ID ?? '';
const token = process.env.NOTION_TOKEN;
const headers = { Authorization: `Bearer ${token}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function request(url, options = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (r.ok) return r.json();
    // Never retry creates: a timeout/5xx may have committed. Next run deduplicates history.
    if (options.noRetry || ![429, 500, 502, 503, 504].includes(r.status) || attempt === 2) throw new Error(`HTTP ${r.status} em ${new URL(url).hostname}`);
    await sleep(Math.min(10000, Math.max(1000, Number(r.headers.get('retry-after') ?? 1) * 1000)));
  }
}
async function notion(path, body, noRetry = false) {
  await sleep(350);
  return request(`https://api.notion.com/v1/${path}`, { headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), noRetry });
}
async function history() {
  return queryAll((body) => notion(`data_sources/${sourceId}/query`, body));
}
async function main() {
  if (sourceId && sourceId.replace(/-/g, '').toLowerCase() !== centralId) throw new Error('Use apenas o ID da base central de vagas');
  if (write && (!token || !sourceId)) throw new Error('Gravação exige NOTION_TOKEN e NOTION_DATA_SOURCE_ID');
  const rows = token && sourceId ? await history() : [];
  report.historyChecked = Boolean(token && sourceId);
  report.historyCount = rows.length;
  const discovery = config.discoverFromNotion ? discoverBoards(rows) : { sources: [], manual: [] };
  report.manualSources = discovery.manual;
  const sources = mergeSources(config.sources, discovery.sources);
  if (write) validateSchema(await notion(`data_sources/${sourceId}`));
  const seen = [...rows];
  for (const source of sources) {
    try {
      const jobs = source.type === 'smartrecruiters' ? await collectSmart(source, request) : ['github', 'remotive', 'jobicy'].includes(source.type) ? await collectFeed(source, request) : await collect(source, request);
      report.sources.push({ type: source.type, board: source.board, company: source.company, status: 'ok', fetched: jobs.length });
      for (const job of jobs) {
        const decision = triage(job);
        if (!decision.eligible || job.company === 'Empresa a confirmar') {
          const reason = decision.eligible ? 'Empresa não identificada no anúncio' : decision.reason;
          report.rejected++; report.rejectionReasons[reason] = (report.rejectionReasons[reason] ?? 0) + 1; continue;
        }
        if (duplicate(job, seen)) { report.duplicates++; continue; }
        if (possibleDuplicate(job, seen)) { report.possibleDuplicates.push(job); continue; }
        seen.push({ ...job, identifier: job.id });
        report.candidates.push({ ...job, decision, persisted: false });
      }
    } catch {
      // Provider bodies/errors are intentionally not logged (could contain credentials/context).
      report.sources.push({ type: source.type, board: source.board, status: 'failed' });
      report.errors.push(`Falha na fonte ${source.type}/${source.board}`);
    }
  }
  if (!report.sources.some((s) => s.status === 'ok')) throw new Error('Todas as fontes falharam');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (write) {
    for (const candidate of report.candidates.slice(0, config.maxCreatesPerRun)) {
      // Recheck immediately before writing. Never update any existing page.
      const current = await history();
      if (duplicate(candidate, current) || possibleDuplicate(candidate, current)) { candidate.skipped = 'Encontrada na revisão final ou possível variação da mesma vaga'; continue; }
      const description = candidate.description.slice(0, 24000).match(/[\s\S]{1,1800}/g) ?? [];
      const created = await notion('pages', {
        parent: { type: 'data_source_id', data_source_id: sourceId },
        properties: properties(candidate, candidate.decision, date),
        children: description.map((s) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: s } }] } })),
      }, true);
      candidate.persisted = true;
      candidate.notionUrl = created.url;
      report.created++;
    }
    report.deferred = Math.max(0, report.candidates.length - config.maxCreatesPerRun);
  }
  if (report.errors.length) process.exitCode = 1;
}
try { await main(); } catch { report.errors.push('Execução interrompida; verificar conectividade, configuração, acesso ao Notion e esquema. Não repetir gravações às cegas.'); process.exitCode = 1; }
finally {
  report.finishedAt = new Date().toISOString();
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ mode: report.mode, historyChecked: report.historyChecked, sources: report.sources, candidates: report.candidates.length, possibleDuplicates: report.possibleDuplicates.length, created: report.created, duplicates: report.duplicates, deferred: report.deferred, errors: report.errors, report: 'reports/vagas/latest.json' }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, `## Busca diária de vagas\nModo: ${report.mode}\n\nFontes OK: ${report.sources.filter((s) => s.status === 'ok').length}/${report.sources.length}\n\nNovidades para avaliar: ${report.candidates.length}\n\nGravadas: ${report.created}; duplicatas: ${report.duplicates}; possíveis variações (revisão manual): ${report.possibleDuplicates.length}; adiadas: ${report.deferred}\n\nFalhas: ${report.errors.length}. Ver relatório no artifact (contém apenas anúncios públicos, sem histórico pessoal).\n`);
}
