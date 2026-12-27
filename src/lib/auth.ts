'use client';
import { createAuthClient } from 'better-auth/react';
import { adminClient, anonymousClient, twoFactorClient, usernameClient } from 'better-auth/client/plugins';
import { passkeyClient } from '@better-auth/passkey/client';
export const auth = createAuthClient({ plugins: [usernameClient(), twoFactorClient(), adminClient(), anonymousClient(), passkeyClient()] });
