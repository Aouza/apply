import { pendingGroup, reasonToDetail } from './selectors';
import type { JobRecord } from './types';

export interface PrimaryAction { label: string; /** link externo sugerido (apenas abrir; nunca registra envio) */ externalUrl: string | null }

/** CTA que reflete a ação real do registro. Abrir um link nunca registra candidatura. */
export function primaryAction(r: JobRecord): PrimaryAction {
  const open = r.pendencyUrl ?? r.applicationUrl;
  if (r.applicationStage === 'sent' || r.applicationStage === 'contact' || r.applicationStage === 'interview' || r.applicationStage === 'rejected') return { label: 'Ver candidatura', externalUrl: null };
  const g = pendingGroup(r);
  switch (g) {
    case 'conferir-envio': return { label: 'Conferir envio', externalUrl: open };
    case 'captcha-acesso': return { label: 'Resolver acesso', externalUrl: open };
    case 'confirmar-email': return { label: 'Abrir validação de e-mail', externalUrl: open };
    case 'completar-cadastro': return { label: 'Continuar cadastro', externalUrl: open };
    case 'dados-erro-outro': return { label: 'Ver pendência', externalUrl: open };
    case 'revisar-historico': return { label: 'Conferir histórico', externalUrl: null };
    case 'nao-enviadas': return { label: 'Avaliar vaga', externalUrl: r.applicationUrl };
    default: return { label: 'Ver detalhe', externalUrl: null };
  }
}

/** Texto do motivo para exibição (nunca vazio quando há bloqueio). */
export function pendencySummary(r: JobRecord): string | null {
  if (r.pendencyReasons.length) return r.pendencyReasons.join(' · ');
  return reasonToDetail(r) ? 'Motivo a detalhar' : null;
}

/** Busca rotulada de novas vagas da empresa (não é página oficial de carreiras). */
export function companySearchUrl(company: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${company} vagas carreiras desenvolvedor front-end`)}`;
}
