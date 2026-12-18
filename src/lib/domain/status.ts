import {
  type ApplicationStage, type Availability,
  AVAILABILITY_LABEL, APPLICATION_STAGE_LABEL, codeFromLabel,
} from './types';

export interface RawStatusInput {
  availability: string | null;
  applicationStage: string | null;
  appliedOn: string | null;
}
export interface NormalizedStatus { availability: Availability; applicationStage: ApplicationStage; warnings: string[] }

/**
 * Normalização única (campos novos apenas). Os campos antigos (Status, Nível, Perfil, Disponibilidade,
 * Situação da pesquisa, Motivo para acompanhar) NÃO entram: não prevalecem nem geram "dados divergentes".
 * Campo vazio => 'unknown' (dado ausente; nunca "não enviada").
 */
export function normalizeStatus(i: RawStatusInput): NormalizedStatus {
  const warnings: string[] = [];
  const a = codeFromLabel(AVAILABILITY_LABEL, i.availability);
  if (i.availability && (!a || a === 'unknown')) warnings.push(`Disponibilidade da vaga com valor não reconhecido: "${i.availability}".`);
  const s = codeFromLabel(APPLICATION_STAGE_LABEL, i.applicationStage);
  if (i.applicationStage && (!s || s === 'unknown')) warnings.push(`Etapa da candidatura com valor não reconhecido: "${i.applicationStage}".`);
  const availability: Availability = a && a !== 'unknown' ? a : 'unknown';
  const applicationStage: ApplicationStage = s && s !== 'unknown' ? s : 'unknown';
  if (i.appliedOn && ['unknown', 'not_started', 'to_confirm', 'incomplete'].includes(applicationStage)) {
    warnings.push('Há data de envio, mas a etapa da candidatura não indica envio. Confira o registro.');
  }
  return { availability, applicationStage, warnings };
}
