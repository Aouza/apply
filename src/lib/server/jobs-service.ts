import 'server-only';
import { COLLECTIONS, type CollectionKey, type EditKey, type JobRecord } from '../domain/types';
import { detectDuplicates } from '../domain/dedup';
import { isCivilDate } from '../domain/text';
import { pageToJob, editSupport, NOT_CONFIGURED } from '../notion/adapter';
import { buildFieldMap, missingFields, type FieldKey, type FieldMap } from '../notion/fields';
import { getProp, readCheckbox, readText } from '../notion/props';
import { createDemoProvider, DEMO_IDS } from '../notion/demo-provider';
import { createRealProvider } from '../notion/real-provider';
import { classifyError, type ClassifiedError } from '../notion/resilience';
import type { DataSourceSchema, NotionPage, NotionProvider } from '../notion/types';
import { buildUpdateProperties, WriteMappingError, type PatchChanges } from '../notion/write-mapping';
import { collectionOfPage, isUuid, type AllowedSource } from './authorization';
import { loadBlocks } from './blocks';
import { dataProblems, isDemo, notionToken, notionVersion, sourceConfigs } from './config';
import { ApiError } from './errors';

export const TTL_MS = 60_000;
const PARTIAL_TTL_MS = 10_000;
const MIN_SYNC_INTERVAL_MS = 10_000;

export interface SourceState {
  collection: CollectionKey;
  dataSourceId: string | null;
  status: 'ok' | 'stale' | 'error' | 'unconfigured';
  records: JobRecord[];
  fetchedAt: string | null;
  error: { kind: string; message: string; retryAfterMs?: number } | null;
  schemaTitle: string | null;
  fieldsFound: string[];
  fieldsMissing: string[];
  editable: Record<string, boolean>;
}
export interface Snapshot {
  mode: 'real' | 'demo';
  sources: Record<CollectionKey, SourceState>;
  fetchedAt: string;
  complete: boolean;
  uniqueEstimate: number;
  uniqueUncertain: boolean;
  duplicateGroups: number;
}

interface Good { schema: DataSourceSchema; map: FieldMap; pages: NotionPage[]; fetchedAt: string }
interface Store {
  provider: NotionProvider | null;
  good: Partial<Record<CollectionKey, Good>>;
  snapshot: Snapshot | null;
  snapshotAt: number;
  ttl: number;
  inflight: Promise<Snapshot> | null;
  lastForceAt: number;
}
const g = globalThis as unknown as { __painel?: Store };
const store = (): Store => (g.__painel ??= { provider: null, good: {}, snapshot: null, snapshotAt: 0, ttl: TTL_MS, inflight: null, lastForceAt: 0 });

export function getProvider(): NotionProvider {
  const s = store();
  if (s.provider) return s.provider;
  if (isDemo()) s.provider = createDemoProvider();
  else {
    const problems = dataProblems();
    if (problems.length) throw new ApiError(503, 'NOT_CONFIGURED', 'Integração Notion não configurada.', { problems });
    s.provider = createRealProvider({ token: notionToken()!, version: notionVersion() });
  }
  return s.provider;
}
/** Somente testes. */
export function __setProviderForTests(p: NotionProvider | null) { const s = store(); s.provider = p; s.good = {}; s.snapshot = null; s.snapshotAt = 0; s.inflight = null; s.lastForceAt = 0; }

function allowedSources(): (AllowedSource & { dataSourceId: string })[] {
  if (isDemo()) return COLLECTIONS.map((c) => ({ collection: c, dataSourceId: DEMO_IDS[c], databaseId: null }));
  return sourceConfigs().filter((s) => s.dataSourceId).map((s) => ({ collection: s.collection, dataSourceId: s.dataSourceId!, databaseId: s.databaseId }));
}

function toState(c: CollectionKey, dsId: string | null, good: Good | undefined, status: SourceState['status'], err: ClassifiedError | null, records: JobRecord[]): SourceState {
  const found = good ? Object.values(good.map).map((f) => f!.name) : [];
  return {
    collection: c, dataSourceId: dsId, status, records,
    fetchedAt: good?.fetchedAt ?? null,
    error: err ? { kind: err.kind, message: userMessage(err), retryAfterMs: err.retryAfterMs } : null,
    schemaTitle: good?.schema.title ?? null,
    fieldsFound: found,
    fieldsMissing: good ? missingFields(c, good.map).map((k) => k) : [],
    editable: good ? Object.fromEntries((['nextAction', 'notes', 'availability', 'applicationStage', 'analysisStage', 'priority', 'legacyStatus', 'doNotResubmit'] as EditKey[]).map((k) => [k, editSupport(c, good.map).editable.includes(k)])) : {},
  };
}

export function userMessage(e: ClassifiedError): string {
  switch (e.kind) {
    case 'rate_limited': return 'Limite temporário de requisições do Notion. Tente novamente em instantes; nenhuma vaga foi alterada.';
    case 'unauthorized': return 'Token do Notion inválido ou ausente.';
    case 'forbidden': return 'A integração não tem permissão para esta fonte. Compartilhe a base com a integração.';
    case 'not_found': return 'Fonte ou página não encontrada ou não compartilhada com a integração.';
    case 'timeout': return 'O Notion demorou a responder.';
    case 'unavailable': return 'Notion indisponível no momento.';
    default: return 'Falha ao consultar o Notion.';
  }
}

async function loadSource(provider: NotionProvider, c: CollectionKey, dsId: string): Promise<Good> {
  const schema = await provider.retrieveSchema(dsId);
  const pages = await provider.queryAll(dsId); // lança se qualquer página falhar => nunca parcial
  return { schema, map: buildFieldMap(schema), pages, fetchedAt: new Date().toISOString() };
}

async function buildSnapshot(): Promise<Snapshot> {
  const s = store();
  const provider = getProvider();
  const cfgs = allowedSources();
  const results = await Promise.all(COLLECTIONS.map(async (c) => {
    const cfg = cfgs.find((x) => x.collection === c);
    if (!cfg) return { c, dsId: null as string | null, status: 'unconfigured' as const, err: null as ClassifiedError | null };
    try {
      s.good[c] = await loadSource(provider, c, cfg.dataSourceId);
      return { c, dsId: cfg.dataSourceId, status: 'ok' as const, err: null };
    } catch (e) {
      const err = classifyError(e);
      // Falha nunca apaga um snapshot completo anterior; ele é mantido como "stale".
      return { c, dsId: cfg.dataSourceId, status: s.good[c] ? ('stale' as const) : ('error' as const), err };
    }
  }));

  const fetchedAt = new Date().toISOString();
  const all: JobRecord[] = [];
  for (const r of results) {
    const good = s.good[r.c];
    if (good && r.dsId) for (const p of good.pages) all.push(pageToJob(p, r.c, r.dsId, good.map, good.fetchedAt));
  }
  const dd = detectDuplicates(all);
  const sources = {} as Record<CollectionKey, SourceState>;
  for (const r of results) {
    sources[r.c] = toState(r.c, r.dsId, s.good[r.c], r.status, r.err, dd.records.filter((x) => x.collection === r.c));
  }
  const complete = results.every((r) => r.status === 'ok');
  return { mode: provider.mode, sources, fetchedAt, complete, uniqueEstimate: dd.uniqueEstimate, uniqueUncertain: dd.uncertain || !complete, duplicateGroups: dd.groups.length };
}

export async function getSnapshot(opts: { force?: boolean } = {}): Promise<Snapshot> {
  const s = store();
  const fresh = s.snapshot && Date.now() - s.snapshotAt < s.ttl;
  if (fresh && !opts.force) return s.snapshot!;
  if (s.inflight) return s.inflight;
  s.inflight = buildSnapshot().then((snap) => {
    s.snapshot = snap; s.snapshotAt = Date.now(); s.ttl = snap.complete ? TTL_MS : PARTIAL_TTL_MS; return snap;
  }).finally(() => { s.inflight = null; });
  return s.inflight;
}

export function invalidateSnapshot() { const s = store(); s.snapshotAt = 0; }

/** Revalidação explícita com limite de frequência. */
export async function syncNow(): Promise<Snapshot> {
  const s = store();
  const since = Date.now() - s.lastForceAt;
  if (s.lastForceAt && since < MIN_SYNC_INTERVAL_MS) {
    throw new ApiError(429, 'SYNC_TOO_FREQUENT', 'Atualizações muito próximas. Aguarde alguns segundos.', { retryAfterMs: MIN_SYNC_INTERVAL_MS - since });
  }
  s.lastForceAt = Date.now();
  return getSnapshot({ force: true });
}

export function stateFor(snap: Snapshot, c: CollectionKey): SourceState { return snap.sources[c]; }

// ---------- detalhe ----------

async function resolvePage(pageId: string): Promise<{ page: NotionPage; collection: CollectionKey; dsId: string; map: FieldMap }> {
  if (!isUuid(pageId)) throw new ApiError(400, 'INVALID_ID', 'Identificador de página inválido.');
  const provider = getProvider();
  let page: NotionPage;
  try { page = await provider.retrievePage(pageId); } catch (e) { throw mapErr(e); }
  const src = collectionOfPage(page, allowedSources());
  // Mesma resposta para "não existe" e "fora das fontes": não revela páginas arbitrárias.
  if (!src) throw new ApiError(404, 'NOT_FOUND', 'Registro não encontrado nas fontes permitidas.');
  const s = store();
  let good = s.good[src.collection];
  if (!good) {
    try { const schema = await provider.retrieveSchema(src.dataSourceId); good = { schema, map: buildFieldMap(schema), pages: [], fetchedAt: new Date().toISOString() }; }
    catch (e) { throw mapErr(e); }
  }
  return { page, collection: src.collection, dsId: src.dataSourceId, map: good.map };
}

export function mapErr(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof WriteMappingError) return new ApiError(e.code === 'FIELD_NOT_CONFIGURED' ? 422 : 400, e.code, e.message, { field: e.field });
  const c = classifyError(e);
  const status = c.kind === 'rate_limited' ? 429 : c.kind === 'unauthorized' ? 502 : c.kind === 'forbidden' ? 403 : c.kind === 'not_found' ? 404 : c.kind === 'validation' ? 400 : 502;
  return new ApiError(status, c.kind.toUpperCase(), userMessage(c), { retryAfterMs: c.retryAfterMs });
}

function toRecord(page: NotionPage, c: CollectionKey, dsId: string, map: FieldMap, snap: Snapshot | null): JobRecord {
  const rec = pageToJob(page, c, dsId, map, new Date().toISOString());
  const fromSnap = snap?.sources[c]?.records.find((r) => r.pageId === page.id);
  return { ...rec, duplicates: fromSnap?.duplicates ?? [] };
}

export async function getJobDetail(pageId: string) {
  const { page, collection, dsId, map } = await resolvePage(pageId);
  const snap = store().snapshot;
  const record = toRecord(page, collection, dsId, map, snap);
  let body: Awaited<ReturnType<typeof loadBlocks>> | null = null;
  let bodyError: string | null = null;
  try { body = await loadBlocks(getProvider(), page.id); } catch (e) { bodyError = userMessage(classifyError(e)); }
  const keys: EditKey[] = ['nextAction', 'notes', 'availability', 'applicationStage', 'analysisStage', 'priority', 'legacyStatus', 'doNotResubmit'];
  const options = Object.fromEntries(keys.map((k) => [k, map[READBACK[k]]?.options ?? []]));
  return { record, body: body?.blocks ?? null, bodyPartial: body?.partial ?? false, bodyError, options, capabilities: { registerApplication: registerCapability(map) } };
}

export function registerCapability(map: FieldMap): { ok: boolean; reason?: string } {
  const stage = map.applicationStage ?? map.legacyStatus;
  const hasSent = !!stage?.options.some((o) => o.toLowerCase() === 'enviada');
  const missing = [!map.appliedOn && 'Data de envio', !map.applicationConfirmation && 'Confirmação da candidatura', !hasSent && 'Etapa da candidatura (opção Enviada)'].filter(Boolean);
  return missing.length ? { ok: false, reason: `${NOT_CONFIGURED}: ${missing.join(', ')}.` } : { ok: true };
}

// ---------- escrita ----------

const READBACK: Record<EditKey, FieldKey> = {
  nextAction: 'legacyNextAction', notes: 'notes', availability: 'availability', applicationStage: 'applicationStage',
  analysisStage: 'analysisStage', priority: 'priority', legacyStatus: 'legacyStatus', doNotResubmit: 'doNotResubmit',
};
const norm = (v: unknown) => (v == null || v === '' ? null : String(v).trim().toLowerCase());

function currentValue(page: NotionPage, map: FieldMap, key: EditKey): unknown {
  const f = map[READBACK[key]];
  if (!f) return undefined;
  const p = getProp(page, f);
  return key === 'doNotResubmit' ? readCheckbox(p) : readText(p);
}
function matches(page: NotionPage, map: FieldMap, changes: Partial<Record<EditKey, unknown>>): boolean {
  return Object.entries(changes).every(([k, v]) => {
    const cur = currentValue(page, map, k as EditKey);
    return typeof v === 'boolean' ? cur === v : norm(cur) === norm(v);
  });
}

async function writeAndConfirm(pageId: string, c: CollectionKey, dsId: string, map: FieldMap, properties: Record<string, unknown>, expectation: (p: NotionPage) => boolean) {
  const provider = getProvider();
  let reconciled = false;
  try {
    await provider.updatePage(pageId, properties);
  } catch (e) {
    const ce = classifyError(e);
    if (ce.kind === 'timeout' || (ce.kind === 'unavailable' && !ce.status) || ce.kind === 'unknown') {
      // Pode ter sido gravado: reconciliar consultando. Nunca repetir cegamente.
      let after: NotionPage | null = null;
      try { after = await provider.retrievePage(pageId); } catch { /* sem confirmação */ }
      if (after && expectation(after)) reconciled = true;
      else throw new ApiError(502, 'WRITE_UNCONFIRMED', 'Não foi possível confirmar a gravação no Notion. Verifique o registro antes de tentar novamente; seu texto foi preservado na tela.', { kind: ce.kind });
    } else throw mapErr(e);
  }
  invalidateSnapshot();
  let confirmed: NotionPage;
  try { confirmed = await provider.retrievePage(pageId); } catch (e) { throw new ApiError(502, 'WRITE_UNCONFIRMED', 'A gravação foi enviada mas não pôde ser relida. Atualize antes de repetir.', { cause: classifyError(e).kind }); }
  if (!expectation(confirmed)) throw new ApiError(502, 'WRITE_UNCONFIRMED', 'O Notion não refletiu a alteração. Atualize e confira antes de tentar novamente.');
  const snap = store().snapshot;
  return { record: toRecord(confirmed, c, dsId, map, snap), reconciled, page: confirmed };
}

function conflict(page: NotionPage, c: CollectionKey, dsId: string, map: FieldMap): ApiError {
  return new ApiError(409, 'EDIT_CONFLICT', 'O registro foi alterado no Notion depois que você abriu o formulário. Seu rascunho foi preservado; compare e recarregue.', { current: toRecord(page, c, dsId, map, store().snapshot) });
}

export async function patchJob(pageId: string, expectedLastEditedTime: string, changes: PatchChanges) {
  const { page, collection, dsId, map } = await resolvePage(pageId);
  if (page.last_edited_time !== expectedLastEditedTime) throw conflict(page, collection, dsId, map);
  const support = editSupport(collection, map);
  const touched: Partial<Record<EditKey, unknown>> = {};
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    const key = k as EditKey;
    if (!support.editable.includes(key)) {
      throw new ApiError(422, support.blocked[key] ? 'FIELD_NOT_CONFIGURED' : 'NOT_EDITABLE', `${support.blocked[key] ?? 'Campo não editável nesta coleção'} (${k}).`, { field: k });
    }
    if (!matches(page, map, { [key]: v })) touched[key] = v; // só campos realmente alterados
  }
  if (Object.keys(touched).length === 0) return { record: toRecord(page, collection, dsId, map, store().snapshot), reconciled: false, unchanged: true };
  let properties: Record<string, unknown>;
  try { properties = buildUpdateProperties(map, touched); } catch (e) { throw mapErr(e); }
  const r = await writeAndConfirm(pageId, collection, dsId, map, properties, (p) => matches(p, map, touched));
  return { record: r.record, reconciled: r.reconciled, unchanged: false };
}

export interface RegisterInput {
  expectedLastEditedTime: string; appliedOn: string; confirmed: boolean; confirmationNote: string;
  correctExisting?: boolean; acknowledgeDoNotResubmit?: boolean;
}

export async function registerApplication(pageId: string, input: RegisterInput) {
  if (input.confirmed !== true) throw new ApiError(400, 'CONFIRMATION_REQUIRED', 'Confirme explicitamente que a inscrição foi concluída fora do app.');
  if (!isCivilDate(input.appliedOn)) throw new ApiError(400, 'INVALID_DATE', 'Data de envio inválida.');
  if (!input.confirmationNote.trim()) throw new ApiError(400, 'NOTE_REQUIRED', 'Informe como o envio foi confirmado.');

  const { page, collection, dsId, map } = await resolvePage(pageId);
  if (page.last_edited_time !== input.expectedLastEditedTime) throw conflict(page, collection, dsId, map);

  const rec = toRecord(page, collection, dsId, map, null);
  const hasPrior = !!rec.appliedOn || ['sent', 'existing', 'contact', 'interview', 'rejected'].includes(rec.applicationStage);
  if (hasPrior && !input.correctExisting) {
    throw new ApiError(409, 'ALREADY_APPLIED', 'Já existe envio registrado. Para evitar uma segunda candidatura acidental, só é possível corrigir o registro existente de forma explícita.', { appliedOn: rec.appliedOn, stage: rec.applicationStage });
  }
  if (rec.doNotResubmit === true && !hasPrior && !input.acknowledgeDoNotResubmit) {
    throw new ApiError(409, 'DO_NOT_RESUBMIT', 'Este registro tem a proteção "Não reenviar". Revise a proteção antes de registrar outro envio.');
  }
  if (rec.doNotResubmit === true && hasPrior && !input.correctExisting) {
    throw new ApiError(409, 'DO_NOT_RESUBMIT', 'Registro protegido por "Não reenviar".');
  }

  const stageField = map.applicationStage;
  const legacyHasSent = map.legacyStatus?.options.some((o) => o.toLowerCase() === 'enviada');
  if (!map.appliedOn || !map.applicationConfirmation || !(stageField || legacyHasSent)) {
    const missing = [!map.appliedOn && 'Data de envio', !map.applicationConfirmation && 'Confirmação da candidatura', !(stageField || legacyHasSent) && 'Etapa da candidatura'].filter(Boolean).join(', ');
    throw new ApiError(422, 'FIELD_NOT_CONFIGURED', `${NOT_CONFIGURED}: ${missing}. Aplique o plano de esquema (pnpm schema:plan) para habilitar.`);
  }

  const date = input.appliedOn;
  const properties: Record<string, unknown> = {
    [map.appliedOn.name]: { date: { start: date } },
    [map.applicationConfirmation.name]: { rich_text: [{ type: 'text', text: { content: input.confirmationNote.trim().slice(0, 2000) } }] },
  };
  const stageName = stageField ? stageField : map.legacyStatus!;
  if (stageField) {
    if (!stageField.options.some((o) => o.toLowerCase() === 'enviada')) throw new ApiError(422, 'INVALID_OPTION', 'A opção "Enviada" não existe na Etapa da candidatura.');
    properties[stageName.name] = { select: { name: stageField.options.find((o) => o.toLowerCase() === 'enviada')! } };
  } else {
    // Modo legado: só define Status = Enviada; não limpa nem altera outros campos.
    properties[stageName.name] = { [stageName.type === 'status' ? 'status' : 'select']: { name: stageName.options.find((o) => o.toLowerCase() === 'enviada')! } };
  }
  const expectation = (p: NotionPage) => {
    const d = getProp(p, map.appliedOn);
    return (d?.date as { start?: string } | null)?.start?.slice(0, 10) === date && norm(readText(getProp(p, map.applicationConfirmation))) === norm(input.confirmationNote.trim().slice(0, 2000));
  };
  const r = await writeAndConfirm(pageId, collection, dsId, map, properties, expectation);
  return { record: r.record, reconciled: r.reconciled };
}

// ---------- diagnóstico ----------

export async function diagnostics() {
  const snap = await getSnapshot();
  return {
    mode: snap.mode,
    fetchedAt: snap.fetchedAt,
    complete: snap.complete,
    sources: COLLECTIONS.map((c) => {
      const s = snap.sources[c];
      return { collection: c, status: s.status, dataSourceId: s.dataSourceId, schemaTitle: s.schemaTitle, fetchedAt: s.fetchedAt, error: s.error, recordCount: s.status === 'error' || s.status === 'unconfigured' ? null : s.records.length, fieldsFound: s.fieldsFound, fieldsMissing: s.fieldsMissing, editable: s.editable };
    }),
  };
}
