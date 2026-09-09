# Activate the Yɛbɛhu backend and sign-in

The application uses a dedicated remote libSQL database and Auth.js. Google, Microsoft (Outlook, Hotmail, work and school), and optional GitHub sign-in share the same protected application APIs. Provider identities remain separate accounts; matching email addresses never merge private data.

The **Connect backend and sign-in** workflow applies all six database migrations, configures the existing Yɛbɛhu Vercel project, deploys the current GitHub main commit, and checks the production domain, database and enabled providers. It requires the account-owned credentials below. Application code cannot create Google or Microsoft OAuth registrations without access to their consoles.

## 1. Create the database

Open the [Turso dashboard](https://app.turso.tech/) and create a **dedicated libSQL database** for Yɛbɛhu production, preferably near Paris, the application function region. Use the libSQL-compatible product; the existing adapter relies on SQLite transaction semantics. Copy its database URL and database-scoped read/write token into the production GitHub environment as `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

Do not use a database belonging to another platform. The setup rejects a populated database without Yɛbɛhu migration history. It never imports private data from the original Sites release, deletes application tables, or rewrites migration receipts. Keep previews on a separate database; this workflow writes only production settings.

## 2. Register Google sign-in

In [Google Auth Platform](https://console.cloud.google.com/auth/overview), select or create the project owned by your organization. Configure branding as **Yɛbɛhu**, its support contact, audience and the requested policy links:

- Homepage: `https://yebehu.vercel.app`
- Privacy: `https://yebehu.vercel.app/privacy`
- Terms/rules: `https://yebehu.vercel.app/rules`

Create a **Web application** OAuth client in [Clients](https://console.cloud.google.com/auth/clients). Register this exact authorized redirect URI:

```text
https://yebehu.vercel.app/api/auth/callback/google
```

Save the client ID as `AUTH_GOOGLE_ID` and client secret as `AUTH_GOOGLE_SECRET`. While the Google application is in testing, add the people who will test it to the test-user audience. Complete Google's publishing requirements before general release. The app requests identity scopes only: `openid email profile`.

## 3. Register Microsoft / Outlook sign-in

Open [Microsoft Entra App registrations](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade) and create an application named **Yɛbɛhu**.

Choose **Accounts in any organizational directory and personal Microsoft accounts**. This is the option that supports both organizational accounts and personal Outlook/Hotmail accounts. Add a **Web** redirect URI:

```text
https://yebehu.vercel.app/api/auth/callback/microsoft-entra-id
```

Save **Application (client) ID** as `AUTH_MICROSOFT_ENTRA_ID_ID`. Under **Certificates & secrets**, create a client secret and save its **Value**, not its secret ID, as `AUTH_MICROSOFT_ENTRA_ID_SECRET`. Record the expiration date and rotate it before expiry.

The workflow sets `AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://login.microsoftonline.com/common/v2.0`. The app uses Microsoft's validated OIDC identity and does not request mailbox access, Microsoft Graph `User.Read`, or an avatar download. Keep the redirect platform as Web; do not enable implicit token grants for this server-based authorization-code flow.

## 4. Add the protected production settings

Open [GitHub environments](https://github.com/Emmanuelok/yebehu/settings/environments), create or select **production**, and add these **environment secrets**. Do not paste their values into issues, commits, chat messages, screenshots or workflow inputs.

| Secret | Value |
| --- | --- |
| `VERCEL_TOKEN` | A [Vercel access token](https://vercel.com/account/settings/tokens) allowed to configure and deploy the existing `emmanueloks-projects/yebehu` project |
| `TURSO_DATABASE_URL` | Production libSQL database URL |
| `TURSO_AUTH_TOKEN` | Production database-scoped read/write token |
| `AUTH_SECRET` | A fresh random secret of at least 32 characters; keep the same value on reruns |
| `AUTH_GOOGLE_ID` | Google web client ID |
| `AUTH_GOOGLE_SECRET` | Google web client secret |
| `AUTH_MICROSOFT_ENTRA_ID_ID` | Microsoft application client ID |
| `AUTH_MICROSOFT_ENTRA_ID_SECRET` | Microsoft client secret value |

Generate `AUTH_SECRET` on a trusted machine with `openssl rand -base64 32` and save it directly in the GitHub environment. Keep a protected copy for recovery. Replacing it signs everyone out.

GitHub sign-in is optional. To enable it, create a [GitHub OAuth application](https://github.com/settings/developers) with callback `https://yebehu.vercel.app/api/auth/callback/github`, then also supply `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`.

The workflow is authoritative for the runtime variables listed in `.env.example`: **omitted OAuth pairs are cleared in Vercel production**, and omitted membership/admin lists are cleared. Supply every provider and access list you intend to retain on each run. Vercel API credentials stay in GitHub and are never copied into the application. Production credentials are never applied to preview deployments.

## 5. Choose access and connect

Open [Connect backend and sign-in](https://github.com/Emmanuelok/yebehu/actions/workflows/backend.yml), select **Run workflow**, choose **main**, and select an access mode:

- **private** (default): invited accounts only. Supply `ALLOWED_USER_IDS`, `ADMIN_USER_IDS`, or `ALLOWED_EMAILS` as production environment secrets. Email invitations work only with verified Gmail or Google Workspace addresses. Microsoft and GitHub invitations require immutable provider identities.
- **public**: anyone who successfully authenticates with a configured provider can create a regular account. This never gives administrator privileges.

Administrators are assigned only through `ADMIN_USER_IDS`, using comma-separated immutable IDs:

```text
google:PROVIDER_SUBJECT
github:NUMERIC_USER_ID
microsoft-entra-id:TENANT_UUID:PROVIDER_SUBJECT
```

For an initial private test, invite your own verified Gmail/Workspace address using `ALLOWED_EMAILS`. Once signed in, open [your authenticated state](https://yebehu.vercel.app/api/state) and copy your own `viewer.id` into `ADMIN_USER_IDS`; rerun the workflow with the same credentials. An Outlook email address is not sufficient for a Microsoft invitation. If public registration is intentionally enabled, a Microsoft user can sign in and retrieve their own `viewer.id` the same way. Do not infer Microsoft IDs from email addresses.

The workflow checks the exact team, project, repository and current main commit before deployment. It will not adopt an unrelated database or configure another Vercel project. Migration failures stop configuration; unconfirmed environment writes stop deployment. Inspect failed workflow steps before retrying. Existing migration receipts make a successful migration replay safe.

## 6. Verify account flows

After the workflow succeeds:

1. Open [Yɛbɛhu sign-in](https://yebehu.vercel.app/signin). Complete Google sign-in and a separate personal Outlook/Microsoft sign-in. Provider registration and consent can only be confirmed through real callbacks.
2. Save a profile preference, bookmark, forecast and private evidence note; reload to confirm persistence.
3. Sign out, return with the same provider, and verify your records. Another provider is a separate account.
4. Verify a practice order and its receipt, and confirm administration is visible only to the intended administrator.
5. Confirm [database health](https://yebehu.vercel.app/api/health) returns `{"status":"ok"}`.

Google test-user restrictions, Microsoft account-type selection, expired provider secrets and mismatched callback URLs can all prevent real sign-in even when `/api/auth/providers` lists the provider. The workflow's health checks do not replace these account-flow checks. A protected Vercel deployment may block automated probes; use the authorized deployment access policy and inspect the actual response rather than disabling protection to force a passing check.

The application remains a virtual-credit forecasting beta with no deposits, withdrawals or cash payouts. Database backups, restoration testing and the operational tasks in [LAUNCH.md](./LAUNCH.md) remain necessary before a wider launch.

References: [Auth.js Google provider](https://authjs.dev/getting-started/providers/google), [Microsoft provider](https://authjs.dev/getting-started/providers/microsoft-entra-id), [Microsoft identity claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference), [Vercel environment API](https://vercel.com/docs/rest-api/projects/create-one-or-more-environment-variables), [Vercel Git deployments](https://vercel.com/docs/rest-api/deployments/create-a-new-deployment).
