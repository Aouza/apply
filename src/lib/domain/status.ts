import {
  type AnalysisStage, type ApplicationStage, type Availability,
  AVAILABILITY_LABEL, APPLICATION_STAGE_LABEL, ANALYSIS_STAGE_LABEL, codeFromLabel,
} from './types';

export interface RawStatusInput {
  /** `Disponibilidade` estruturado */
  availability: string | null;
  /** `Etapa da candidatura` estruturada */
  applicationStage: string | null;
  /** `Andamento da análise` estruturado */
  analysisStage: string | null;
  /** `Status` legado */
  legacyStatus: string | null;
  followReason: string | null;
  researchSituation: string | null;
  opportunityType: string | null;
  appliedOn: string | null;
}

export interface NormalizedStatus {
  availability: Availability;
  availabilityOrigin: string | null;
  applicationStage: ApplicationStage;
  applicationStageOrigin: string | null;
  analysisStage: AnalysisStage;
  opportunityType: string | null;
  discarded: boolean;
  warnings: string[];
}

const LEGACY_STAGE: Record<string, ApplicationStage> = {
  'enviada': 'sent',
  'inscricao existente': 'existing',
  'entrevista': 'interview',
  'contato recebido': 'contact',
  'cadastro incompleto': 'incomplete',
  'confirmacao pendente': 'pending_confirmation',
  'nao avancou': 'rejected',
};
const strip = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/**
 * Regra única de status, reutilizada por cards, detalhe, filtros e contadores.
 * Conservadora: campo vazio => "desconhecido"; nunca infere abertura/envio de texto livre.
 */
export function normalizeStatus(i: RawStatusInput): NormalizedStatus {
  const warnings: string[] = [];
  const legacy = i.legacyStatus ? strip(i.legacyStatus) : null;

  // --- Disponibilidade ---
  const structured = codeFromLabel(AVAILABILITY_LABEL, i.availability);
  if (i.availability && (!structured || structured === 'unknown')) {
    warnings.push(`Disponibilidade com valor não reconhecido: "${i.availability}".`);
  }
  const signals: { value: Availability; origin: string }[] = [];
  if (legacy === 'encerrada') signals.push({ value: 'closed', origin: 'Status legado = Encerrada' });
  if (legacy === 'congelada') signals.push({ value: 'frozen', origin: 'Status legado = Congelada' });
  if (strip(i.followReason ?? '') === 'vaga encerrada') signals.push({ value: 'closed', origin: 'Motivo para acompanhar = Vaga encerrada' });
  if (strip(i.researchSituation ?? '') === 'encerrada') signals.push({ value: 'closed', origin: 'Situação da pesquisa = Encerrada' });

  let availability: Availability = 'unknown';
  let availabilityOrigin: string | null = null;
  if (structured && structured !== 'unknown') {
    availability = structured;
    availabilityOrigin = 'Disponibilidade (campo estruturado)';
  } else if (signals.length) {
    const pick = signals.find((s) => s.value === 'closed') ?? signals[0]!;
    availability = pick.value;
    availabilityOrigin = pick.origin;
  } else if (legacy === 'a verificar') {
    availability = 'to_verify';
    availabilityOrigin = 'Status legado = A verificar';
  }
  const conflicting = signals.filter((s) => s.value !== availability);
  if (conflicting.length && (structured === 'open' || structured === 'to_verify' || signals.some((s) => s.value !== signals[0]!.value))) {
    warnings.push(
      `Dados divergentes: disponibilidade "${AVAILABILITY_LABEL[availability]}" (${availabilityOrigin}) × ` +
        conflicting.map((c) => `${AVAILABILITY_LABEL[c.value]} (${c.origin})`).join('; ') + '.',
    );
  }

  // --- Etapa da candidatura ---
  let applicationStage: ApplicationStage = 'unknown';
  let applicationStageOrigin: string | null = null;
  const stageStructured = codeFromLabel(APPLICATION_STAGE_LABEL, i.applicationStage);
  if (i.applicationStage && !stageStructured) warnings.push(`Etapa da candidatura com valor não reconhecido: "${i.applicationStage}".`);
  const stageLegacy = legacy ? LEGACY_STAGE[legacy] ?? null : null;
  if (stageStructured && stageStructured !== 'unknown') {
    applicationStage = stageStructured;
    applicationStageOrigin = 'Etapa da candidatura (campo estruturado)';
    if (stageLegacy && stageLegacy !== stageStructured) {
      warnings.push(`Dados divergentes: etapa "${APPLICATION_STAGE_LABEL[stageStructured]}" (campo estruturado) × "${i.legacyStatus}" (Status legado).`);
    }
  } else if (stageLegacy) {
    applicationStage = stageLegacy;
    applicationStageOrigin = `Status legado = ${i.legacyStatus}`;
  }
  if (i.appliedOn && (applicationStage === 'unknown' || applicationStage === 'not_sent')) {
    warnings.push('Há data de envio, mas a etapa da candidatura não indica envio. Revise o registro.');
  }

  // --- Análise ---
  const analysisCode = codeFromLabel(ANALYSIS_STAGE_LABEL, i.analysisStage);
  const analysisStage: AnalysisStage = analysisCode ?? 'unknown';
  if (i.analysisStage && !analysisCode) warnings.push(`Andamento da análise com valor não reconhecido: "${i.analysisStage}".`);

  // --- Tipo / decisão ---
  let opportunityType = i.opportunityType;
  if (!opportunityType && legacy === 'banco de talentos') opportunityType = 'Banco de talentos';
  const discarded = legacy === 'descartada';

  return { availability, availabilityOrigin, applicationStage, applicationStageOrigin, analysisStage, opportunityType, discarded, warnings };
}
