import { redirect } from 'next/navigation';
import { runtimeIdentity } from '@yebehu/runtime';
import { signInPath, signOutPath } from '@/lib/auth-links';
export type ChatGPTUser = { displayName: string; email: string; fullName: string | null };
export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  const user = await runtimeIdentity();
  return user ? { displayName: user.fullName, email: user.email, fullName: user.fullName } : null;
}
export async function requireChatGPTUser(returnTo: string): Promise<ChatGPTUser> {
  const user = await getChatGPTUser();
  if (!user) redirect(signInPath(returnTo));
  return user;
}
export const chatGPTSignInPath = signInPath;
export const chatGPTSignOutPath = signOutPath;
