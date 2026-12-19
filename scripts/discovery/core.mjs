// Standalone collector: public ATS endpoints only. No browser or application submission.
export const fold = (s = '') => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export function plain(s = '') {
  let value = String(s);
  for (let i = 0; i < 2; i++) value = value.replace(/&(?:nbsp|amp|lt|gt|quot|apos);/g, (entity) => ({ '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" })[entity]);
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
// Explicit alias from the existing inventory; do not guess unrelated company identities.
const companyKey = (s) => ({ bluelightconsulting: 'bluelight' })[fold(s).replace(/[^a-z0-9]/g, '')] ?? fold(s).trim();
export function canonical(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return '';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/apply\/?$/, '').replace(/\/$/, '')}`;
  } catch { return ''; }
}
const text = (p) => (p?.title ?? p?.rich_text ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');
export function existingRow(page) {
  const p = page.properties;
  return { title: text(p.Vaga), company: text(p.Empresa), url: p.Link?.url ?? '', identifier: text(p.Identificador) };
}
export function duplicate(job, rows) {
  return rows.some((r) => {
    const link = canonical(job.url);
    if (link && link === canonical(r.url)) return true;
    // Legacy IDs may be UUIDs or prefixed by LinkedIn/InHire/etc.
    if (job.id && job.id.length >= 6 && (r.identifier.includes(job.id) || r.url.includes(job.id))) return true;
    return companyKey(r.company) === companyKey(job.company) && fold(r.title).replace(/^.*? — /, '') === fold(job.title);
  });
}
export function possibleDuplicate(job, rows) {
  const signature = (title) => {
    const s = fold(title);
    const technologies = ['react native', 'react', 'next', 'golang', 'laravel', 'python', 'java', 'node', '.net', 'angular', 'vue'].filter((t) => s.includes(t));
    return technologies.sort().join('|');
  };
  const key = signature(job.title);
  return key && rows.some((r) => companyKey(r.company) === companyKey(job.company) && signature(r.title) === key);
}
export async function queryAll(query) {
  const rows = [], cursors = new Set();
  let cursor;
  do {
    const page = await query({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    if (!Array.isArray(page.results) || (page.has_more && (!page.next_cursor || cursors.has(page.next_cursor)))) throw new Error('Histórico incompleto; gravação bloqueada');
    rows.push(...page.results.map(existingRow));
    cursor = page.has_more ? page.next_cursor : null;
    if (cursor) cursors.add(cursor);
  } while (cursor);
  return rows;
}
export function triage(job) {
  const title = fold(job.title), body = fold(job.description), location = fold(job.location);
  if (/banco de (?:talentos|curriculos)|talent pool/.test(title)) return { eligible: false, reason: 'Banco de talentos; sem vaga específica' };
  const react = /\breact(?:\s*\.\s*js|js)?\b|\bnext\.?js\b|\bnextjs\b/.test(body + ' ' + title);
  if (!react) return { eligible: false, reason: 'Sem React/Next.js explícito' };
  if (!/front[ -]?end|full[ -]?stack|mobile|react|software|desenvolv|engineer/.test(title)) return { eligible: false, reason: 'Cargo fora do desenvolvimento' };
  if (/\bqa\b|quality|analista.*test|test(?:ing)?\s+engineer|support|sales|devops|data engineer|solutions engineer/.test(title)) return { eligible: false, reason: 'Função fora do desenvolvimento web/mobile' };
  if (/\b(staff|principal|lead|head|manager|diretor|gerente|estagio|intern|junior|jr\.?|backend|back-end)\b/.test(title)) return { eligible: false, reason: 'Nível ou cargo fora do foco' };
  const fullstack = /full[ -]?stack/.test(title);
  const mobile = /mobile|react native/.test(title);
  const frontend = /front[ -]?end|\bui\b/.test(title);
  const senior = /\bsenior\b|\bsr\b/.test(title) || /\bsenior\s+(?:(?:full[ -]?stack|software|web|mobile|front[ -]?end|application)\s+){1,3}(?:engineer|developer)\b/.test(body);
  if (senior && (fullstack || (!frontend && !mobile))) return { eligible: false, reason: 'Sênior sem escopo explícito frontend/mobile' };
  const brazil = /brazil|brasil|sao paulo|porto alegre|latam|latin america|south america|worldwide|anywhere|global|americas/.test(location);
  if (!brazil) return { eligible: false, reason: 'Elegibilidade geográfica não comprovada na localização' };
  return {
    eligible: true,
    reason: 'Triagem automática; requisitos, geografia e abertura precisam de revisão humana',
    area: fullstack ? 'Full Stack' : mobile ? 'Mobile' : frontend ? 'Front-end' : 'A confirmar',
    // A title/keyword is insufficient evidence of actual required duties or exact seniority.
    seniority: senior ? 'Sênior' : /\bpleno\b|\bmid[ -]?level\b|\bmiddle\b/.test(title) ? 'Pleno' : 'A confirmar',
  };
}
export function endpoint(source, skip = 0) {
  if (!/^[a-zA-Z0-9_-]+$/.test(source.board) || !source.company) throw new Error('Fonte inválida');
  const board = encodeURIComponent(source.board);
  if (source.type === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${board}`;
  if (source.type === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
  if (source.type === 'lever') return `https://api.lever.co/v0/postings/${board}?mode=json&limit=100&skip=${skip}`;
  throw new Error('Conector desconhecido');
}
export function normalize(source, payload) {
  const list = source.type === 'lever' ? payload : payload.jobs;
  if (!Array.isArray(list)) throw new Error('Resposta da fonte fora do formato esperado');
  return list.filter((j) => j.isListed !== false).map((j) => ({
    id: String(j.id ?? canonical(j.jobUrl ?? '')),
    company: source.company,
    title: j.title ?? j.text ?? '',
    location: typeof j.location === 'string' ? [j.location, ...(j.secondaryLocations ?? []).map((l) => l.location)].join('; ') : j.location?.name ?? j.categories?.location ?? '',
    description: plain(j.descriptionPlain ?? j.content ?? [j.descriptionPlainText ?? j.description ?? '', ...(j.lists ?? []).map((l) => `${l.text} ${l.content}`), j.additionalPlain ?? ''].join(' ')),
    url: j.jobUrl ?? j.absolute_url ?? j.hostedUrl ?? '',
    source: source.type,
    sourceBoard: source.board,
  })).filter((j) => canonical(j.url) && j.title && j.description);
}
export async function collect(source, request) {
  const jobs = [];
  for (let skip = 0; skip <= 10000; skip += 100) {
    const payload = await request(endpoint(source, skip));
    if (source.type === 'greenhouse' && Number.isInteger(payload.meta?.total) && payload.meta.total > payload.jobs?.length) throw new Error('Greenhouse: resultado incompleto');
    const batch = normalize(source, payload);
    jobs.push(...batch);
    if (source.type !== 'lever' || payload.length < 100) return jobs;
  }
  throw new Error('Limite de paginação da fonte excedido; resultado incompleto descartado');
}
export function properties(job, decision, date) {
  const rich = (s) => ({ rich_text: [{ text: { content: s.slice(0, 1900) } }] });
  return {
    Vaga: { title: [{ text: { content: `${job.company} — ${job.title}`.slice(0, 1900) } }] },
    Empresa: rich(job.company), Identificador: rich(`${job.source}:${job.id}`), Link: { url: job.url }, Fonte: { url: job.url },
    'Área': { multi_select: [{ name: decision.area }] }, Senioridade: { select: { name: decision.seniority } },
    'Etapa da candidatura': { select: { name: 'Não iniciada' } },
    'Disponibilidade da vaga': { select: { name: 'A verificar' } },
    'Fila de trabalho': { select: { name: 'Avaliar vaga' } },
    'Depende de': { select: { name: 'Agente' } },
    'Atuação web': { select: { name: 'A confirmar' } },
    'Atuação mobile': { select: { name: 'A confirmar' } },
    'React web na vaga': { select: { name: 'A confirmar' } },
    'Próxima ação': rich('Nova encontrada pelo coletor diário. Ler requisitos e confirmar abertura, escopo, nível e localização antes de candidatar.'),
    'Observações e próxima ação': rich(`Coleta automática via ${job.source}/${job.sourceBoard}. Localização anunciada: ${job.location}. ${decision.reason}. Menções de React não comprovam requisito obrigatório. Não houve candidatura.`),
    'Organizado em': { date: { start: date } },
  };
}
export const REQUIRED_SCHEMA = {
  Vaga: ['title'], Empresa: ['rich_text'], Identificador: ['rich_text'], Link: ['url'], Fonte: ['url'],
  'Área': ['multi_select', 'Front-end', 'Full Stack', 'Mobile', 'A confirmar'],
  Senioridade: ['select', 'Sênior', 'Pleno', 'A confirmar'],
  'Etapa da candidatura': ['select', 'Não iniciada'],
  'Disponibilidade da vaga': ['select', 'A verificar'],
  'Fila de trabalho': ['select', 'Avaliar vaga'], 'Depende de': ['select', 'Agente'],
  'Atuação web': ['select', 'A confirmar'], 'Atuação mobile': ['select', 'A confirmar'],
  'React web na vaga': ['select', 'A confirmar'], 'Próxima ação': ['rich_text'],
  'Observações e próxima ação': ['rich_text'], 'Organizado em': ['date'],
};
export function validateSchema(schema) {
  for (const [name, [type, ...options]] of Object.entries(REQUIRED_SCHEMA)) {
    const p = schema.properties?.[name];
    if (p?.type !== type || options.some((o) => !p[type].options.some((v) => v.name === o))) throw new Error(`Esquema incompatível: ${name}. Nenhuma propriedade será criada automaticamente.`);
  }
}
