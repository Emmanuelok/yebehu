import type { Metadata } from 'next';
import { runtimeAuthentication, runtimeIdentity } from '@yebehu/runtime';
import { safeCallback } from '@/deployment/vercel/auth-policy';
import { SignInPanel } from './signin-panel';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; error?: string }> }) {
  const params = await searchParams;
  const origin = 'https://yebehu.vercel.app';
  const destination = new URL(safeCallback(params.callbackUrl ?? '/', origin));
  const callbackUrl = destination.pathname + destination.search + destination.hash;
  const viewer = await runtimeIdentity();
  return <SignInPanel options={runtimeAuthentication()} callbackUrl={callbackUrl} error={params.error} viewer={viewer ? { name: viewer.fullName } : null} />;
}
