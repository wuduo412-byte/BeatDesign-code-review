# Phase 7 — going REAL (spending the ≤$50 budget)

v1 runs **everything through fal.ai** (images + video, including GPT Image 2 which
fal hosts under the `openai/` endpoint prefix). The app stays fully mocked until
`MOCK_PROVIDERS=false`. Do this while watching the fal dashboard.

## 0. Preconditions
- **Fund fal.ai** ($10–15). All models are locked until the balance is positive
  (error: "User is locked. Reason: Exhausted balance").
- Watch spend: fal.ai → dashboard → billing/usage.

## 1. Cheapest smoke test first — no app, no DB
Validates each fal endpoint for one generation. Prints a fal result URL.

```bash
# from the repo root
set -a && source .env.local && set +a
npm run test:real nano-banana-2      # image, ~$0.08
npm run test:real gpt-image-2         # image via fal (openai/gpt-image-2)
npm run test:real seedance-2-fast "a coffee cup"  # 3s video
npm run test:real kling-3 "a coffee cup"          # 3s video
```
If a call fails, the error names the wrong slug/field — fix in `lib/models.ts` /
`lib/providers/fal.ts` before flipping the app.

## v1 models (all fal, verified 2026-07-01)
| key | text endpoint | edit / image-to-video |
|---|---|---|
| gpt-image-2 | openai/gpt-image-2 | openai/gpt-image-2/edit |
| nano-banana-2 | fal-ai/nano-banana-2 | fal-ai/nano-banana-2/edit |
| nano-banana-pro | fal-ai/nano-banana-pro | fal-ai/nano-banana-pro/edit |
| seedance-2 | fal-ai/bytedance/seedance-2.0/text-to-video | …/image-to-video |
| seedance-2-fast | fal-ai/bytedance/seedance-2.0/fast/text-to-video | …/fast/image-to-video |
| kling-3 | fal-ai/kling-video/v3/pro/text-to-video | …/pro/image-to-video |

## 2. Flip the app
- Local: set `MOCK_PROVIDERS=false` in `.env.local`, restart dev.
- Prod: `npx vercel@latest env rm MOCK_PROVIDERS production -y` then add it as
  `false` (or set via dashboard) + `npx vercel@latest --prod --yes`.
Real results download into the private `generations` bucket and show via signed URL.

## 3. Real end-to-end in the app
- Generate a real image (Nano Banana 2 / GPT Image 2) → appears, credits deducted.
- Generate a 3–5s video (Seedance Fast / Kling) → progresses, appears.
- Force a failure → credits **refunded**.

## Guardrails
- Video hard-capped at 8s. Input images re-signed from your own bucket path (no SSRF).
- Failed jobs auto-refund; terminal jobs can't be double-finalized.

## Calibrate pricing (optional)
`creditsPerUnit` in `lib/models.ts` is a guess. Real fal prices (approx): nano-banana-2
$0.08/img, nano-banana-pro $0.15/img, gpt-image-2 $0.01–0.41/img (quality), seedance
fast ~$0.24/s, kling pro ~$0.17–0.39/s. Adjust `creditsPerUnit` / `USD_PER_CREDIT`
so credits ≥ real cost.

## Revert / stop spending
Set `MOCK_PROVIDERS=true` and restart/redeploy. Back to zero-spend mock.

## Not wired in v1 (fal has them; add later)
Seedance reference-to-video, Kling standard/4k/turbo/motion-control. The registry
covers text-to and image-to for each model — enough for the core flow.
