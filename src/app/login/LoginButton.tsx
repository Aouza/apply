'use client';
import { signIn } from 'next-auth/react';
import { btnPrimary } from '@/components/ui';

export function LoginButton() {
  return <button type="button" className={btnPrimary} onClick={() => signIn('github', { callbackUrl: '/' })}>Entrar com GitHub</button>;
}
