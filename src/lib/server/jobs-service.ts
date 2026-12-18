import 'server-only';
import { QUEUE, type EditKey, type JobRecord } from '../domain/types';
import { followUp } from '../domain/followup';
import { resolveTransitions, TransitionError } from '../domain/transitions';
import { detectDuplicates } from '../domain/dedup';
import { isCivilDate, todayCivil, fold } from '../domain/text';
import { EDIT_TARGET, pageToJob, editSupport, NOT_CONFIGURED } from '../notion/adapter';
import { buildFieldMap, missingClassification, missingFields, type FieldMap } from '../notion/fields';
import { getProp, readCheckbox, readMulti, readText } from '../notion/props';
import { createDemoProvider, DEMO_DATA_SOURCE_ID } from '../notion/demo-provider';
import { createRealProvider } from '../notion/real-provider';
import { classifyError, type ClassifiedError } from '../notion/resilience';
import { computePlan, type PlanAction } from '../notion/schema-plan';
import type { DataSourceSchema, NotionPage, NotionProvider } from '../notion/types';
import { buildUpdateProperties, encode, WriteMappingError, type PatchChanges } from '../notion/write-mapping';
import { isPageInSource, isUuid, type AllowedSource } from './authorization';
import { loadBlocks } from './blocks';
import { dataProblems, isDemo, notionToken, notionVersion, sourceConfig } from './config';
import { ApiError } from './errors';

export const TTL_MS = 60_000;
const PARTIAL_TTL_MS = 10_000;
const MIN_SYNC_INTERVAL_MS = 10_000;

export interface SourceState {
  dataSourceId: string | null;
  status: 'ok' | 'stale' | 'error' | 'unconfigured';
  records: JobRecord[];
  fetchedAt: string | null;
  error: { kind: string; message: string; retryAfterMs?: number } | null;
  schemaTitle: string | null;
  fieldsFound: string[];
  fieldsMissing: string[];
  /** Campos de classificação ausentes do esquema (os cartões mostram "—", nunca zero). */
  classificationMissing: string[];
  schemaPlan: PlanAction[];
  editable: Record<string, boolean>;
}
export interface Snapshot {
  mode: 'real' | 'demo';
  source: SourceState;
  /** Registros do snapshot (vazio quando a fonte falhou e não há leitura anterior). */
  records: JobRecord[];
  /** true só quando há dados utilizáveis (status ok ou stale). */
  available: boolean;
  fetchedAt: string;
  complete: boolean;
  uniqueEstimate: number;
  uniqueUncertain: boolean;
  duplicateGroups: number;
}

interface Good { schema: DataSourceSchema; map: FieldMap; pages: NotionPage[]; fetchedAt: string }
interface Store {
  provider: NotionProvider | null;
  good: Good | null;
  snapshot: Snapshot | null;
  snapshotAt: number;
  ttl: number;
  inflight: Promise<Snapshot> | null;
  lastForceAt: number;
}
const g = globalThis as unknown as { __painel?: Store };
const store = (): Store => (g.__painel ??= { provider: null, good: null, snapshot: null, snapshotAt: 0, ttl: TTL_MS, inflight: null, lastForceAt: 0 });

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
export function __setProviderForTests(p: NotionProvider | null) { const s = store(); s.provider = p; s.good = null; s.snapshot = null; s.snapshotAt = 0; s.inflight = null; s.lastForceAt = 0; }

function allowedSource(): AllowedSource | null {
  if (isDemo()) return { dataSourceId: DEMO_DATA_SOURCE_ID, databaseId: null };
  const c = sourceConfig();
  return c.dataSourceId ? { dataSourceId: c.dataSourceId, databaseId: c.databaseId } : null;
}

const EDIT_KEYS = Object.keys(EDIT_TARGET) as EditKey[];

function toState(dsId: string | null, good: Good | null, status: SourceState['status'], err: ClassifiedError | null, records: JobRecord[]): SourceState {
  const sup = good ? editSupport(good.map) : null;
  return {
    dataSourceId: dsId, status, records,
    fetchedAt: good?.fetchedAt ?? null,
    error: err ? { kind: err.kind, message: userMessage(err), retryAfterMs: err.retryAfterMs } : null,
    schemaTitle: good?.schema.title ?? null,
    fieldsFound: good ? Object.values(good.map).map((f) => f!.name) : [],
    fieldsMissing: good ? missingFields(good.map) : [],
    classificationMissing: good ? missingClassification(good.map) : [],
    schemaPlan: good ? computePlan(good.schema) : [],
    editable: sup ? Object.fromEntries(EDIT_KEYS.map((k) => [k, sup.editable.includes(k)])) : {},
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

async function loadSource(provider: NotionProvider, dsId: string): Promise<Good> {
  const schema = await provider.retrieveSchema(dsId);
  const pages = await provider.queryAll(dsId); // lança se qualquer página falhar => nunca parcial
  return { schema, map: buildFieldMap(schema), pages, fetchedAt: new Date().toISOString() };
}

async function buildSnapshot(): Promise<Snapshot> {
  const s = store();
  const provider = getProvider();
  const cfg = allowedSource();
  if (!cfg) throw new ApiError(503, 'NOT_CONFIGURED', 'Integração Notion não configurada.', { problems: dataProblems() });
  let status: SourceState['status'] = 'ok';
  let err: ClassifiedError | null = null;
  try {
    s.good = await loadSource(provider, cfg.dataSourceId);
  } catch (e) {
    err = classifyError(e);
    // Falha nunca apaga um snapshot completo anterior; ele é mantido como "stale".
    status = s.good ? 'stale' : 'error';
  }
  const fetchedAt = new Date().toISOString();
  const good = s.good;
  const raw = good ? good.pages.map((p) => pageToJob(p, cfg.dataSourceId, good.map, good.fetchedAt)) : [];
  const dd = detectDuplicates(raw);
  const source = toState(cfg.dataSourceId, good, status, err, dd.records);
  return {
    mode: provider.mode, source, records: dd.records, available: status !== 'error', fetchedAt,
    complete: status === 'ok', uniqueEstimate: dd.uniqueEstimate, uniqueUncertain: dd.uncertain || status !== 'ok', duplicateGroups: dd.groups.length,
  };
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

// ---------- detalhe ----------

async function resolvePage(pageId: string): Promise<{ page: NotionPage; dsId: string; map: FieldMap }> {
  if (!isUuid(pageId)) throw new ApiError(400, 'INVALID_ID', 'Identificador de página inválido.');
  const provider = getProvider();
  const src = allowedSource();
  let page: NotionPage;
  try { page = await provider.retrievePage(pageId); } catch (e) { throw mapErr(e); }
  // Mesma resposta para "não existe" e "fora da fonte": não revela páginas arbitrárias.
  if (!src || !isPageInSource(page, src)) throw new ApiError(404, 'NOT_FOUND', 'Registro não encontrado na fonte permitida.');
  const s = store();
  let good = s.good;
  if (!good) {
    try { const schema = await provider.retrieveSchema(src.dataSourceId); good = { schema, map: buildFieldMap(schema), pages: [], fetchedAt: new Date().toISOString() }; }
    catch (e) { throw mapErr(e); }
  }
  return { page, dsId: src.dataSourceId, map: good.map };
}

export function mapErr(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof WriteMappingError) return new ApiError(e.code === 'FIELD_NOT_CONFIGURED' ? 422 : 400, e.code, e.message, { field: e.field });
  const c = classifyError(e);
  const status = c.kind === 'rate_limited' ? 429 : c.kind === 'unauthorized' ? 502 : c.kind === 'forbidden' ? 403 : c.kind === 'not_found' ? 404 : c.kind === 'validation' ? 400 : 502;
  return new ApiError(status, c.kind.toUpperCase(), userMessage(c), { retryAfterMs: c.retryAfterMs });
}

function toRecord(page: NotionPage, dsId: string, map: FieldMap, snap: Snapshot | null): JobRecord {
  const rec = pageToJob(page, dsId, map, new Date().toISOString());
  const fromSnap = snap?.records.find((r) => r.pageId === page.id);
  return { ...rec, duplicates: fromSnap?.duplicates ?? [] };
}

export async function getJobDetail(pageId: string) {
  const { page, dsId, map } = await resolvePage(pageId);
  const snap = store().snapshot;
  const record = toRecord(page, dsId, map, snap);
  let body: Awaited<ReturnType<typeof loadBlocks>> | null = null;
  let bodyError: string | null = null;
  try { body = await loadBlocks(getProvider(), page.id); } catch (e) { bodyError = userMessage(classifyError(e)); }
  const options = Object.fromEntries(EDIT_KEYS.map((k) => [k, map[EDIT_TARGET[k]]?.options ?? []]));
  return { record, body: body?.blocks ?? null, bodyPartial: body?.partial ?? false, bodyError, options, capabilities: { registerApplication: registerCapability(map) } };
}

export function registerCapability(map: FieldMap): { ok: boolean; reason?: string } {
  const hasSent = !!map.applicationStage?.options.some((o) => fold(o) === 'enviada');
  const missing = [!map.appliedOn && 'Data de envio', !map.applicationConfirmation && 'Confirmação da candidatura', !hasSent && 'Etapa da candidatura (opção Enviada)'].filter(Boolean);
  return missing.length ? { ok: false, reason: `${NOT_CONFIGURED}: ${missing.join(', ')}.` } : { ok: true };
}

// ---------- escrita ----------

const norm = (v: unknown) => (v == null || v === '' ? null : String(v).trim().toLowerCase());

function currentValue(page: NotionPage, map: FieldMap, key: EditKey): unknown {
  const f = map[EDIT_TARGET[key]];
  if (!f) return undefined;
  const p = getProp(page, f);
  if (key === 'doNotResubmit') return readCheckbox(p);
  if (key === 'pendencyReasons') return readMulti(p);
  return readText(p);
}
const sameSet = (a: unknown, b: unknown) => {
  const f = (x: unknown) => (Array.isArray(x) ? x : []).map((v) => fold(String(v))).sort().join('|');
  return f(a) === f(b);
};
function matches(page: NotionPage, map: FieldMap, changes: Partial<Record<EditKey, unknown>>): boolean {
  return Object.entries(changes).every(([k, v]) => {
    const cur = currentValue(page, map, k as EditKey);
    if (Array.isArray(v)) return sameSet(cur, v);
    return typeof v === 'boolean' ? cur === v : norm(cur) === norm(v);
  });
}

async function writeAndConfirm(pageId: string, dsId: string, map: FieldMap, properties: Record<string, unknown>, expectation: (p: NotionPage) => boolean) {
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
  return { record: toRecord(confirmed, dsId, map, store().snapshot), reconciled, page: confirmed };
}

function conflict(page: NotionPage, dsId: string, map: FieldMap): ApiError {
  return new ApiError(409, 'EDIT_CONFLICT', 'O registro foi alterado no Notion depois que você abriu o formulário. Seu rascunho foi preservado; compare e recarregue.', { current: toRecord(page, dsId, map, store().snapshot) });
}

export async function patchJob(pageId: string, expectedLastEditedTime: string, changes: PatchChanges) {
  const { page, dsId, map } = await resolvePage(pageId);
  if (page.last_edited_time !== expectedLastEditedTime) throw conflict(page, dsId, map);
  const support = editSupport(map);
  const touched: Partial<Record<EditKey, unknown>> = {};
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    const key = k as EditKey;
    if (!support.editable.includes(key)) {
      throw new ApiError(422, 'FIELD_NOT_CONFIGURED', `${support.blocked[key] ?? NOT_CONFIGURED} (${k}).`, { field: k });
    }
    if (!matches(page, map, { [key]: v })) touched[key] = v; // só campos realmente alterados
  }
  if (Object.keys(touched).length === 0) return { record: toRecord(page, dsId, map, store().snapshot), reconciled: false, unchanged: true };
  let notes: string[] = [];
  const asked = { ...touched };
  try {
    const cur = toRecord(page, dsId, map, null);
    const t = resolveTransitions(cur, asked, map.queue?.options ?? []);
    if (t.derived.queue !== undefined) touched.queue = t.derived.queue;
    notes = t.notes;
  } catch (e) {
    if (e instanceof TransitionError) throw new ApiError(422, 'INVALID_TRANSITION', e.message, { field: e.field });
    throw e;
  }
  let properties: Record<string, unknown>;
  try { properties = buildUpdateProperties(map, touched); } catch (e) { throw mapErr(e); }
  const r = await writeAndConfirm(pageId, dsId, map, properties, (p) => matches(p, map, touched));
  return { record: r.record, reconciled: r.reconciled, unchanged: false, notes };
}

export interface RegisterInput {
  expectedLastEditedTime: string; appliedOn: string; confirmed: boolean; confirmationNote: string;
  correctExisting?: boolean; acknowledgeDoNotResubmit?: boolean;
}

const hasOption = (f: { options: string[] } | undefined, name: string) => !!f?.options.some((o) => fold(o) === fold(name));
const optionName = (f: { options: string[] }, name: string) => f.options.find((o) => fold(o) === fold(name))!;

/**
 * Registra envio com evidência, de forma coerente: etapa, data, confirmação, proteção "Não reenviar",
 * fila e (se ainda incerta) disponibilidade. Não duplica páginas; só atualiza o mesmo registro.
 */
export async function registerApplication(pageId: string, input: RegisterInput) {
  if (input.confirmed !== true) throw new ApiError(400, 'CONFIRMATION_REQUIRED', 'Confirme explicitamente que a inscrição foi concluída fora do app.');
  if (!isCivilDate(input.appliedOn)) throw new ApiError(400, 'INVALID_DATE', 'Data de envio inválida.');
  if (!input.confirmationNote.trim()) throw new ApiError(400, 'NOTE_REQUIRED', 'Informe como o envio foi confirmado.');

  const { page, dsId, map } = await resolvePage(pageId);
  if (page.last_edited_time !== input.expectedLastEditedTime) throw conflict(page, dsId, map);

  const rec = toRecord(page, dsId, map, null);
  const hasPrior = !!rec.appliedOn || ['sent', 'contact', 'interview', 'rejected'].includes(rec.applicationStage);
  if (hasPrior && !input.correctExisting) {
    throw new ApiError(409, 'ALREADY_APPLIED', 'Já existe envio registrado. Para evitar uma segunda candidatura acidental, só é possível corrigir o registro existente de forma explícita.', { appliedOn: rec.appliedOn, stage: rec.applicationStage });
  }
  if (rec.doNotResubmit === true && !hasPrior && !input.acknowledgeDoNotResubmit) {
    throw new ApiError(409, 'DO_NOT_RESUBMIT', 'Este registro tem a proteção "Não reenviar". Revise a proteção antes de registrar outro envio.');
  }
  if (rec.doNotResubmit === true && hasPrior && !input.correctExisting) {
    throw new ApiError(409, 'DO_NOT_RESUBMIT', 'Registro protegido por "Não reenviar".');
  }

  const cap = registerCapability(map);
  if (!cap.ok) throw new ApiError(422, 'FIELD_NOT_CONFIGURED', cap.reason ?? NOT_CONFIGURED);

  const date = input.appliedOn;
  const note = input.confirmationNote.trim().slice(0, 2000);
  const stageField = map.applicationStage!;
  const properties: Record<string, unknown> = {
    [map.appliedOn!.name]: { date: { start: date } },
    [map.applicationConfirmation!.name]: { rich_text: [{ type: 'text', text: { content: note } }] },
    [stageField.name]: { select: { name: optionName(stageField, 'Enviada') } },
  };
  const put = (key: Parameters<typeof encode>[0]['key'], value: unknown) => { const f = map[key]; if (f) properties[f.name] = encode(f, value, key); };
  // Proteção contra novo envio acidental e data operacional.
  if (map.doNotResubmit && rec.doNotResubmit !== true) put('doNotResubmit', true);
  put('operationalUpdatedAt', todayCivil());
  if (!hasPrior) {
    // Fila coerente com o novo estado, sem reabrir fila de registro encerrado/descartado.
    const q = fold(rec.queue);
    if (map.queue && hasOption(map.queue, QUEUE.followApplication) && ![fold(QUEUE.closed), fold(QUEUE.outOfFocus), fold(QUEUE.processDone)].includes(q)) {
      put('queue', optionName(map.queue, QUEUE.followApplication));
    }
    // Confirmar candidatura NÃO confirma que o anúncio está aberto: disponibilidade e 'Verificada em' ficam intactas.
  }
  const expectation = (p: NotionPage) => {
    const d = getProp(p, map.appliedOn);
    return (d?.date as { start?: string } | null)?.start?.slice(0, 10) === date
      && norm(readText(getProp(p, map.applicationConfirmation))) === norm(note)
      && fold(readText(getProp(p, map.applicationStage))) === 'enviada';
  };
  const r = await writeAndConfirm(pageId, dsId, map, properties, expectation);
  return { record: r.record, reconciled: r.reconciled };
}

// ---------- arquivamento manual ----------

export type ArchiveAction = 'archive' | 'reactivate';

/**
 * Arquivar/reativar candidatura enviada. Grava SOMENTE "Arquivada" e "Arquivada em": etapa, disponibilidade, fila,
 * "Não reenviar", data e evidência do envio ficam intactos. O prazo (14 dias) é calculado na leitura.
 */
export async function archiveJob(pageId: string, expectedLastEditedTime: string, action: ArchiveAction, today: string = todayCivil()) {
  const { page, dsId, map } = await resolvePage(pageId);
  if (page.last_edited_time !== expectedLastEditedTime) throw conflict(page, dsId, map);
  if (!map.archived || !map.archivedAt) {
    throw new ApiError(422, 'FIELD_NOT_CONFIGURED', `${NOT_CONFIGURED}: Arquivada, Arquivada em. Veja docs/ARQUIVAMENTO.md.`, { field: 'archived' });
  }
  const rec = toRecord(page, dsId, map, null);
  const fu = followUp(rec, today);
  const properties: Record<string, unknown> = {};
  if (action === 'archive') {
    if (rec.archived === true) throw new ApiError(409, 'ALREADY_ARCHIVED', 'Esta candidatura já está arquivada.');
    if (fu.state === 'date_missing') throw new ApiError(422, 'NOT_ELIGIBLE', 'Data de envio a confirmar: não é possível calcular o prazo de 14 dias.');
    if (fu.state !== 'no_response') throw new ApiError(422, 'NOT_ELIGIBLE', 'Só é possível arquivar candidatura em etapa Enviada com 14 dias ou mais desde a data de envio.');
    properties[map.archived.name] = encode(map.archived, true, 'archived');
    properties[map.archivedAt.name] = { date: { start: today } };
  } else {
    if (rec.archived !== true) throw new ApiError(409, 'NOT_ARCHIVED', 'Esta candidatura não está arquivada.');
    properties[map.archived.name] = encode(map.archived, false, 'archived');
    properties[map.archivedAt.name] = { date: null };
  }
  const want = action === 'archive';
  const r = await writeAndConfirm(pageId, dsId, map, properties, (p) => readCheckbox(getProp(p, map.archived)) === want);
  return { record: r.record, reconciled: r.reconciled };
}

// ---------- diagnóstico ----------

export async function diagnostics() {
  const snap = await getSnapshot();
  const s = snap.source;
  return {
    mode: snap.mode,
    fetchedAt: snap.fetchedAt,
    complete: snap.complete,
    source: {
      status: s.status, dataSourceId: s.dataSourceId, schemaTitle: s.schemaTitle, fetchedAt: s.fetchedAt, error: s.error,
      recordCount: s.status === 'error' || s.status === 'unconfigured' ? null : s.records.length,
      fieldsFound: s.fieldsFound, fieldsMissing: s.fieldsMissing, classificationMissing: s.classificationMissing,
      schemaPlan: s.schemaPlan, editable: s.editable,
    },
  };
}
