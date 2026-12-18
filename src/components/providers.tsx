'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: true, retry: (n, e) => n < 1 && !(e instanceof ApiClientError && e.status < 500) } },
  }));
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
import { ApiClientError } from '@/components/api';
