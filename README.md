# Yɛbɛhu: we shall see

Ghana's crowd calls what happens next, with play cowries. Every price is a chance from 1 to 99, and a share that comes in pays 100.

**Cowries have no money value.** There are no deposits, payouts or prizes. Nothing here may be switched to real money without the licences Ghana's regulators require.

## What's inside

| Part | Where |
| --- | --- |
| Market engine: people's orders and a house that always offers a price | `src/engine` |
| Double-entry ledger, trading, results, challenges, autopilots, duels, combos, stands | `src/server` |
| Public API, live stream | `src/server/api.ts`, `src/app/api` |
| The stand: crowds drawn on 3D-rendered plates, in plain canvas | `src/ui/stand.ts`, `public/stand` |
| Pages | `src/app` |
| Opening questions, each with its official source | `data/questions.json` |

Next.js, Postgres, Better Auth, an S3 bucket for pictures and proof.

## Run it

```bash
npm install
export DATABASE_URL=postgres://… BETTER_AUTH_SECRET=$(openssl rand -hex 32) PUBLIC_URL=http://localhost:3000
npm run build && npm start      # makes its own tables and opens the first questions
```

```bash
npm test                        # engine and database tests (needs an empty throwaway database)
node test/site.mjs              # plays a whole evening over HTTP against a local copy
```

## Settings

| Name | What it does |
| --- | --- |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PUBLIC_URL` | Needed |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_KEY`, `S3_SECRET`, `S3_REGION`, `S3_STYLE` | Pictures and proof of results |
| `DESK_KEY` | Typed once in Settings to make an account staff |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Notices on phones |
| `RESEND_API_KEY`, `MAIL_FROM` | New passwords by e-mail. Off until set |
| `ANTHROPIC_API_KEY`, `AI_DAILY_USD` | AI helpers. Off until both are set |
| `GOOGLE_CLIENT_ID` and `_SECRET` (also `APPLE`, `MICROSOFT`, `FACEBOOK`) | Sign-in with those accounts. Off until set |
| `OPERATOR_NAME`, `CONTACT_EMAIL` | Shown on the rules and privacy pages |
| `SITE_OPEN=1` | Lets search engines in |

Keep secrets out of this repository. It is public.
