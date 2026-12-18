import 'server-only';

export interface SourceConfig { dataSourceId: string | null; databaseId: string | null }

const e = (k: string) => (process.env[k] ?? '').trim() || null;
const norm = (s: string | null) => (s ?? '').replace(/-/g, '').toLowerCase();

/**
 * Fontes antigas, hoje vazias/aposentadas após a consolidação na base central.
 * Nunca são consultadas: se alguém as configurar como fonte, o app recusa com mensagem clara.
 */
export const RETIRED_SOURCE_IDS = [
  '4391ca8e-ab2e-811b-940c-000be143ae7c', // Full Stack
  '4391ca8e-ab2e-81ce-8a7a-000b51086c7f', // Futuras
  '43a1ca8e-ab2e-81b1-9e79-000bff67183f', // Mobile
  '43a1ca8e-ab2e-81af-b006-000b2269676d', // Sênior
];

export const isDemo = () => e('DEMO_MODE') === 'true';
/** Atalho de login só em desenvolvimento: nunca em produção. */
export const demoAuthBypass = () => isDemo() && process.env.NODE_ENV !== 'production';

/**
 * Fonte única ("Vagas — base central"). `NOTION_FRONTEND_DATA_SOURCE_ID` é aceito como alternativa
 * porque a base central é a antiga fonte Front-end (mesmo ID); as demais variáveis antigas são ignoradas.
 */
export function sourceConfig(): SourceConfig {
  return {
    dataSourceId: e('NOTION_DATA_SOURCE_ID') ?? e('NOTION_FRONTEND_DATA_SOURCE_ID'),
    databaseId: e('NOTION_DATABASE_ID') ?? e('NOTION_FRONTEND_DATABASE_ID'),
  };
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
  const { dataSourceId } = sourceConfig();
  if (!dataSourceId) p.push('NOTION_DATA_SOURCE_ID ausente (ID da fonte "Vagas — base central").');
  else if (RETIRED_SOURCE_IDS.some((r) => norm(r) === norm(dataSourceId))) p.push('O ID configurado é de uma fonte antiga já aposentada. Use apenas o ID da base central.');
  return p;
}

export const notionToken = () => e('NOTION_TOKEN');
export const notionVersion = () => e('NOTION_API_VERSION') ?? undefined;
export const appUrl = () => e('APP_URL');
export const allowedGithubId = () => e('ALLOWED_GITHUB_USER_ID');
