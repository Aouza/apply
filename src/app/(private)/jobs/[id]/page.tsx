import { Suspense } from 'react';
import { JobDetail } from '@/components/jobs/JobDetail';
import { Loading } from '@/components/feedback/feedback';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<Loading />}><JobDetail id={id} /></Suspense>;
}
