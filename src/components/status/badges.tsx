import { AlertTriangle, Archive, Ban, CheckCircle2, CircleHelp, Clock, FileEdit, Hourglass, MessageSquare, Mic, Send, Snowflake, Star, XCircle, type LucideIcon } from 'lucide-react';
import { AVAILABILITY_LABEL, APPLICATION_STAGE_LABEL, type ApplicationStage, type Availability } from '@/lib/domain/types';

export function Badge({ icon: Icon, children, tone, title }: { icon?: LucideIcon; children: React.ReactNode; tone: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-normal ${tone}`}>
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
      <span>{children}</span>
    </span>
  );
}

const AV: Record<Availability, { icon: LucideIcon; tone: string }> = {
  open: { icon: CheckCircle2, tone: 'bg-green-50 text-green-900 border-green-300' },
  to_verify: { icon: Clock, tone: 'bg-amber-50 text-amber-900 border-amber-300' },
  frozen: { icon: Snowflake, tone: 'bg-violet-50 text-violet-900 border-violet-300' },
  closed: { icon: XCircle, tone: 'bg-slate-100 text-slate-700 border-slate-300' },
  talent_bank: { icon: Star, tone: 'bg-teal-50 text-teal-900 border-teal-300' },
  unknown: { icon: CircleHelp, tone: 'bg-white text-slate-600 border-dashed border-slate-400' },
};
export function AvailabilityBadge({ value }: { value: Availability }) {
  const a = AV[value];
  return <Badge icon={a.icon} tone={a.tone}>{value === 'unknown' ? 'Disponibilidade: não informada' : AVAILABILITY_LABEL[value]}</Badge>;
}

const ST: Record<ApplicationStage, { icon: LucideIcon; tone: string }> = {
  unknown: { icon: CircleHelp, tone: 'bg-white text-slate-600 border-dashed border-slate-400' },
  to_confirm: { icon: CircleHelp, tone: 'bg-rose-50 text-rose-900 border-rose-300' },
  not_started: { icon: Ban, tone: 'bg-slate-50 text-slate-700 border-slate-300' },
  incomplete: { icon: FileEdit, tone: 'bg-orange-50 text-orange-900 border-orange-300' },
  send_to_confirm: { icon: Hourglass, tone: 'bg-orange-50 text-orange-900 border-orange-300' },
  sent: { icon: Send, tone: 'bg-indigo-50 text-indigo-900 border-indigo-300' },
  contact: { icon: MessageSquare, tone: 'bg-sky-50 text-sky-900 border-sky-300' },
  interview: { icon: Mic, tone: 'bg-blue-100 text-blue-900 border-blue-400' },
  rejected: { icon: Archive, tone: 'bg-slate-100 text-slate-700 border-slate-300' },
};
export function StageBadge({ value }: { value: ApplicationStage }) {
  const s = ST[value];
  const text = value === 'unknown' ? 'Etapa: não informada' : value === 'to_confirm' ? 'Histórico a confirmar' : APPLICATION_STAGE_LABEL[value];
  return <Badge icon={s.icon} tone={s.tone}>{text}</Badge>;
}

export function WarningBadge({ children }: { children: React.ReactNode }) {
  return <Badge icon={AlertTriangle} tone="bg-red-50 text-red-900 border-red-300">{children}</Badge>;
}
