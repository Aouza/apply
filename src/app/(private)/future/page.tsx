import { redirectLegacy } from '@/lib/server/legacy-redirect';

/** A antiga aba "Futuras" (encerradas, bancos e acompanhamento de empresas) agora é "Empresas". */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return redirectLegacy('/empresas', null, await searchParams);
}
