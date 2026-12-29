# AI Image & Video Platform

A credit-based studio for generating images and video with today's leading AI models, where the exact cost is shown before you spend anything.

## Overview

This is a full web app for making AI images and short videos. You type a prompt, optionally add reference images, pick a model, and the app shows you exactly how many credits that run will cost before you click Generate. Credits come from a monthly subscription or a one-time top-up pack. If a generation fails, the credits go back to your balance automatically. Finished work is saved to a private gallery that only you can see.

Under the hood it is a Next.js app on Vercel. Supabase handles sign-in, the database and file storage, Stripe handles payments, and the models run on [fal.ai](https://fal.ai).

## Features

**Generation**
- **Image studio**: text-to-image and image editing with reference images, batch generation, and aspect ratio, resolution and quality controls. Models: Nano Banana 2 / Pro, GPT Image 2, Seedream 5.0 / 5.0 Pro, FLUX.2 Max, Ideogram 4.0, Grok Imagine and Z-Image Turbo.
- **Video studio**: text-to-video, image-to-video (start and end frames) and multi-reference video. Models: Seedance 2.0 (Fast / Mini / full), Kling 3.0 (Pro / Standard / Motion Control), Gemini Omni Flash and Grok Imagine Video.
- **Upscale**: Topaz image and video upscaling, with a before/after comparison slider.
- **@Elements**: saved, named references (a character, product or object) that you tag in a prompt as `@name`. The app rewrites each tag into whatever reference format the chosen model expects.
- **Flows**: a node-based canvas that chains prompt, text-LLM and generator nodes. An agent panel turns a plain-language brief into a node graph, shows the cost of each node and of the whole flow, and asks before it builds or runs anything.
- **Concurrent jobs**: several generations can run at the same time, up to a limit set by your plan, and each shows live progress in the history grid.

**Credits and billing**
- The credit cost appears before every run. The server works out the price again on its own and never trusts the number the browser sends.
- Monthly and annual subscriptions plus one-time top-up packs through Stripe Checkout, with a Stripe Customer Portal for managing the subscription.
- Failed jobs are refunded automatically, and a refund can only ever happen once per job.
- A full credit ledger on the Credits page, with a running balance.

**Safety and operations**
- Prompts are screened by moderation before any credits are spent.
- Uploads are checked for their real file type, rate-limited, and gated behind a one-time media-upload agreement.
- Storage paths are checked so no user can read another user's files.
- Terms of Service, Privacy Policy, Acceptable Use Policy and a public abuse-report page, plus a sign-in agreement (clickwrap) and self-serve account deletion.
- Admin panel: users, recent jobs, credit grants, complimentary plans, account suspension, a switch that pauses generation when the provider balance runs out, and an event log with the raw error details that customers never see.

**In progress:** a Film Studio (a director-style console for multi-shot video with camera moves and color grades) and a UGC ad lab are built but held back behind launch flags in `lib/config.ts`. Only admins can open them.

## How it works

```mermaid
flowchart LR
    U[Browser] -->|pages + API calls| N[Next.js on Vercel<br/>App Router + route handlers]
    N -->|auth, Postgres RPCs, RLS| DB[(Supabase<br/>Auth + Postgres)]
    N -->|private bucket + signed URLs| ST[(Supabase Storage)]
    N -->|queue submit / status| F[fal.ai model APIs]
    N -->|Checkout + Portal sessions| S[Stripe]
    S -->|signed webhooks| N
    C[Vercel Cron] -->|Bearer CRON_SECRET| N
```

**Life of a generation**

1. `POST /api/generate` checks the session, screens the prompt, and enforces plan limits and the concurrency limit. It then prices the request from the model registry (`lib/models.ts`).
2. It inserts a `jobs` row and calls the `spend_credits` Postgres function. That function locks the user's profile row, so two requests at the same moment can never overspend the balance.
3. The request is sent to fal.ai. Local development uses a `MockProvider` instead, which returns placeholder media for free.
4. The browser polls `GET /api/jobs/[id]`. When the job finishes, the output is downloaded into the private `generations` storage bucket and served through signed URLs. On failure the job is marked failed and `refund_credits` returns the credits. Refunds are idempotent: running the refund twice has the same effect as running it once, enforced by a unique database index.
5. If the user closes the tab mid-job, the `reap-jobs` cron picks up the stranded job later and finishes it or refunds it.

**Billing.** Stripe webhooks (`/api/webhooks/stripe`) are signature-verified. Each Stripe event ID is recorded in `billing_events` so the same event is never processed twice. The webhook grants credits on subscription creation and renewal, on top-ups and on delayed bank payments. It also handles plan changes, failed renewals, cancellations, refunds and disputes (credits are clawed back, and the balance never goes below zero). Annual plans get their credits month by month from the `annual-grants` cron.

**Mock mode.** Provider calls are mocked unless `MOCK_PROVIDERS` is exactly `false`, so you cannot spend real money on AI calls by accident.

## Tech stack

| Area | Tools |
| --- | --- |
| Framework | Next.js 16 (App Router, route handlers, `proxy.ts`), React 19, TypeScript |
| UI | Tailwind CSS v4, shadcn/ui on Base UI, lucide-react |
| Data and auth | Supabase: Postgres with row-level security and SQL functions, Auth (magic link + Google OAuth), Storage |
| Payments | Stripe: Checkout, Customer Portal, webhooks |
| AI models | fal.ai (`@fal-ai/client`) |
| Hosting and jobs | Vercel, Vercel Cron |
| Tooling | ESLint, Supabase CLI, `tsx` test and ops scripts |

## Getting started

### Prerequisites

- Node.js 20 or newer, and npm
- A Supabase project (hosted), or Docker if you want to run Supabase locally with the CLI
- Optional: a fal.ai API key (only needed for real generations)
- Optional: a Stripe account (only needed to test checkout)

### 1. Clone and install

```bash
git clone <repo-url>
cd AI-image-video-platform
npm install
cp .env.local.example .env.local
```

### 2. Environment variables

Set these in `.env.local`. `.env.local.example` lists every variable.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public Supabase key, used by the browser and by requests made as the signed-in user |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only admin key, used for credit functions, storage and webhooks. It bypasses row-level security, so never expose it. |
| `NEXT_PUBLIC_APP_URL` | Yes | Base URL of the app (e.g. `http://localhost:3000`) |
| `MOCK_PROVIDERS` | Yes | `true` returns placeholder media. `false` calls fal.ai and costs real money. |
| `FAL_KEY` | Real mode | fal.ai API key |
| `STRIPE_SECRET_KEY` | Billing | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Billing | Signing secret used to verify Stripe webhooks |
| `STRIPE_PRICE_{STARTER,PLUS,PRO}_{MONTHLY,ANNUAL}` | Billing | Stripe price IDs for each plan and billing interval |
| `STRIPE_PRICE_TOPUP_{SMALL,MEDIUM,LARGE}` | Billing | Stripe price IDs for the top-up packs |
| `STRIPE_PRICE_TEST_MONTHLY` | Optional | Price for the admin-only $1 test subscription |
| `CRON_SECRET` | Deploy | Bearer token that Vercel Cron sends to `/api/cron/*` |

### 3. Set up Supabase

The schema lives in `supabase/migrations/` (tables, row-level security policies, credit functions, the storage bucket and the signup trigger).

**Hosted project:**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push        # applies every migration in supabase/migrations
```

**Or run it locally (requires Docker):**

```bash
npx supabase start          # prints local URL + keys for .env.local
npx supabase db reset       # applies the migrations
```

In the Supabase Auth settings, set the Site URL to your app URL and add `<app-url>/auth/confirm` as an allowed redirect URL. A branded magic-link email template is in `docs/email-templates/magic-link.html`. Google sign-in is optional and has to be enabled in Supabase with your own Google OAuth client.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000 and sign in once with a magic link. New accounts start with no plan and no credits. To try the studios locally without Stripe, make your account an admin and give it some credits:

```bash
set -a; source .env.local; set +a
npx tsx scripts/set-admin.ts you@example.com
npx tsx scripts/seed-credits.ts you@example.com 1000
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Standard Next.js commands |
| `npm run lint` | ESLint |
| `npm run test:mock` | Runs the MockProvider end to end with no network access |
| `npx tsx scripts/test-errors.ts` | Checks that provider errors are classified correctly and that raw provider errors never reach users |
| `npx tsx scripts/test-film-compile.ts` / `test-ugc-compile.ts` | Checks the prompt compilers |
| `npx tsx scripts/test-agent-plan.ts` | Feeds bad input to the Flows agent plan parser to make sure it is rejected |
| `npm run test:real <model>` | Runs one real fal.ai generation (spends money) |
| `npx tsx scripts/test-generate.ts <email>` | Integration test of the credit functions against a live database. Wipes that account's data, so use a dedicated test account. |
| `npx tsx scripts/stripe-setup.ts` | Creates the Stripe products, prices, webhook and portal config, and is safe to re-run |

## Project structure

```
app/                  Pages (App Router) and API route handlers
  api/generate        Pricing, moderation, credit spend, provider submit
  api/jobs/[id]       Job polling and finalization
  api/webhooks/stripe Stripe events -> credit grants and plan changes
  api/cron/*          Stranded-job reaper, annual credit drip, log trimming
  image, video, upscale, flows, gallery, credits, plans, settings, admin, legal
components/           UI: app/, flows/, film/, ugc/, ui/ (shadcn primitives)
lib/
  models.ts           Model registry: endpoints, parameters, credit pricing
  plans.ts            Plans, top-ups and tier entitlements
  providers/          Provider interface + fal.ai and mock implementations
  jobs.ts             Job finalization, storage upload, refunds
  supabase/           Browser, server and service-role clients
  moderation.ts, errors.ts, ratelimit.ts, audit.ts, storage-path.ts
supabase/migrations/  Postgres schema, row-level security and SQL functions
scripts/              Ops and test scripts (run with tsx)
docs/                 Billing notes, design system, launch checklist, email template
```

## Credits model

Each model in `lib/models.ts` has a per-unit credit price (per image, or per second of video), adjusted for resolution and quality. One credit is roughly one cent of compute. You get credits from a plan (Starter, Plus or Pro, each with a monthly allowance) or from top-up packs. Credits do not expire. Higher tiers unlock video, premium models, upscaling, batch generation and more jobs at once. The server enforces all of these rules, not just the UI. `docs/BILLING.md` covers the full money flow and pricing rationale.

## Status

This is an active project, deployed on Vercel with live billing. Remaining work:

- The product name is still a placeholder (`APP_NAME` in `lib/config.ts`).
- Film Studio and UGC Lab are behind the `COMING_SOON` flags.
- A free tier is implemented but switched off (`FREE_TIER_PUBLIC`).
- There is no automated test runner yet. Tests are standalone `tsx` scripts.

## License

Released under the [MIT License](LICENSE).
