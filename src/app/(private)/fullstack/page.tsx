import { redirectLegacy } from '@/lib/server/legacy-redirect';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return redirectLegacy('/vagas', 'fullstack', await searchParams);
}
