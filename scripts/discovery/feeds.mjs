import { plain, canonical } from './core.mjs';

export function discoverBoards(rows) {
  const supported = new Map(), manual = new Map();
  for (const row of rows) {
    try {
      const u = new URL(row.url), board = u.pathname.split('/').filter(Boolean)[0];
      const type = u.hostname === 'jobs.lever.co' ? 'lever' : u.hostname === 'jobs.ashbyhq.com' ? 'ashby' : /^(?:boards|job-boards)\.greenhouse\.io$/.test(u.hostname) ? 'greenhouse' : u.hostname === 'jobs.smartrecruiters.com' ? 'smartrecruiters' : null;
      if (type && /^[a-zA-Z0-9_-]+$/.test(board ?? '') && row.company) supported.set(`${type}/${board.toLowerCase()}`, { type, board, company: row.company });
      else if (/\.gupy\.io$|\.inhire\.app$|\.myworkdayjobs\.com$/.test(u.hostname)) manual.set(u.hostname, { domain: u.hostname, company: row.company, reason: 'Sem conector validado neste cron; pesquisar na sessão assistida' });
    } catch { /* registros sem URL continuam preservados no Notion */ }
  }
  return { sources: [...supported.values()], manual: [...manual.values()] };
}
export function mergeSources(configured, discovered) {
  const result = new Map();
  // Explicit configuration (including disabled sources) wins over automatic discovery.
  for (const s of [...configured, ...discovered]) {
    const key = `${s.type}/${s.board?.toLowerCase() ?? ''}`;
    if (!result.has(key)) result.set(key, s);
  }
  return [...result.values()].filter((s) => s.enabled !== false);
}
const githubCompany = (j) => {
  const body = j.body ?? '';
  return body.match(/(?:^|\n)A\s+\*\*([^*\n]+)\*\*\s+est[aá]/i)?.[1]?.trim()
    ?? body.match(/#{1,4}\s*(?:Empresa|Company):?\s*\n+([^\n#]+)/i)?.[1]?.replace(/\*/g, '').trim()
    ?? j.title.match(/\s+(?:na|no|at)\s+([^\n]+)$/i)?.[1]?.trim()
    ?? 'Empresa a confirmar';
};
export function normalizeFeed(source, payload) {
  let list;
  if (source.type === 'github') {
    if (!Array.isArray(payload)) throw new Error('GitHub: resposta inválida');
    list = payload.filter((j) => !j.pull_request && j.state === 'open').map((j) => ({
      id: `${source.board}#${j.number}`, company: githubCompany(j), title: j.title,
      location: [j.title, ...(j.labels ?? []).map((l) => l.name), j.body?.match(/#{1,4}\s*Local:?\s*\n+([^#]+)/i)?.[1] ?? ''].join('; '),
      description: j.body ?? '', url: j.html_url, source: 'GitHub Frontend Brasil', sourceBoard: source.board,
    }));
  } else {
    if (!Array.isArray(payload.jobs)) throw new Error('Feed: resposta inválida');
    list = payload.jobs.filter((j) => !j.expiryDate || Date.parse(j.expiryDate) > Date.now()).map((j) => ({
      id: `${source.type}:${j.id}`, company: j.companyName ?? j.company_name, title: j.jobTitle ?? j.title,
      location: j.jobGeo ?? j.candidate_required_location ?? '', description: plain(j.jobDescription ?? j.description),
      url: j.url, source: source.type === 'jobicy' ? 'Jobicy' : 'Remotive', sourceBoard: source.type,
    }));
  }
  return list.filter((j) => j.company && j.title && j.description && canonical(j.url));
}
export async function collectFeed(source, request) {
  if (source.type === 'remotive') return normalizeFeed(source, await request('https://remotive.com/api/remote-jobs?category=software-dev'));
  const result = [], seen = new Set();
  let cursor;
  for (let page = 1; page <= 100; page++) {
    let url;
    if (source.type === 'github') {
      if (!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/.test(source.board)) throw new Error('Repositório inválido');
      url = `https://api.github.com/repos/${source.board}/issues?state=open&per_page=100&page=${page}`;
    } else if (source.type === 'jobicy') {
      const u = new URL('https://jobicy.com/api/jobs?count=100&industry=engineering');
      if (cursor) u.searchParams.set('cursor', cursor);
      url = u.href;
    } else throw new Error('Feed desconhecido');
    const payload = await request(url);
    result.push(...normalizeFeed(source, payload));
    if (source.type === 'github') { if (payload.length < 100) return result; }
    else {
      if (!payload.hasMore && !payload.nextCursor) return result;
      if (!payload.nextCursor || seen.has(payload.nextCursor)) throw new Error('Jobicy: paginação incompleta/cíclica');
      cursor = payload.nextCursor;
      seen.add(cursor);
    }
  }
  throw new Error('Limite de paginação; resultado parcial descartado');
}
export async function collectSmart(source, request) {
  if (!/^[a-zA-Z0-9_-]+$/.test(source.board)) throw new Error('Empresa inválida');
  const root = `https://api.smartrecruiters.com/v1/companies/${source.board}/postings`;
  const listings = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const payload = await request(`${root}?limit=100&offset=${offset}`);
    if (!Array.isArray(payload.content) || !Number.isInteger(payload.totalFound)) throw new Error('SmartRecruiters: resposta inválida');
    listings.push(...payload.content);
    if (listings.length >= payload.totalFound) break;
    if (!payload.content.length || offset === 10000) throw new Error('SmartRecruiters: paginação incompleta');
  }
  const result = [];
  for (const brief of listings) {
    // Fetch descriptions for developer roles only; never trust external `ref` URLs.
    if (!/front|full.?stack|mobile|react|software|desenvolv|engineer/i.test(brief.name)) continue;
    if (!/^[a-zA-Z0-9_-]+$/.test(brief.id)) throw new Error('Identificador inválido');
    const j = await request(`${root}/${brief.id}`);
    if (j.active === false || j.visibility !== 'PUBLIC') continue;
    const sections = Object.values(j.jobAd?.sections ?? {}).map((s) => `${s.title ?? ''} ${s.text ?? ''}`).join(' ');
    const url = canonical(j.applyUrl) ? j.applyUrl : j.postingUrl;
    if (!url || !sections) continue;
    result.push({ id: String(j.id), company: source.company, title: j.name, description: plain(sections), location: j.location?.fullLocation ?? [j.location?.city, j.location?.country === 'br' ? 'Brazil' : j.location?.country].filter(Boolean).join(', '), url, source: 'smartrecruiters', sourceBoard: source.board });
  }
  return result;
}
