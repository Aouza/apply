import { fold } from './text';
import { APPLICATION_STAGE_LABEL, AVAILABILITY_LABEL, QUEUE, type ApplicationStage, type Availability, type JobRecord } from './types';

export class TransitionError extends Error {
  constructor(message: string, readonly field: string) { super(message); this.name = 'TransitionError'; }
}

const SENT_LIKE: ApplicationStage[] = ['sent', 'contact', 'interview', 'rejected'];
const PRE_SEND: ApplicationStage[] = ['unknown', 'to_confirm', 'not_started', 'incomplete', 'send_to_confirm'];
const code = <T extends string>(table: Record<T, string>, label: unknown): T | null => {
  if (label == null || label === '') return null;
  const f = fold(String(label));
  return ((Object.keys(table) as T[]).find((k) => fold(table[k]) === f) ?? null);
};

export interface TransitionInput {
  availability?: unknown; applicationStage?: unknown; queue?: unknown; doNotResubmit?: unknown;
}
export interface TransitionResult {
  /** Alterações adicionais derivadas (somente chaves que o usuário não definiu). */
  derived: { queue?: string };
  notes: string[];
}

/**
 * Mantém etapa, disponibilidade e fila coerentes numa edição. Nunca toca em "Verificada em", data de envio,
 * evidência nem apaga histórico; "Não reenviar" não pode ser desligado quando há histórico de envio.
 */
export function resolveTransitions(cur: JobRecord, ch: TransitionInput, queueOptions: string[]): TransitionResult {
  const hasQ = (q: string) => queueOptions.some((o) => fold(o) === fold(q));
  const qName = (q: string) => queueOptions.find((o) => fold(o) === fold(q))!;
  const notes: string[] = [];
  const history = !!cur.appliedOn || SENT_LIKE.includes(cur.applicationStage);

  const stageTouched = 'applicationStage' in ch && ch.applicationStage !== undefined;
  const availTouched = 'availability' in ch && ch.availability !== undefined;
  const queueTouched = 'queue' in ch && ch.queue !== undefined;

  let stage: ApplicationStage = cur.applicationStage;
  if (stageTouched) {
    const next = code(APPLICATION_STAGE_LABEL, ch.applicationStage);
    if (next === null) {
      if (history) throw new TransitionError('Não é possível limpar a etapa de uma candidatura com envio registrado.', 'applicationStage');
      stage = 'unknown';
    } else {
      stage = next;
      if (next === 'sent' && cur.applicationStage !== 'sent') {
        throw new TransitionError('Para marcar como Enviada use "Registrar envio" (exige evidência).', 'applicationStage');
      }
      if (PRE_SEND.includes(next) && history) {
        throw new TransitionError('A candidatura já foi enviada: a etapa não pode voltar para antes do envio. Para corrigir o envio use "Registrar envio".', 'applicationStage');
      }
    }
  }
  let avail: Availability = cur.availability;
  if (availTouched) avail = code(AVAILABILITY_LABEL, ch.availability) ?? 'unknown';
  const sentLike = SENT_LIKE.includes(stage);

  if ('doNotResubmit' in ch && ch.doNotResubmit === false && (history || sentLike)) {
    throw new TransitionError('"Não reenviar" não pode ser desligado enquanto houver envio registrado.', 'doNotResubmit');
  }

  // Fila explícita: validar. Fila derivada: só se o usuário não a definiu.
  const q = queueTouched ? (ch.queue ? String(ch.queue) : null) : cur.queue;
  const qf = fold(q);
  if (queueTouched && q) {
    if (qf === fold(QUEUE.closed) && avail !== 'closed') throw new TransitionError('A fila "Encerrada" exige disponibilidade Encerrada.', 'queue');
    if (sentLike && [QUEUE.ready, QUEUE.evaluate, QUEUE.completeRegistration, QUEUE.confirmSend].some((x) => fold(x) === qf)) {
      throw new TransitionError(`A fila "${q}" não vale para candidatura já enviada.`, 'queue');
    }
    if (PRE_SEND.includes(stage) && qf === fold(QUEUE.followApplication)) throw new TransitionError('"Acompanhar candidatura" exige candidatura enviada.', 'queue');
  }

  const derived: TransitionResult['derived'] = {};
  if (!queueTouched && (stageTouched || availTouched)) {
    let want: string | null = null;
    const outOfFocus = qf === fold(QUEUE.outOfFocus);
    if (stageTouched && stage === 'rejected') want = QUEUE.processDone;
    else if (stageTouched && (stage === 'contact' || stage === 'interview') && !outOfFocus) want = QUEUE.followApplication;
    else if (!sentLike && stageTouched && stage === 'incomplete') want = QUEUE.completeRegistration;
    else if (!sentLike && stageTouched && stage === 'send_to_confirm') want = QUEUE.confirmSend;
    else if (!sentLike && availTouched && avail === 'closed') want = QUEUE.closed;
    else if (!sentLike && availTouched && (avail === 'frozen' || avail === 'talent_bank') && !outOfFocus) want = QUEUE.followCompany;
    else if (!sentLike && availTouched && cur.availability === 'closed' && avail !== 'closed' && qf === fold(QUEUE.closed)) {
      want = stage === 'unknown' || stage === 'to_confirm' ? QUEUE.reviewHistory : QUEUE.evaluate;
    } else if (sentLike && qf === fold(QUEUE.closed) && avail !== 'closed') {
      want = QUEUE.followApplication; // fila "Encerrada" deixaria de valer
    }
    if (want && fold(want) !== qf && hasQ(want)) { derived.queue = qName(want); notes.push(`Fila ajustada para "${derived.queue}".`); }
  }
  return { derived, notes };
}
