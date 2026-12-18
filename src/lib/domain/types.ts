/**
 * Modelo de domínio da base central única ("Vagas — base central").
 * Sem SDK do Notion. Valores desconhecidos nunca viram "ausência" ou zero.
 */

export type Availability = 'open' | 'to_verify' | 'frozen' | 'closed' | 'talent_bank' | 'unknown';
export type ApplicationStage =
  | 'unknown'            // campo vazio: dado ausente
  | 'to_confirm'         // "A confirmar": histórico incerto
  | 'not_started'        // "Não iniciada"
  | 'incomplete'         // "Cadastro incompleto"
  | 'send_to_confirm'    // "Envio a confirmar"
  | 'sent'               // "Enviada"
  | 'contact'            // "Contato recebido"
  | 'interview'          // "Entrevista"
  | 'rejected';          // "Não avançou"

/** Nomes exatos das opções no Notion (também usados como rótulos). 'unknown' não é gravável. */
export const AVAILABILITY_LABEL: Record<Availability, string> = {
  open: 'Aberta confirmada',
  to_verify: 'A verificar',
  frozen: 'Congelada',
  closed: 'Encerrada',
  talent_bank: 'Banco de talentos',
  unknown: 'Não informada',
};
export const APPLICATION_STAGE_LABEL: Record<ApplicationStage, string> = {
  unknown: 'Não informada',
  to_confirm: 'A confirmar',
  not_started: 'Não iniciada',
  incomplete: 'Cadastro incompleto',
  send_to_confirm: 'Envio a confirmar',
  sent: 'Enviada',
  contact: 'Contato recebido',
  interview: 'Entrevista',
  rejected: 'Não avançou',
};

/** Opções conhecidas de "Fila de trabalho". */
export const QUEUE = {
  evaluate: 'Avaliar vaga',
  ready: 'Pronta para candidatar',
  completeRegistration: 'Completar cadastro',
  confirmSend: 'Confirmar envio',
  followApplication: 'Acompanhar candidatura',
  followCompany: 'Acompanhar empresa',
  closed: 'Encerrada',
  outOfFocus: 'Fora do foco',
  reviewHistory: 'Revisar histórico',
  processDone: 'Processo finalizado',
} as const;

/** Opções de "Motivos de pendência". */
export const REASON = {
  completeRegistration: 'Completar cadastro',
  confirmEmail: 'Confirmar e-mail',
  captcha: 'CAPTCHA',
  login: 'Login/acesso',
  data: 'Dados/documentos',
  platformError: 'Erro da plataforma',
  confirmSend: 'Confirmar envio',
  other: 'Outro',
} as const;

export function codeFromLabel<T extends string>(table: Record<T, string>, label: string | null | undefined): T | null {
  if (!label) return null;
  const l = label.trim().toLowerCase();
  for (const k of Object.keys(table) as T[]) if (table[k].toLowerCase() === l) return k;
  return null;
}

export interface DuplicateRef {
  pageId: string;
  title: string;
  company: string | null;
  notionUrl: string;
  strength: 'strong' | 'review';
  reason: string;
}

export type EditKey =
  | 'nextAction' | 'notes' | 'availability' | 'applicationStage' | 'queue'
  | 'dependsOn' | 'pendencyDetail' | 'pendencyReasons' | 'doNotResubmit';

export interface JobRecord {
  pageId: string;
  sourceDataSourceId: string;
  notionUrl: string;
  title: string;
  company: string | null;
  externalIdentifier: string | null;
  applicationUrl: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  /** Área (multi-seleção): Front-end, Full Stack, Mobile, A confirmar. */
  areas: string[];
  seniority: string | null;
  technologies: string[];
  workMode: string | null;
  contract: string | null;
  availability: Availability;
  applicationStage: ApplicationStage;
  /** Fila de trabalho (rótulo do Notion). */
  queue: string | null;
  origin: string | null;
  organizedReason: string | null;
  organizedAt: string | null;
  pendencyReasons: string[];
  dependsOn: string | null;
  pendencyDetail: string | null;
  pendencyUrl: string | null;
  /** Classificações independentes (rótulos do Notion; null = campo vazio ou ausente). */
  webRole: string | null;
  mobileRole: string | null;
  reactWeb: string | null;
  backendRequired: boolean | null;
  alsoWeb: string | null;
  restrictions: string | null;
  doNotResubmit: boolean | null;
  /** Arquivamento manual (independente de etapa e disponibilidade). null = campo ausente no esquema. */
  archived: boolean | null;
  archivedAt: string | null;
  nextAction: string | null;
  notes: string | null;
  appliedOn: string | null;
  applicationConfirmation: string | null;
  availabilityVerifiedAt: string | null;
  availabilityEvidenceUrl: string | null;
  lastChecked: string | null;
  operationalUpdatedAt: string | null;
  notionLastEditedAt: string;
  fetchedAt: string;
  /** Campos antigos: só histórico/exibição. Nunca prevalecem sobre os campos normalizados. */
  legacy: Record<string, string | null>;
  warnings: string[];
  duplicates: DuplicateRef[];
  editableFields: EditKey[];
  editBlocked: Partial<Record<EditKey, string>>;
}
