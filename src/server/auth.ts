import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { admin, anonymous, twoFactor, username } from 'better-auth/plugins';
import { passkey } from '@better-auth/passkey';
import { getMigrations } from 'better-auth/db/migration';
import { pool } from './db.ts';
import { carryOver, ensureProfile, removeAccount } from './people.ts';
import { mailReady, mail } from './mail.ts';

const url = process.env.PUBLIC_URL ?? 'http://localhost:3000', host = new URL(url).hostname, env = process.env;
const social: Record<string, any> = {};
for (const [id, k] of [['google', 'GOOGLE'], ['apple', 'APPLE'], ['microsoft', 'MICROSOFT'], ['facebook', 'FACEBOOK']] as const) if (env[k + '_CLIENT_ID'] && env[k + '_CLIENT_SECRET']) social[id] = { clientId: env[k + '_CLIENT_ID']!, clientSecret: env[k + '_CLIENT_SECRET']! };
export const socials = Object.keys(social);

export const auth = betterAuth({
  appName: 'Yɛbɛhu', baseURL: url, secret: env.BETTER_AUTH_SECRET, database: pool, trustedOrigins: [url],
  emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 200, autoSignIn: true, revokeSessionsOnPasswordReset: true,
    ...(mailReady() ? { sendResetPassword: async ({ user, url }: any) => { await mail(user.email, 'Choose a new password for Yɛbɛhu', `Open this address to choose a new password. It works for one hour.\n\n${url}\n\nIf you didn’t ask for this, you can leave it.`); } } : {}) },
  ...(mailReady() ? { emailVerification: { sendOnSignUp: true, sendVerificationEmail: async ({ user, url }: any) => { await mail(user.email, 'Confirm your e-mail for Yɛbɛhu', `Open this address to confirm it’s you:\n\n${url}`); } } } : {}),
  socialProviders: social,
  account: { accountLinking: { enabled: true, trustedProviders: socials as any } },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, freshAge: 60 * 60 * 24 },
  rateLimit: { enabled: true, storage: 'database', window: 60, max: 100, customRules: { '/sign-in/email': { window: 60, max: 8 }, '/sign-in/username': { window: 60, max: 8 }, '/sign-up/email': { window: 3600, max: 12 }, '/sign-in/anonymous': { window: 3600, max: 12 }, '/two-factor/*': { window: 60, max: 8 }, '/request-password-reset': { window: 3600, max: 6 } } },
  advanced: { cookiePrefix: 'yb', useSecureCookies: url.startsWith('https'), ipAddress: { ipAddressHeaders: ['x-real-ip', 'x-forwarded-for'] } },
  user: { deleteUser: { enabled: true, beforeDelete: async (user) => { await removeAccount(user.id); } }, changeEmail: { enabled: false } },
  databaseHooks: { user: { create: { after: async (u: any) => { await ensureProfile(u); } } } },
  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 20 }), twoFactor({ issuer: 'Yɛbɛhu' }), admin(),
    passkey({ rpID: host, rpName: 'Yɛbɛhu', origin: url }),
    anonymous({ emailDomainName: 'guest.invalid', generateName: () => 'Guest', onLinkAccount: async ({ anonymousUser, newUser }) => { await carryOver(anonymousUser.user.id, newUser.user as any); } }),
    nextCookies(),
  ],
});
export async function migrateAuth(): Promise<number> { const m = await getMigrations(auth.options); const n = m.toBeCreated.length + m.toBeAdded.length; if (n) await m.runMigrations(); return n; }
export type Who = { id: string; name: string; email: string; role?: string | null; isAnonymous?: boolean | null };
