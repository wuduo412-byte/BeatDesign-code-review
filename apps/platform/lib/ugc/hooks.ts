// Hook preset library — the first-3-seconds opener (research: hooks drive
// 60–80% of ad performance variance). Categories mirror the market-leading
// taxonomy: "Bold" (pattern-interrupt spectacles) and "Natural" (authentic
// creator openers). Every fragment below is prompt language distilled from
// the reverse-engineered Marketing Studio prompt dump.
//
// Slots the compiler fills: {product} = product name, {productTag} = the
// @ImageN reference token, {setting} = setting prose.

export type HookCategory = "Bold" | "Natural";

export type HookPreset = {
  id: string;
  label: string;
  category: HookCategory;
  blurb: string; // one-liner under the label
  useFor: string; // hover reveal — when this hook wins
  // Scene action: what happens on screen around the hook (prose, slots ok).
  scene: string;
  // Optional signature first dialogue beat (overrides the format's opener).
  hookLine?: string;
  hookAction?: string;
  camera: string;
  sfx: string;
  grad: string; // preset card background (CSS gradient)
  // Location-bound hooks force their setting (UI shows the tile as locked).
  impliesSetting?: string;
};

export const HOOKS: HookPreset[] = [
  // ---------------- Bold ----------------
  {
    id: "camera-bump",
    label: "Lens Bump",
    category: "Bold",
    blurb: "Operator bumps their head — review anyway",
    useFor: "Rugged products, coolers, outdoor gear, anything 'built for anything'. Feels like a real blooper, instantly disarming.",
    scene:
      "The handheld camera operator walks toward the creator and accidentally bumps the lens into their forehead — they flinch, eyes squeezing shut, one hand coming up, then recover with a half-smile and naturally transition into showing the {product} ({productTag})",
    hookLine: "Yo — watch the camera, bro.",
    hookAction: "rubbing forehead, half-laughing",
    camera:
      "Handheld selfie-style POV with organic shake; the camera jolts hard at the bump in the first second, then stabilizes to an eye-level medium close-up.",
    sfx: "Dull thud as the camera bumps the forehead at 0–1s, a short 'oof' reaction, then natural scene sound.",
    grad: "linear-gradient(135deg,#5a3d2b 0%,#1d1712 60%,#0b0a09 100%)",
  },
  {
    id: "backflip-fail",
    label: "Flop & Pitch",
    category: "Bold",
    blurb: "Botched flip, unbothered review",
    useFor: "Comedy-tolerant brands, gadgets, home products. The deadpan recovery is the joke — huge completion rates.",
    scene:
      "The creator bounces on their toes with a determined look, attempts a backflip, barely rotates, lands in a clumsy half-crouch and stumbles sideways before catching themselves — freezes for an embarrassed beat, then straightens up, fixes their hair and pivots smoothly into reviewing the {product} ({productTag}) as if nothing happened",
    hookLine: "Anyway. Reviewing this.",
    hookAction: "small 'wuh!' and shuffling feet during the stumble, then deadpan",
    camera:
      "Locked-off shot at chest height capturing the full flip attempt, slight handheld drift after the stumble as if the operator reacts, settling to an eye-level medium shot with the product in frame.",
    sfx: "Shuffling feet and a soft bump against furniture at 1–2s, quiet room after.",
    grad: "linear-gradient(135deg,#3d3050 0%,#171320 60%,#0a0810 100%)",
  },
  {
    id: "freefall",
    label: "Sky Plunge",
    category: "Bold",
    blurb: "Mid-skydive product review",
    useFor: "Maximum scroll-stop. Durable goods, energy drinks, apps — anything where absurd commitment sells confidence.",
    scene:
      "GoPro chest-mount POV in mid-freefall — wind hammering, clouds rushing past, the creator's hair whipping violently as they hold the {product} ({productTag}) up to the lens and review it completely calmly while plummeting",
    hookLine: "Quick review before I pull the chute.",
    hookAction: "shouting casually over the wind",
    camera:
      "GoPro chest-mount POV, wide action-cam lens with slight distortion, high contrast — the camera IS the rig, never visible in frame.",
    sfx: "Roaring wind throughout, fabric flapping hard, muffled shout-level voice.",
    grad: "linear-gradient(135deg,#2b4a63 0%,#12202e 60%,#080d13 100%)",
    impliesSetting: "skydive",
  },
  {
    id: "product-hit",
    label: "Catch This",
    category: "Bold",
    blurb: "Object flies in, hits, review pivots",
    useFor: "Unbreakable claims, phone cases, bottles, packaging. The flinch → pivot is a proven Higgsfield-style opener.",
    scene:
      "The creator is mid-sentence when the {product} ({productTag}) flies into frame from off-screen and bounces off them — a brief genuine flinch, they pick it up, inspect it completely intact, raise an eyebrow at the camera and pivot into the review",
    hookLine: "Ow. Okay — actually, perfect timing.",
    hookAction: "catching or picking up the product, brief flinch first",
    camera:
      "Handheld eye-level medium shot; a quick reactive jerk when the product hits, then re-frames on the creator holding it.",
    sfx: "A soft thwack as the product lands at 0–1s, short surprised exhale, then room tone.",
    grad: "linear-gradient(135deg,#63402b 0%,#2e1c12 60%,#130b08 100%)",
  },
  {
    id: "object-mic",
    label: "Prop Mic",
    category: "Bold",
    blurb: "Random object becomes the microphone",
    useFor: "Deadpan humor brands. The zero-acknowledgment commitment is the hook — works great for serious product claims.",
    scene:
      "The creator starts a casual review holding nothing — at the 2-second mark an absurd object drops straight down from above into their open palm; without flinching or acknowledging it they raise it to their mouth and use it as a microphone, continuing the {product} ({productTag}) review with complete deadpan seriousness",
    hookLine: "Quick review of this —",
    hookAction: "object drops into hand mid-line, used as mic with no acknowledgment",
    camera:
      "Handheld eye-level medium close-up framing the face, the product and the absurd 'microphone' once it appears; subtle organic shake.",
    sfx: "Soft 'thwip' as the object lands in hand at 2s, subtle squeak when raised to the mouth.",
    grad: "linear-gradient(135deg,#5c5330 0%,#262114 60%,#0e0c07 100%)",
  },
  {
    id: "blizzard",
    label: "Storm Proof",
    category: "Bold",
    blurb: "Impossible storm — product unbothered",
    useFor: "Durability, insulation, weather-proof claims. Chaos everywhere except your product = the message without saying it.",
    scene:
      "A cozy indoor scene is suddenly hit by a violent, impossible indoor blizzard — snow whipping sideways, papers and objects flying chaotically while the creator shields their face; the {product} ({productTag}) stays completely still and intact beside them, snow sliding off it; the storm stops abruptly and the creator looks at it with a slight smirk before starting the review",
    hookLine: "Okay so… that just happened.",
    hookAction: "lowering their arm, smirking at the untouched product",
    camera:
      "Handheld selfie POV, slight organic shake, eye-level medium close-up with the product always visible in frame.",
    sfx: "Howling wind and swirling snow for the first seconds, abrupt silence when the storm stops, soft fabric rustle after.",
    grad: "linear-gradient(135deg,#3f5a6e 0%,#1a2630 60%,#0a0f14 100%)",
  },
  {
    id: "volcano",
    label: "Lava Review",
    category: "Bold",
    blurb: "Casual review on an active volcano",
    useFor: "Heat/cold claims, extreme durability, 'works anywhere' positioning. Absurd location + calm delivery.",
    scene:
      "The creator stands on the rocky rim of an active volcano — glowing orange-red lava churning in the crater behind them, heat shimmer rising, floating sparks — casually holding the {product} ({productTag}) and reviewing it like it's a normal Tuesday",
    hookLine: "Testing this somewhere… warm.",
    hookAction: "gesturing at the lava behind them",
    camera:
      "Handheld selfie-style POV with organic shake, eye-level medium close-up, the product and lava both visible in frame.",
    sfx: "Low volcanic rumble throughout, occasional lava pop and hiss, wind across the crater rim.",
    grad: "linear-gradient(135deg,#7a2f14 0%,#33130a 60%,#120705 100%)",
    impliesSetting: "volcano-rim",
  },
  {
    id: "car-roof",
    label: "Rooftop Ride",
    category: "Bold",
    blurb: "Review from the roof of a moving car",
    useFor: "Lifestyle products, sunglasses, audio, fashion — golden-hour cool with a hint of chaos.",
    scene:
      "The creator sits cross-legged on the roof of a slow-moving vintage convertible cruising down an empty desert highway at golden hour, wind tousling their hair, holding the {product} ({productTag}) up as the landscape rolls past behind them",
    camera:
      "Handheld POV from the hood looking back at the creator on the roof, slight organic shake from the moving vehicle, eye-level medium close-up.",
    sfx: "Gentle wind whoosh throughout, faint engine hum below, tire-on-asphalt hiss.",
    grad: "linear-gradient(135deg,#8a5a24 0%,#3a2410 60%,#140d06 100%)",
    impliesSetting: "desert-highway",
  },

  // ---------------- Natural ----------------
  {
    id: "cozy-review",
    label: "Real Talk",
    category: "Natural",
    blurb: "Best-friend energy, straight to camera",
    useFor: "The workhorse. Skincare, supplements, home goods, apps — highest trust, lowest production 'noise'.",
    scene:
      "The creator records themselves selfie-style, relaxed and natural like talking to a friend, holding the {product} ({productTag}) and casually rotating it, tapping it, showing the details while they talk",
    camera:
      "Front-camera selfie framing held in one hand, slight natural hand movement, casual imperfect framing, eye-level medium close-up.",
    sfx: "Natural room tone, light product-handling sounds, soft fabric shifts.",
    grad: "linear-gradient(135deg,#4a3a52 0%,#1f1823 60%,#0d0a0f 100%)",
  },
  {
    id: "tilt-reveal",
    label: "Slow Reveal",
    category: "Natural",
    blurb: "Slow tilt-up, eye contact, then pitch",
    useFor: "Beauty, fitness, fashion, jewelry. Three seconds of silent confidence before a word is spoken.",
    scene:
      "The shot opens as an extreme close-up on the creator's collarbone, slowly tilts up revealing their jawline and face, ending in direct eye contact with a confident slow blink and slight smirk — a silent beat — then they raise the {product} ({productTag}) into frame, tap it twice and launch into the pitch",
    hookLine: "This thing knows me better than I do.",
    hookAction: "silent tilt-up first, then the line with a smirk",
    camera:
      "Handheld phone POV: slow deliberate tilt-up from collarbone to face over the first two seconds, then a slow pull back to medium framing; subtle organic shake.",
    sfx: "Soft breath right before the first line, faint ambient bed underneath, subtle tap-tap on the product.",
    grad: "linear-gradient(135deg,#5e3546 0%,#27151d 60%,#0f080b 100%)",
  },
  {
    id: "mirror-selfie",
    label: "Gym Check",
    category: "Natural",
    blurb: "Post-workout mirror check-in",
    useFor: "Fitness gear, wearables, bottles, activewear. Sweat sheen + gym ambience = instant credibility.",
    scene:
      "The creator films a mirror selfie in a gym, phone in one hand, holding the {product} ({productTag}) up to the camera with the other — post-workout glow, confident friendly energy, gym equipment and weights blurred behind them",
    camera:
      "Handheld phone mirror-selfie POV, eye-level medium framing showing the upper body, the phone visible in the mirror, subtle organic shake.",
    sfx: "Faint distant clink of weights, low gym hum, muffled bass-heavy background music far away.",
    grad: "linear-gradient(135deg,#31445e 0%,#151d29 60%,#090c11 100%)",
  },
  {
    id: "asmr-unbox",
    label: "Whisper Unbox",
    category: "Natural",
    blurb: "Whispered taps, slow reveals",
    useFor: "Food, candles, cosmetics, tech accessories. Sound IS the content — massive watch time.",
    scene:
      "The creator sits at a table close to a tabletop mic, whispering, and slowly unboxes the {product} ({productTag}) — deliberate taps on the packaging, slow peels, gentle handling, bringing each piece close to the lens",
    hookLine: "asmr… can you hear that?",
    hookAction: "tapping the packaging near the mic, whispering",
    camera:
      "Locked-off close framing on the hands, product and mic, occasional slow push-in on the reveal; the creator leans into frame.",
    sfx: "Frame-perfect ASMR sounds — taps, crinkles, slow tears, soft whispers; no music at all.",
    grad: "linear-gradient(135deg,#3c4a3a 0%,#181f17 60%,#0a0d09 100%)",
  },
  {
    id: "try-on",
    label: "Fit Check",
    category: "Natural",
    blurb: "Jump cuts through the fit",
    useFor: "Apparel, shoes, accessories. The jump-cut get-dressed rhythm is native to TikTok/Reels.",
    scene:
      "Selfie-style in front of a full-length mirror, the creator holds the {product} ({productTag}) up on its hanger with a playful 'watch this' expression — hard jump cut: they're wearing it, smoothing the fit and turning side to side — jump cut: the complete look, stepping back for a confident slow turn, hand on hip, then an editorial pose held for a beat",
    camera:
      "Handheld mirror-selfie framing with quick jump cuts between each stage of getting dressed, slight warm tones, natural bedroom framing.",
    sfx: "Fabric rustle, hanger clicks, soft footsteps between cuts; natural room tone, no music.",
    grad: "linear-gradient(135deg,#5a4a2e 0%,#241d12 60%,#0e0b07 100%)",
  },
  {
    id: "tutorial",
    label: "Do It Right",
    category: "Natural",
    blurb: "Teacher energy: stop doing X, do this",
    useFor: "Problem-solution products: haircare, skincare, kitchen tools. Teaches first, sells second — highest saves.",
    scene:
      "The creator, calm friendly teacher energy, holds up the everyday item with a knowing look and demonstrates the WRONG way first — shaking their head no — then holds up the {product} ({productTag}) and demonstrates the right way, step by step, close to the lens",
    hookLine: "This is why it never works for you.",
    hookAction: "holding the item up with a knowing look",
    camera:
      "Mostly propped phone at eye level with natural handheld for the demo inserts; clean close-ups on the hands during each step.",
    sfx: "Natural room tone with real product-handling sounds; no music.",
    grad: "linear-gradient(135deg,#2f5a55 0%,#132422 60%,#080e0d 100%)",
  },
  {
    id: "street-interview",
    label: "Street Pick",
    category: "Natural",
    blurb: "Cash or the mystery box?",
    useFor: "Mass-appeal products, gadgets, snacks. Man-on-the-street social proof with a game-show hook.",
    scene:
      "A friendly interviewer on a busy sidewalk stops a stranger and holds up two choices — a fanned-out stack of cash in one hand and a small closed box labeled 'secret' in the other; the stranger hesitates, grins, points at the box, opens it and lifts out the {product} ({productTag}) with a curious raised eyebrow as the interviewer nods knowingly",
    hookLine: "The cash… or the box?",
    hookAction: "holding both options up to the stranger",
    camera:
      "Handheld UGC-style street framing, quick reactive reframes between the two people, eye-level, passers-by blurred behind.",
    sfx: "Street ambience — traffic, footsteps, distant chatter; the box lid opening; a small crowd-adjacent laugh.",
    grad: "linear-gradient(135deg,#44515e 0%,#1b2126 60%,#0b0d0f 100%)",
  },
  {
    id: "couple-skit",
    label: "Duo Bit",
    category: "Natural",
    blurb: "Two-person kitchen moment",
    useFor: "Household products, food & drink, wellness. Warm two-person chemistry doubles the relatability.",
    scene:
      "In a bright kitchen, one partner tries the {product} ({productTag}) and reacts genuinely — the other walks in, tries it too, eyes widening in a surprised smile; they trade one-liners about it and finish with a playful cheers toward the camera",
    camera:
      "Handheld phone framing at counter height, small reactive pans between the two, warm morning framing.",
    sfx: "Diegetic product sounds (pop, pour, fizz, click), kitchen room tone, both voices natural and unpolished.",
    grad: "linear-gradient(135deg,#5e5230 0%,#262113 60%,#0e0c07 100%)",
  },
];

export const HOOK_CATEGORIES: HookCategory[] = ["Bold", "Natural"];

export function hookById(id: string): HookPreset {
  return HOOKS.find((h) => h.id === id) ?? HOOKS.find((h) => h.id === "cozy-review")!;
}
