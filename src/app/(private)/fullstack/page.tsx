import { Suspense } from 'react';
import { JobList } from '@/components/jobs/JobList';
import { Loading } from '@/components/feedback/feedback';

export default function Page() {
  return <Suspense fallback={<Loading />}><JobList collection="fullstack" /></Suspense>;
}
