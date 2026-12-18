import 'server-only';
import type { CollectionKey } from '../domain/types';

export interface SourceConfig { collection: CollectionKey; dataSourceId: string | null; databaseId: string | null }

const e = (k: string) => (process.env[k] ?? '').trim() || null;

const OPTIONAL = ['mobile', 'senior'];
export const isDemo = () => e('DEMO_MODE') === 'true';
/** Atalho de login só em desenvolvimento: nunca em produção. */
export const demoAuthBypass = () => isDemo() && process.env.NODE_ENV !== 'production';

export function sourceConfigs(): SourceConfig[] {
  return [
    { collection: 'frontend', dataSourceId: e('NOTION_FRONTEND_DATA_SOURCE_ID'), databaseId: e('NOTION_FRONTEND_DATABASE_ID') },
    { collection: 'fullstack', dataSourceId: e('NOTION_FULLSTACK_DATA_SOURCE_ID'), databaseId: e('NOTION_FULLSTACK_DATABASE_ID') },
    { collection: 'future', dataSourceId: e('NOTION_FUTURE_DATA_SOURCE_ID'), databaseId: e('NOTION_FUTURE_DATABASE_ID') },
    { collection: 'mobile', dataSourceId: e('NOTION_MOBILE_DATA_SOURCE_ID'), databaseId: e('NOTION_MOBILE_DATABASE_ID') },
    { collection: 'senior', dataSourceId: e('NOTION_SENIOR_DATA_SOURCE_ID'), databaseId: e('NOTION_SENIOR_DATABASE_ID') },
  ];
}

export function authProblems(): string[] {
  if (demoAuthBypass()) return [];
  const p: string[] = [];
  for (const k of ['AUTH_SECRET', 'AUTH_GITHUB_ID', 'AUTH_GITHUB_SECRET', 'ALLOWED_GITHUB_USER_ID', 'APP_URL']) if (!e(k)) p.push(`Variável ${k} ausente.`);
  return p;
}

export function dataProblems(): string[] {
  if (isDemo()) return [];
  const p: string[] = [];
  if (!e('NOTION_TOKEN')) p.push('NOTION_TOKEN ausente.');
  // Mobile e Sênior são opcionais: sem ID aparecem como "não configuradas", sem bloquear o app.
  for (const s of sourceConfigs()) if (!s.dataSourceId && !OPTIONAL.includes(s.collection)) p.push(`ID da fonte ${s.collection} ausente.`);
  return p;
}

export const notionToken = () => e('NOTION_TOKEN');
export const notionVersion = () => e('NOTION_API_VERSION') ?? undefined;
export const appUrl = () => e('APP_URL');
export const allowedGithubId = () => e('ALLOWED_GITHUB_USER_ID');
