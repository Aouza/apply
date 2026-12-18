import { isCivilDate, todayCivil } from './text';
import type { JobRecord } from './types';

/** Prazo, em dias corridos desde a data de envio, para exibir "Sem retorno". */
export const FOLLOWUP_DAYS = 14;

/** Diferença em dias corridos entre duas datas civis (YYYY-MM-DD), sem fuso. */
export function civilDaysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export type FollowUpState =
  | 'not_applicable'  // etapa diferente de Enviada
  | 'archived'        // arquivada manualmente (independe do prazo)
  | 'date_missing'    // sem data de envio válida: o prazo NÃO é calculado
  | 'recent'          // 0 a 13 dias
  | 'no_response';    // 14 dias ou mais, sem arquivamento

export interface FollowUp { state: FollowUpState; days: number | null }

/**
 * Prazo calculado na leitura (nada é gravado diariamente). "Sem retorno" significa apenas tempo decorrido
 * sem atualização registrada; não afirma ausência real de contato. Só vale para a etapa Enviada.
 */
export function followUp(r: JobRecord, today: string = todayCivil()): FollowUp {
  if (r.applicationStage !== 'sent') return { state: 'not_applicable', days: null };
  const valid = !!r.appliedOn && isCivilDate(r.appliedOn);
  const days = valid ? civilDaysBetween(r.appliedOn!, today) : null;
  if (r.archived === true) return { state: 'archived', days: days !== null && days >= 0 ? days : null };
  if (days === null || days < 0) return { state: 'date_missing', days: null }; // ausente ou no futuro
  return { state: days >= FOLLOWUP_DAYS ? 'no_response' : 'recent', days };
}

export const isRecentSent = (r: JobRecord, today?: string) => followUp(r, today).state === 'recent';
export const isNoResponse = (r: JobRecord, today?: string) => followUp(r, today).state === 'no_response';
export const isArchived = (r: JobRecord) => r.archived === true;

export function sentAgoLabel(days: number): string {
  return days === 0 ? 'Enviada hoje' : days === 1 ? 'Enviada há 1 dia' : `Enviada há ${days} dias`;
}
