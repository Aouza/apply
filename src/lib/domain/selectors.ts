import { followUp } from './followup';
import { fold } from './text';
import { QUEUE, REASON, type JobRecord } from './types';

/**
 * Seletores de domínio compartilhados por resumo, listas, filtros e testes.
 * Uma única definição para cada conjunto: contador e lista nunca divergem.
 * Nada aqui usa números históricos fixos; tudo vem dos registros do snapshot.
 */

export type Tri = 'yes' | 'no' | 'unknown';

const q = (r: JobRecord) => fold(r.queue);
const hasReason = (r: JobRecord, ...rs: string[]) => r.pendencyReasons.some((x) => rs.some((y) => fold(y) === fold(x)));

export const isDiscarded = (r: JobRecord) => q(r) === fold(QUEUE.outOfFocus);

const SENT_OR_PROCESS = ['sent', 'contact', 'interview', 'rejected'];

/** Pode ser pendência imediata: vaga aberta/a verificar, não descartada e sem envio/processo. */
export const canBePending = (r: JobRecord) =>
  (r.availability === 'open' || r.availability === 'to_verify') &&
  !isDiscarded(r) && q(r) !== fold(QUEUE.processDone) &&
  !SENT_OR_PROCESS.includes(r.applicationStage);

/** Histórico incerto: etapa "A confirmar" (ou ausente) ou fila "Revisar histórico". Não prova envio nem não-envio. */
export const historyToReview = (r: JobRecord) =>
  r.applicationStage === 'to_confirm' || r.applicationStage === 'unknown' || q(r) === fold(QUEUE.reviewHistory);

export const sendToVerify = (r: JobRecord) => r.applicationStage === 'send_to_confirm';

const knownBlocker = (r: JobRecord) =>
  r.pendencyReasons.length > 0 || r.applicationStage === 'incomplete' || q(r) === fold(QUEUE.completeRegistration);

const notSentStage = (r: JobRecord) => r.applicationStage === 'not_started' || r.applicationStage === 'incomplete';

/** Mapeada, ainda não enviada e sem impedimento registrado. NÃO significa "pronta para candidatar". */
export const notSentUnblocked = (r: JobRecord) =>
  canBePending(r) && !historyToReview(r) && !sendToVerify(r) && notSentStage(r) && !knownBlocker(r);

/** Disjunto de notSentUnblocked: há impedimento registrado antes de qualquer envio conhecido. */
export const blockedNotSent = (r: JobRecord) =>
  canBePending(r) && !historyToReview(r) && !sendToVerify(r) && notSentStage(r) && knownBlocker(r);

/** Enviada: somente etapa "Enviada". Contato/entrevista/não avançou não comprovam envio retroativamente. */
export const isSent = (r: JobRecord) => r.applicationStage === 'sent';

/** Anúncio encerrado. Não apaga envio anterior. */
export const isClosed = (r: JobRecord) => r.availability === 'closed';

/** Acompanhar empresas: encerradas, congeladas e bancos de talentos. */
export const isCompanyWatch = (r: JobRecord) => r.availability === 'closed' || r.availability === 'frozen' || r.availability === 'talent_bank';

export const needsAlison = (r: JobRecord) => canBePending(r) && fold(r.dependsOn) === 'alison';

// ---------- grupos de pendência (um grupo principal por registro) ----------

export type PendingGroup =
  | 'revisar-historico' | 'conferir-envio' | 'captcha-acesso' | 'confirmar-email'
  | 'dados-erro-outro' | 'completar-cadastro' | 'nao-enviadas';

export const PENDING_GROUPS: { id: PendingGroup; label: string; hint: string }[] = [
  { id: 'revisar-historico', label: 'Revisar histórico', hint: 'Histórico incerto: não é prova de envio nem de não-envio.' },
  { id: 'conferir-envio', label: 'Conferir envio', hint: 'Há indício de envio ainda sem confirmação.' },
  { id: 'captcha-acesso', label: 'CAPTCHA / acesso', hint: 'Bloqueada por CAPTCHA ou login.' },
  { id: 'confirmar-email', label: 'Confirmar e-mail', hint: 'Falta confirmar e-mail da plataforma.' },
  { id: 'dados-erro-outro', label: 'Dados, erro ou outro', hint: 'Dados/documentos, erro da plataforma ou outro motivo.' },
  { id: 'completar-cadastro', label: 'Completar cadastro', hint: 'Cadastro iniciado e não concluído.' },
  { id: 'nao-enviadas', label: 'Mapeadas ainda não enviadas', hint: 'Sem impedimento registrado. Não significa pronta para candidatar.' },
];
export const PENDING_GROUP_LABEL = Object.fromEntries(PENDING_GROUPS.map((g) => [g.id, g.label])) as Record<PendingGroup, string>;

/** Precedência: histórico → conferir envio → CAPTCHA/acesso → e-mail → dados/erro/outro → cadastro → não enviadas. */
export function pendingGroup(r: JobRecord): PendingGroup | null {
  if (!canBePending(r)) return null;
  if (historyToReview(r)) return 'revisar-historico';
  if (sendToVerify(r)) return 'conferir-envio';
  if (!notSentStage(r)) return null; // etapa desconhecida para este modelo: não classifica como pendência
  if (hasReason(r, REASON.confirmSend)) return 'conferir-envio';
  if (hasReason(r, REASON.captcha, REASON.login)) return 'captcha-acesso';
  if (hasReason(r, REASON.confirmEmail)) return 'confirmar-email';
  if (hasReason(r, REASON.data, REASON.platformError, REASON.other)) return 'dados-erro-outro';
  if (hasReason(r, REASON.completeRegistration) || r.applicationStage === 'incomplete' || q(r) === fold(QUEUE.completeRegistration)) return 'completar-cadastro';
  return 'nao-enviadas';
}

/** Um bloqueio sem motivo nem detalhe é exibido como "Motivo a detalhar". */
export const reasonToDetail = (r: JobRecord) => knownBlocker(r) && r.pendencyReasons.length === 0 && !r.pendencyDetail;

// ---------- recortes de perfil ----------

export type RecorteId =
  | 'frontend-react-pleno' | 'fullstack-react-pleno' | 'somente-mobile' | 'web-mobile' | 'senior-frontend-mobile'
  | 'frontend' | 'fullstack' | 'mobile' | 'senior';

export type Nivel = 'pleno' | 'pleno-senior' | 'a-confirmar';
export const NIVEIS: { id: Nivel; label: string }[] = [
  { id: 'pleno', label: 'Pleno' },
  { id: 'pleno-senior', label: 'Incluir Pleno/Sênior' },
  { id: 'a-confirmar', label: 'Nível a confirmar' },
];

/** Campos do esquema de que cada recorte depende (para não mostrar zero enganoso quando o campo não existe). */
export type RequiredField = 'areas' | 'seniority' | 'webRole' | 'mobileRole' | 'reactWeb' | 'stack';

export interface Recorte {
  id: RecorteId;
  label: string;
  short: string;
  broad: boolean;
  requires: RequiredField[];
}

export const RECORTES: Recorte[] = [
  { id: 'frontend-react-pleno', label: 'Front-end web · React · Pleno', short: 'Front-end React Pleno', broad: false, requires: ['areas', 'seniority', 'webRole', 'reactWeb'] },
  { id: 'fullstack-react-pleno', label: 'Full Stack · React · Pleno', short: 'Full Stack React Pleno', broad: false, requires: ['areas', 'seniority', 'webRole', 'reactWeb'] },
  { id: 'somente-mobile', label: 'Somente Mobile', short: 'Somente Mobile', broad: false, requires: ['webRole', 'mobileRole'] },
  { id: 'web-mobile', label: 'Web e Mobile', short: 'Web e Mobile', broad: false, requires: ['webRole', 'mobileRole'] },
  { id: 'senior-frontend-mobile', label: 'Front-end / Mobile · Sênior', short: 'Front-end/Mobile Sênior', broad: false, requires: ['areas', 'seniority', 'webRole', 'mobileRole', 'reactWeb', 'stack'] },
  // Recortes amplos históricos (equivalem às antigas abas; não são os cinco perfis).
  { id: 'frontend', label: 'Área Front-end (histórico amplo)', short: 'Front-end (amplo)', broad: true, requires: ['areas'] },
  { id: 'fullstack', label: 'Área Full Stack (histórico amplo)', short: 'Full Stack (amplo)', broad: true, requires: ['areas'] },
  { id: 'mobile', label: 'Área Mobile (histórico amplo)', short: 'Mobile (amplo)', broad: true, requires: ['areas'] },
  { id: 'senior', label: 'Sênior (histórico amplo)', short: 'Sênior (amplo)', broad: true, requires: ['seniority'] },
];
export const PROFILE_RECORTES = RECORTES.filter((r) => !r.broad);
export const RECORTE_BY_ID = Object.fromEntries(RECORTES.map((r) => [r.id, r])) as Record<RecorteId, Recorte>;
export const isRecorteId = (s: string | null | undefined): s is RecorteId => !!s && s in RECORTE_BY_ID;

const UNKNOWN_WORDS = new Set(['', 'a confirmar']);
const and = (...xs: Tri[]): Tri => (xs.includes('no') ? 'no' : xs.includes('unknown') ? 'unknown' : 'yes');
const or = (...xs: Tri[]): Tri => (xs.includes('yes') ? 'yes' : xs.includes('unknown') ? 'unknown' : 'no');
const not = (t: Tri): Tri => (t === 'yes' ? 'no' : t === 'no' ? 'yes' : 'unknown');

/** Valor de seleção: vazio/"A confirmar" => desconhecido; senão pertence ou não ao conjunto. */
function inSet(value: string | null, yes: string[]): Tri {
  const v = fold(value);
  if (UNKNOWN_WORDS.has(v)) return 'unknown';
  return yes.some((y) => fold(y) === v) ? 'yes' : 'no';
}

/** Área: lista vazia ou somente "A confirmar" => desconhecida. */
function hasArea(r: JobRecord, area: string): Tri {
  const real = r.areas.filter((a) => !UNKNOWN_WORDS.has(fold(a)));
  if (real.length === 0) return 'unknown';
  return real.some((a) => fold(a) === fold(area)) ? 'yes' : 'no';
}

const web = (r: JobRecord, ...yes: string[]) => inSet(r.webRole, yes);
const mobile = (r: JobRecord, ...yes: string[]) => inSet(r.mobileRole, yes);
const reactOk = (r: JobRecord) => inSet(r.reactWeb, ['Exigido', 'Alternativa aceita']);

/** React Native comprovado na stack: vazia => desconhecido; cita React Native => sim; senão => não. */
function reactNative(r: JobRecord): Tri {
  const items = r.technologies.filter((t) => !UNKNOWN_WORDS.has(fold(t)));
  if (items.length === 0) return 'unknown';
  return items.some((t) => /react[\s_-]*native/.test(fold(t))) ? 'yes' : 'no';
}

const PLENO = ['Pleno'];
const PLENO_SENIOR = ['Pleno', 'Pleno/Sênior', 'Júnior/Pleno'];
const SENIOR = ['Sênior', 'Especialista', 'Liderança'];

/** Condição de nível padrão do recorte (ignorada quando o chip `nivel` substitui). Sem condição => 'yes'. */
function defaultLevel(r: JobRecord, id: RecorteId): Tri {
  switch (id) {
    case 'frontend-react-pleno': case 'fullstack-react-pleno': return inSet(r.seniority, PLENO);
    case 'senior-frontend-mobile': return inSet(r.seniority, SENIOR);
    default: return 'yes';
  }
}
function levelOverride(r: JobRecord, nivel: Nivel): Tri {
  if (nivel === 'pleno') return inSet(r.seniority, PLENO);
  if (nivel === 'pleno-senior') return inSet(r.seniority, PLENO_SENIOR);
  return fold(r.seniority) === '' || fold(r.seniority) === 'a confirmar' ? 'yes' : 'no';
}

/** Avaliação em três valores: pertence ('yes'), não pertence ('no') ou depende de dado ainda a confirmar ('unknown'). */
export function evalRecorte(r: JobRecord, id: RecorteId, nivel?: Nivel | null): Tri {
  const lvl = nivel ? levelOverride(r, nivel) : defaultLevel(r, id);
  switch (id) {
    case 'frontend-react-pleno':
      return and(hasArea(r, 'Front-end'), not(hasArea(r, 'Full Stack')), lvl, web(r, 'Exigida'), reactOk(r));
    case 'fullstack-react-pleno':
      return and(hasArea(r, 'Full Stack'), lvl, web(r, 'Exigida'), reactOk(r));
    case 'somente-mobile':
      return and(mobile(r, 'Exigida'), web(r, 'Não anunciada'), lvl);
    case 'web-mobile':
      return and(web(r, 'Exigida'), mobile(r, 'Exigida'), lvl);
    case 'senior-frontend-mobile':
      return and(or(hasArea(r, 'Front-end'), hasArea(r, 'Mobile')), not(hasArea(r, 'Full Stack')), lvl, or(and(web(r, 'Exigida'), reactOk(r)), and(mobile(r, 'Exigida'), reactNative(r))));
    case 'frontend': return hasArea(r, 'Front-end') === 'yes' ? 'yes' : 'no';
    case 'fullstack': return hasArea(r, 'Full Stack') === 'yes' ? 'yes' : 'no';
    case 'mobile': return hasArea(r, 'Mobile') === 'yes' ? 'yes' : 'no';
    case 'senior': return inSet(r.seniority, SENIOR) === 'yes' ? 'yes' : 'no';
  }
}
export const inRecorte = (r: JobRecord, id: RecorteId, nivel?: Nivel | null) => evalRecorte(r, id, nivel) === 'yes';
/** Classificação incompleta para este recorte: nada o exclui, mas algum campo do predicado ainda é "A confirmar"/vazio. */
export const incompleteForRecorte = (r: JobRecord, id: RecorteId, nivel?: Nivel | null) => evalRecorte(r, id, nivel) === 'unknown';

// ---------- grupos de /vagas ----------

export type Grupo = 'arquivadas' | 'nao-enviadas' | 'bloqueadas' | 'enviadas' | 'encerradas' | 'todas' | 'confirmar-envio' | 'revisar-historico' | 'classificar' | 'descartadas';
export const GRUPOS: { id: Grupo; label: string }[] = [
  { id: 'nao-enviadas', label: 'Ainda não enviadas' },
  { id: 'bloqueadas', label: 'Bloqueadas' },
  { id: 'enviadas', label: 'Enviadas' },
  { id: 'encerradas', label: 'Encerradas' },
  { id: 'confirmar-envio', label: 'Envio a confirmar' },
  { id: 'revisar-historico', label: 'Histórico a revisar' },
  { id: 'classificar', label: 'Classificação a completar' },
  { id: 'descartadas', label: 'Descartadas' },
  { id: 'arquivadas', label: 'Arquivadas (candidaturas)' },
  { id: 'todas', label: 'Todas (histórico completo)' },
];
export const GRUPO_LABEL = Object.fromEntries(GRUPOS.map((g) => [g.id, g.label])) as Record<Grupo, string>;
export const isGrupo = (s: string | null | undefined): s is Grupo => !!s && s in GRUPO_LABEL;
export const isPendingGroup = (s: string | null | undefined): s is PendingGroup => !!s && PENDING_GROUPS.some((g) => g.id === s);

/** Algum campo de classificação (web, mobile, React web) ainda é "A confirmar"/vazio. */
const anyClassificationUnknown = (r: JobRecord) =>
  UNKNOWN_WORDS.has(fold(r.webRole)) || UNKNOWN_WORDS.has(fold(r.mobileRole)) || UNKNOWN_WORDS.has(fold(r.reactWeb));

export function inGrupo(r: JobRecord, g: Grupo, recorte?: RecorteId | null, nivel?: Nivel | null): boolean {
  switch (g) {
    case 'nao-enviadas': return notSentUnblocked(r);
    case 'bloqueadas': return blockedNotSent(r);
    case 'enviadas': return isSent(r);
    case 'arquivadas': return r.archived === true;
    case 'encerradas': return isClosed(r);
    case 'confirmar-envio': return canBePending(r) && sendToVerify(r);
    case 'revisar-historico': return canBePending(r) && historyToReview(r);
    case 'classificar': return recorte ? incompleteForRecorte(r, recorte, nivel) : anyClassificationUnknown(r);
    case 'descartadas': return isDiscarded(r);
    case 'todas': return true;
  }
}

export interface Selection {
  recorte?: RecorteId | null;
  nivel?: Nivel | null;
  grupo?: Grupo | null;
  /** Grupo principal de pendência (/pendencias). 'bloqueadas' agrupa os grupos de impedimento. */
  pendente?: PendingGroup | 'bloqueadas' | 'todas' | null;
  depende?: string | null;
  /** Recorte de /enviadas: recentes (<14 dias), sem retorno (>=14), arquivadas ou todas. */
  envio?: Envio | null;
  /** Data civil de referência (testes); padrão: hoje. */
  today?: string;
}

export type Envio = 'recentes' | 'sem-retorno' | 'arquivadas' | 'todas';
export const ENVIOS: { id: Envio; label: string }[] = [
  { id: 'recentes', label: 'Enviadas recentes' },
  { id: 'sem-retorno', label: 'Sem retorno' },
  { id: 'arquivadas', label: 'Arquivadas' },
  { id: 'todas', label: 'Todas as enviadas' },
];
export const isEnvio = (s: string | null | undefined): s is Envio => !!s && ENVIOS.some((e) => e.id === s);

function inEnvio(r: JobRecord, envio: Envio, today?: string): boolean {
  if (!isSent(r)) return false;
  switch (envio) {
    case 'recentes': return followUp(r, today).state === 'recent';
    case 'sem-retorno': return followUp(r, today).state === 'no_response';
    case 'arquivadas': return r.archived === true;
    case 'todas': return true;
  }
}

/** Seleção única usada por Home, listas e testes. Aplicada ANTES da paginação. */
export function selectJobs(records: JobRecord[], s: Selection): JobRecord[] {
  return records.filter((r) => {
    if (s.recorte && s.grupo !== 'classificar' && !inRecorte(r, s.recorte, s.nivel)) return false;
    if (s.grupo && !inGrupo(r, s.grupo, s.recorte, s.nivel)) return false;
    if (s.pendente) {
      const g = pendingGroup(r);
      if (!g) return false;
      if (s.pendente === 'bloqueadas') { if (!blockedNotSent(r)) return false; }
      else if (s.pendente !== 'todas' && g !== s.pendente) return false;
    }
    if (s.envio && !inEnvio(r, s.envio, s.today)) return false;
    if (s.depende && fold(r.dependsOn) !== fold(s.depende)) return false;
    return true;
  });
}
