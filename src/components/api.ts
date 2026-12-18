export class ApiClientError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers }, cache: 'no-store' });
  if (res.status === 401 && typeof window !== 'undefined') { window.location.href = '/login'; throw new ApiClientError(401, 'UNAUTHENTICATED', 'Sessão expirada.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const { code = 'ERROR', message = 'Falha na requisição.', ...extra } = data?.error ?? {};
    throw new ApiClientError(res.status, code, message, extra);
  }
  return data as T;
}
