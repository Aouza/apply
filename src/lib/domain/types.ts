export type CollectionKey = 'frontend' | 'fullstack' | 'future' | 'mobile' | 'senior';
export const COLLECTIONS: CollectionKey[] = ['frontend', 'fullstack', 'future', 'mobile', 'senior'];
/** Só Front-end e Full Stack acompanham candidatura (etapa, envio, não reenviar). As demais são mapeamentos. */
export const tracksApplication = (c: CollectionKey) => c === 'frontend' || c === 'fullstack';
/** Rota da aba de cada coleção. */
export const COLLECTION_ROUTE: Record<CollectionKey, string> = { frontend: '/frontend', fullstack: '/fullstack', future: '/future', mobile: '/mobile', senior: '/senior' };
export const COLLECTION_LABEL: Record<CollectionKey, string> = {
  frontend: 'Front-end',
  fullstack: 'Full Stack',
  future: 'Futuras',
  mobile: 'Mobile',
  senior: 'Sênior',
};
export const COLLECTION_NOTION_NAME: Record<CollectionKey, string> = {
  frontend: 'Controle de candidaturas',
  fullstack: 'Full Stack — vagas mapeadas',
  future: 'Mapa de empresas — vagas encerradas e potenciais',
  mobile: 'Mobile React Native — vagas mapeadas',
  senior: 'Sênior — Front-end e Mobile React',
};

export type Availability = 'open' | 'to_verify' | 'frozen' | 'closed' | 'unknown';
export type ApplicationStage =
  | 'unknown' | 'not_sent' | 'incomplete' | 'pending_confirmation' | 'sent'
  | 'existing' | 'contact' | 'interview' | 'rejected';
export type AnalysisStage = 'unknown' | 'mapped' | 'read' | 'evaluated';

/** Nomes das opções no Notion (e rótulos exibidos). 'unknown' não é uma opção gravável. */
export const AVAILABILITY_LABEL: Record<Availability, string> = {
  open: 'Aberta confirmada',
  to_verify: 'A verificar',
  frozen: 'Congelada',
  closed: 'Encerrada',
  unknown: 'Não informada',
};
export const APPLICATION_STAGE_LABEL: Record<ApplicationStage, string> = {
  unknown: 'Não informada',
  not_sent: 'Não enviada',
  incomplete: 'Cadastro incompleto',
  pending_confirmation: 'Confirmação pendente',
  sent: 'Enviada',
  existing: 'Inscrição existente',
  contact: 'Contato recebido',
  interview: 'Entrevista',
  rejected: 'Não avançou',
};
export const ANALYSIS_STAGE_LABEL: Record<AnalysisStage, string> = {
  unknown: 'Não informado',
  mapped: 'Mapeada',
  read: 'Descrição lida',
  evaluated: 'Requisitos avaliados',
};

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
  collection: CollectionKey;
  notionUrl: string;
  strength: 'strong' | 'review';
  reason: string;
}

export type EditKey =
  | 'nextAction' | 'notes' | 'availability' | 'applicationStage' | 'analysisStage'
  | 'priority' | 'legacyStatus' | 'doNotResubmit';

export interface JobRecord {
  pageId: string;
  sourceDataSourceId: string;
  collection: CollectionKey;
  notionUrl: string;
  title: string;
  company: string | null;
  externalIdentifier: string | null;
  applicationUrl: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  profile: string | null;
  inferredProfile: string | null; // "Inferido pelo título" — nunca persistido
  seniority: string | null;
  technologies: string[];
  workMode: string | null;
  contract: string | null;
  availability: Availability;
  availabilityOrigin: string | null;
  applicationStage: ApplicationStage;
  applicationStageOrigin: string | null;
  analysisStage: AnalysisStage;
  opportunityType: string | null;
  priority: string | null;
  discarded: boolean;
  followReason: string | null;
  researchSituation: string | null;
  doNotResubmit: boolean | null;
  nextAction: string | null;
  notes: string | null;
  appliedOn: string | null; // YYYY-MM-DD, data civil
  applicationConfirmation: string | null;
  availabilityVerifiedAt: string | null;
  availabilityEvidenceUrl: string | null;
  lastChecked: string | null;
  operationalUpdatedAt: string | null;
  notionLastEditedAt: string;
  fetchedAt: string;
  rawStatuses: Record<string, string | null>;
  warnings: string[];
  duplicates: DuplicateRef[];
  editableFields: EditKey[];
  editBlocked: Partial<Record<EditKey, string>>;
  /** Campos específicos de algumas tabelas (ex.: Mobile). Só exibição. */
  extras: { label: string; value: string }[];
}
