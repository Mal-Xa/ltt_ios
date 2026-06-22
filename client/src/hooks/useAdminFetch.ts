// src/hooks/useAdminFetch.ts
import { auth } from '@/config/firebase';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

export async function adminFetch(path: string, options: RequestInit = {}): Promise<any> {
  const token = await auth.currentUser?.getIdToken();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> ?? {}),
  };
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? 'Request failed');
  }
  return res.json();
}
