# DESIGN.md — Product & Design System

An AI image + video generation SaaS. Wraps frontier models (via fal.ai) behind a
clean, transparent-cost studio experience. Higgsfield-class product surface, one
brand promise: **the real credit cost is shown upfront, before every generation.**

> App name is a deliberate placeholder (`APP_NAME` in `lib/config.ts`) — shown as
> `APPNAME` everywhere until finalized.

---

## 1. Brand & positioning

- **One-line**: Every top model. One studio. The real cost, upfront.
- **Differentiator**: cost transparency (credits shown before spend) + zero dark
  patterns. This must stay visually prominent on every generating surface.
- **Personality**: confident, cinematic, a little loud. Premium but not corporate.
  "Complexity theater" — make the user feel like they're operating professional
  gear, even when every control is one click or one drag.
- **Tone of copy**: sentence case, direct, no hype filler. "Real cost shown
  before every generation." NOT "unleash your creativity."

### Copy rules (learned constraints)
- Do **not** claim "failed runs are free" — the upstream provider bills some
  failure classes; we refund users as product behavior but never market it.
- Never surface raw provider / billing errors to users (see §9). "fal", "exhausted
  balance", "user is locked" must never appear client-side.
- Every discountable price shows a struck-through "compare at" number (~1.5× the
  real price, rounded) beside the real one. This is app-wide and consistent.

---

## 2. Design system

### Theme
Dark-mode-first (dark is the default; light exists and is fully tokenized).
Theme is driven by `[data-theme="dark"|"light"]` on `<html>`, persisted to
localStorage, applied before paint (no flash). Toggle lives in Settings → Appearance.

### Color tokens (source of truth: `app/globals.css`)

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--background` / `--bg` | `#131316` | `#e9e9ec` | app canvas |
| `--card` | `#1c1c21` | `#fbfbfc` | cards, panels |
| `--popover` | `#1f1f25` | `#fbfbfc` | menus, dropdowns |
| `--inset` | `#24242b` | `#e2e2e6` | insets, hover surfaces, thumb bg |
| `--secondary` | `#2a2a31` | `#dcdce1` | segmented tracks, active nav pill |
| `--ink` (`--foreground`) | `#f7f7f9` | `#17171a` | primary text |
| `--sub` | `#b9b9c2` | `#63636b` | secondary text |
| `--faint` | `#94949e` | `#8a8a93` | tertiary text, captions |
| `--line` (`--border`) | `#2e2e36` | `#dcdce1` | hairlines, borders |
| `--line-strong` | `#4a4a54` | `#c9c9d0` | stronger borders, control outlines |
| `--brand` (`--primary`, `--ring`) | `#5aa8f0` | `#2f7fd0` | **the single blue accent** |
| `--brand-press` | `#7cc0ff` | `#1e6dbd` | pressed/hover brand |
| `--positive` | `#4ade80` | `#2f9e44` | success, refunds, "your plan" |
| `--destructive` | `#ff6b71` | `#e5484d` | errors, delete, sale badges (`#e5484d`) |
| `--glass` | `rgba(28,28,33,.8)` | `rgba(251,251,252,.78)` | glass top bar (backdrop-blur) |

Extra marketing accent (sale/badges): a hot pink/red `#e5484d` for "Special offer",
strike prices, "up to 40% off" — the one contrasting color allowed against the blue.

**One blue accent per view.** shadcn `--accent` stays a neutral hover gray — never
blue-tinted. Film Studio is permitted to go darker/true-black (`#0a0a0c`-ish stage,
letterboxing) than the rest of the app, as long as tokens + fonts carry over.

### Radii
`--r-card: 18px` · `--r-control: 12px` (`--radius`) · `--r-thumb: 14px` ·
`--r-pill: 980px` (fully round). Buttons are pill-shaped by default.

### Elevation
Single shadow token `--shadow`: dark `0 10px 40px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.3)`.
Used sparingly — cards mostly rely on the `--line` hairline, not shadow.

### Typography
- **Display** = **Archivo** (`--font-display` / `--font-grotesk`), weights 400–800.
  Loud, expanded, cinematic. Used for: h1–h3, the wordmark, big numbers, **credit
  prices and accent values** (set in Archivo bold so they read as headline
  elements, not thin UI text).
- **Body/UI** = **Instrument Sans** (design's Switzer twin) (`--font-sans`). Everything else.
- **Mono** = system mono (`--font-mono`) — code, prompt debug only.
- Both loaded via `next/font/google` in `app/layout.tsx`.
- **Minimum text size 12px.** Smallest grays were bumped app-wide (no more 10px).
  Scale in use: 34/28/26px display headings, 17/16/15 subheads, 14/13 body,
  12/11.5 captions (11.5 is the floor for dense meta).

### Motion
- Transforms + CSS keyframes only (no WebGL / 3D libs / video assets for controls).
- Hover lift: `hover:-translate-y-0.5`. Active press: `active:scale-[0.98]`.
- Marquee (trusted-by strip): 30s linear infinite, edge-masked.
- Film Studio camera previews: a single shared `@keyframes film-cam` parameterized
  by CSS custom props (`--cam-from/--cam-to/--cam-dur/--cam-timing`) so 14 presets
  reuse one keyframe. Easing is filmic (4–5.5s, subtle) — NOT snappy effect-app.

### Layout language
Full-bleed, no centered boxes. Studios = split screen (control panel `border-r` +
right rail). Content pages `px-5 lg:px-8`. Glass sticky top bar. macOS traffic-light
window chrome appears in the **landing mockup only**.

---

## 3. Core components

- **AppBar** (`components/app/app-bar.tsx`): sticky glass top bar. Wordmark (Archivo)
  + nav [Explore · Image · Video · Film Studio · Flows · Upscale · Gallery · Plans].
  Image/Video have hover mega-menus listing models (provider logo, tagline, cr price).
  Right: credit balance folded into the profile hover menu, profile avatar menu. When subscribed,
  the "Plans" item becomes an **"Upgrade"** pill (⚡, top-right, 40% OFF badge). Mega-menus suppress
  inside Flows.
- **Model picker** (`model-picker.tsx`): pill button → popover list. Each row = provider
  logo tile + label + tagline + strike/real cr price. **Locked models** (above tier)
  stay visible with a `Lock + PLUS` chip and route to /plans on click.
- **Dropdown** (`dropdown.tsx`): app-styled select (pill trigger + popover, check on
  selected). Used everywhere instead of native `<select>`.
- **Provider logo** (`provider-logo.tsx`): self-hosted monochrome SVGs for
  openai/gemini/bytedance; letter-tiles for kling/bfl/ideogram/xai/tongyi/topaz.
- **Cost row pattern**: `~~compareAt~~ **N credits** · about $X` — real number in
  Archivo bold violet, compare-at struck in faint. Present before every generate.
- **Generate button**: blue pill, sparkles icon, trailing `cr` badge with struck
  compare-at. Locked variant swaps to `Lock · Unlock <feature> with Plus`.
- **Insufficient-credits banner**: Top up (→/plans#topups) + Upgrade (→/plans) CTAs.
- **Skeleton + rotating quips** while generating (provider-agnostic copy).

---

## 4. Information architecture / routes

Public:
- `/` — marketing landing (full-bleed hero video, mosaic, model wall, promos,
  pricing, compare matrix, CTA). Authed users → `/explore`.
- `/plans` — pricing (badges, strike prices, monthly/annual toggle, countdown,
  compare-features matrix, FAQ, top-ups). `/login` · `/auth/*`.

Authed (subscription-gated → redirect `/plans` if no active plan; admins bypass):
- `/explore` — home / discovery grid (showcase media).
- `/image` · `/video` — generation studios (split: control panel + History grid).
  `?model=` preselects from nav/menu.
- `/film` — Film Studio project home; `/film/studio?project=<id>` — the 5-step wizard.
- `/flows` — node-canvas Flows home; `/flows/editor?id=<id>` — canvas editor.
- `/upscale` — Topaz image/video enhancement (before/after reveal).
- `/gallery` — all generations (filter, detail modal, download).
- `/settings` — profile, plan & credits, appearance, admin toolkit, ledger.
- `/admin` — user/credit admin (role-gated).
- `/dev/*` — dev-only UI previews (hard 404 in production).

---

## 5. Studios (Image / Video)

Two-column, full-bleed. **Left control panel** (sticky): model picker, 6-row prompt
box, media/reference section (per-model: Kling shows explicit start/end frame boxes;
Seedance shows a reference pool with role dropdowns + video/audio ref tiles; drag &
drop from History), param selects (aspect, size/resolution, quality, duration, batch,
audio toggle), cost row, insufficient banner, Generate. **Right: History grid** —
type-filtered tiles (draggable to media boxes; hover: use-as-reference / download /
expand; two-tap batch delete; detail modal with prompt + metadata).

Locked affordances: models/options above the user's tier render locked with a PLUS
chip; 4K resolution + batch>1 + GPT Image + video are Plus-gated. In-flight jobs
**resume after refresh** (progress box re-hydrates from server queued/processing jobs).

---

## 6. Film Studio (the flagship — currently being redesigned)

A guided **5-step wizard** that turns a novice idea into a directed cinematic AI video.
All cinematic direction compiles to prompt language server-side; **the user never sees
a prompt.** Backend routes between Seedance 2.0 / Kling 3.0 (shown as "engines," never
model names). Project-based: `/film` = project cards + dailies; each project holds a
wizard draft + its generated takes (localStorage; jobs persist in DB).

**Steps:**
1. **Frame** — start frame REQUIRED (upload or pick a recent generation), optional end
   frame, aspect ratio. (Models drift badly without a start frame.)
2. **Camera** — movement preset (14: Static, Handheld, Push in, Pull out, Crash zoom,
   Pan L/R, Tilt up, Crane up, Orbit, Tracking, Dolly zoom, FPV drone, Whip pan) each
   previewed live ON THE USER'S OWN FRAME via CSS transforms; intensity chip
   (Subtle/Medium/Dramatic); a **360° orbit stage** — drag a camera puck around the
   subject with rotation (0–360°), tilt (−30…+30°), distance (ECU→extreme wide) and a
   live viewfinder of what the camera sees.
3. **Look** — genre grade (Auto, Action, Horror, Noir, Comedy, Western, Drama, Epic,
   Sci-fi) previewed as a live CSS color-grade on the frame; speed ramp (Natural,
   Slow motion, Speed up, Ramp up, Impact) as speed-vs-time curve glyphs.
4. **Story** — action description + shot mode (Single / Auto multi-shot / Manual);
   manual = shot cards (beat + camera + ramp + seconds) with a proportional timeline
   ruler; total ≤ 15s.
5. **Slate/Review** — production summary, engine (Cinema Standard = Kling, Ultra =
   Seedance, Draft = Seedance Fast; auto-picked with a stated reason, overridable),
   resolution chips, sound toggle, ×1/×2 takes, and the **cost as the most prominent
   number** (with strike-through compare-at). Generate.

Generating: "Directing your scene…" with staged captions. Failed → friendly message,
credits refunded. Every take lands in a **dailies rail** with extend + download.
Sound is a minimal speaker icon toggle (no bulky card).

### ⚠️ Known design gap (this is the active redesign brief)
Current Film Studio still reads as a well-groomed **settings form** (stacked cards,
pill buttons, thumbnail grids, top stepper). Target: a **cinematic direction console** —
a persistent central VIEWFINDER (letterboxed 2.39:1, rule-of-thirds, corner brackets,
REC dot, focal HUD) as the hero of every step, that every setting changes LIVE.
Diegetic controls (lens-ring movement selector, top-down film-set blueprint for
positioning, colorist film-stock strips, NLE film-strip timeline, clapperboard slate).
Flat/modern, not skeuomorphic. Buildable in React + Tailwind, CSS transforms only,
no 3D/WebGL/video-assets (the user's frame is the only image available). See the
standalone design brief for the full spec.

---

## 7. Flows Studio

Node-based canvas (better than Higgsfield Canvas). Pan/zoom, drag nodes, bezier edges,
node types (Prompt / Media / Asset / Image / Video). Quick-attach port menus, asset
picker, run-node + topological run-flow, 8-handle node resize, style-lock, autosave.
localStorage multi-flow store. Home page = saved-flows gallery + hero video.

---

## 8. Upscale studio

Topaz image (up to 8×) + video (to 4K) via fal. Left: drop/pick media, factor chips
(2/4/8×), video output tier, cost (image priced by output-megapixel tier), history
rail (resumes polling). Right: **before/after reveal slider** stage. Plus-gated.

---

## 9. Pricing, tiers & entitlements

Three plans (config in `lib/plans.ts`; margins baked in, post-Stripe):

| Plan | Price | Credits/mo | Badge | Unlocks |
|---|---|---|---|---|
| **Starter** | $9 (~~$15~~) | 400 | Special offer | Standard **image** models only |
| **Plus** ⭐ | $29 (~~$45~~) | 1,800 | Best value | + all video, GPT Image, 4K, upscale, batch, top-ups |
| **Pro** | $79 (~~$129~~) | 5,500 | Creators' pick | Everything + priority queue |

Top-ups (Plus+ only): 450/$9 · 1,100/$19 · 3,200/$49. Annual ≈ 20% off, same credits.
1 credit ≈ $0.01. Per-model markup on `creditsPerUnit`; admin pass-through charges the
real fal cost (`rawUsdPerUnit`). Locked features stay in place with a lock + upgrade
deep-link — never hidden.

**Marketing pattern (Higgsfield-style, detail-dense):** every tier card lists what's
included (Check) AND excluded (struck-out X); badges + strike prices + "up to 40% off"
countdown; a full **compare-features matrix** (credits → images/videos per tier +
capability check rows) on both landing and /plans. Always show a discount, always in
the contrasting `#e5484d`.

---

## 10. Operational UX safeguards

- **Provider circuit breaker**: if the upstream account is exhausted/locked, generation
  pauses app-wide with a friendly "briefly paused, nothing charged" message; admins
  bypass and see a resume control. Raw provider errors are sanitized at the server
  boundary (kept in DB for debugging).
- **Cost is always shown before spend** and recomputed live on any param/model/audio
  change. Refunds on failure are automatic.
- **Downloads** are blob-based (cross-origin `<a download>` navigates instead of
  downloading).
- **In-flight generations never disappear** on refresh/navigation.

---

## 11. Landing page (marketing)

Full-bleed, not centered. Sticky glass header. Full-bleed **hero video** with
Unbounded headline "Every top model. One studio. **The real cost, upfront.**" +
dual CTA (Start creating / Plans from ~~$15~~ $9). Trusted-by marquee (stylized
placeholder wordmarks — NOT real logos without permission). Showcase **mosaic**
(mixed image/video, span grid, distinct from Explore's set). Value strip (cost-upfront,
full studio, every top model). **Model wall** (11+ models, art + provider logo +
strike/real cr price). Film Studio + Upscale promo splits. Badge-heavy pricing.
Compare matrix. Radial-glow final CTA. Footer: "the real cost shown upfront. No dark
patterns, ever."

---

## 12. Stack (for design→build fidelity)

Next.js (App Router) · TypeScript · Tailwind v4 (CSS-first, `@theme inline`) ·
shadcn/ui (base-nova / Base UI) · Supabase (auth, Postgres+RLS, storage) · Stripe
(live) · fal.ai (all models) · Vercel. React 19. Everything buildable with
flex/grid + absolutely-positioned HUD elements + CSS transforms — prefer these over
free-form artboards when designing, since designs get rebuilt in code.
```
