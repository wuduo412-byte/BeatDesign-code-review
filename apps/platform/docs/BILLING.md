# Billing — Stripe ⇄ credits ⇄ fal

## The money flow (production)

```
User clicks Get Plus / Buy pack (/plans)
  └► POST /api/billing/checkout  → Stripe Checkout session (LIVE) → user pays
        └► Stripe webhook → POST /api/webhooks/stripe (signature-verified)
              ├─ billing_events claims event.id        → exactly-once
              ├─ grant_credits RPC (atomic ledger+balance)
              └─ profiles.plan updated
  └► success_url /settings — balance already reflects the grant (server render)
Generation spend (unchanged): /api/generate → spend_credits → fal API call
  └► fal bills OUR house account per generation; failures auto-refund the user.
```

- **Subscriptions**: credits granted on **every `invoice.paid`** (first payment
  and each renewal) from the subscription's metadata (`monthly_credits`), so
  renewals are automatic. `customer.subscription.deleted` clears the plan.
- **Top-ups**: granted on `checkout.session.completed` (payment mode).
- **Exactly-once**: `billing_events` primary-keys the Stripe event id; retries
  and duplicate deliveries no-op. Handler failures release the claim so Stripe's
  retry can re-process.
- **Manage subscription**: `/api/billing/portal` → Stripe customer portal
  (cancel at period end, invoices, payment method). Wired in the avatar menu +
  Settings.

## Margin model (owner-adjustable in lib/plans.ts)

Cost basis: `creditsPerUnit` per model is calibrated so **1 credit ≈ $0.010 of
real fal cost** (incl. resolution/quality multipliers). Selling price per credit
sets gross margin:

| Offer            | Price | Credits | $/credit | Gross margin |
|------------------|-------|---------|----------|--------------|
| Starter monthly  | $9    | 400/mo  | $0.0225  | ~54% (image-only tier) |
| Plus monthly     | $29   | 1,800/mo| $0.0161  | ~40%         |
| Pro monthly      | $79   | 5,500/mo| $0.0144  | ~34%         |
| Annual (all)     | −20%  | same/mo | −20%     | ~12–36%      |
| Top-up 450       | $9    | 450     | $0.0200  | ~52%         |
| Top-up 1,100     | $19   | 1,100   | $0.0173  | ~45%         |
| Top-up 3,200     | $49   | 3,200   | $0.0153  | ~38%         |

Repriced 2026-07-03. Credits carry a per-model markup (creditsPerUnit ≥ ~1.3×
real fal cost; rawUsdPerUnit in lib/models.ts is the true cost powering admin
pass-through). Tier gating: Starter = standard image models only; video, GPT
Image, 4K, upscale, batch and top-ups start at Plus. fal billing reality:
5xx failures never billed by fal; 422-class (content filter, no output) MAY
bill GPU time — user refunds stay product behavior, never a marketing promise.

Rules of thumb:
- Never sell a bundle below ~$0.013/credit (30% floor) without a reason.
- If fal reprices a model, recalibrate `creditsPerUnit` (lib/models.ts), not
  the bundles — the credit stays a stable "≈1¢ of compute" unit.
- Breakage (unused credits) adds real-world margin on top of the table above.

## Day-1 unit economics @ scale (2026-07-07, plan for 3,000 users)

Fixed infra baked into the model from day 1 (even while still on free tiers):

| Line item | $/mo | Why |
|---|---|---|
| Supabase Pro | $25 | REQUIRED at launch: free tier = 1GB storage / 5GB egress and pauses after 1 week idle. Pro = 8GB DB, 100GB storage (+$0.02/GB), 250GB egress (+$0.09/GB), 100K MAU. |
| Vercel Pro | $20 | Bandwidth + support headroom; functions/crons already fit. |
| Buffer (domain, email, overages) | ~$15 | Storage/egress overage at ~200+ heavy creators. |
| **Fixed total** | **~$60/mo** | Covered by **3 Plus subscriptions**. |

Variable per paying user (already inside credit prices): Stripe 2.9% + $0.30,
fal raw ≈ $0.0073/credit (worst case, all credits burned; every model priced
1.3–1.5× raw in lib/models.ts).

Worst-case gross margin per subscription (post-Stripe, full credit burn):
starter 65% · plus 52% · pro 46% · top-ups 51–61%. Fixed-cost drag:

| Paying users | Fixed $/payer | Effect on blended margin |
|---|---|---|
| 25 | $2.40 | −8pts on a $29 Plus — still >40% |
| 100 | $0.60 | −2pts — noise |
| 300 (10% of 3,000) | $0.20 | negligible |

**Conclusion: no price changes needed.** The plans absorb day-1 infra from the
first ~3 subscribers. 3,000 registered users are free to hold (auth MAU is the
only per-registrant cost and both tiers cover 50–100K).

Scale watch-items for 3,000 users (levers, not blockers):
- **Storage growth**: media accumulates ~8GB/mo per ~200 active creators.
  100GB ≈ a year of runway; overage is $0.02/GB. Lever if needed: retention
  policy on old outputs (product decision — do NOT auto-delete silently).
- **Egress**: gallery serves full-size media; thumbnails would cut egress
  ~5–10× if the 250GB pool ever pressures.
- **Concurrency caps** (starter 1 / plus 4 / pro 10) bound worst-case fal
  burn rate per user; the circuit breaker halts everyone if the fal balance
  dies. Keep fal auto-top-up ON.
- Connections: all DB access is PostgREST over HTTP (no pg pool exhaustion
  from serverless).

## Keeping fal funded (the missing automatic link)

Stripe money lands in OUR Stripe balance; fal draws from OUR prepaid fal
balance. There is no direct Stripe→fal pipe — the link is an ops loop:

1. **Enable fal auto-recharge** (fal.ai → dashboard → Billing): e.g. top up
   +$100 whenever balance < $25, charged to the business card. This makes the
   user flow fully automatic: user pays → generates → fal auto-recharges as the
   pool drains. Margins are unaffected — they're locked at credit-sale time.
2. **Guardrail** in the app: if fal returns "Exhausted balance", the job fails
   and auto-refunds the user's credits (already implemented + friendly error).
3. **Weekly reconcile**: fal usage export vs `credit_ledger` spend sum. Drift >
   a few % ⇒ recalibrate creditsPerUnit.

## Changing prices later

1. Edit amounts/credits in `lib/plans.ts` (UI + grant amounts).
2. Create the new Stripe prices (`npx tsx scripts/stripe-setup.ts` creates only
   missing ones; deactivate old prices in the dashboard).
3. Update the `STRIPE_PRICE_*` env vars locally + on Vercel; redeploy.

## Security notes

- Webhook signing secret: env only; webhook rejects unsigned/foreign payloads.
- Credits are granted only server-side via the service-role RPC.
