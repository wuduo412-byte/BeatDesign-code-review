// Camera movement catalog — REAL cinematography, not video effects.
// Vocabulary grounded in the official Seedance 2.0 guidance (film-grammar
// terms: dolly, pan, tilt, tracking, crane, arc, rack focus) plus the POV
// hard-rules from field guides: for POV rigs the camera IS the device and
// must never appear in frame (stated inside the prompt fragment itself).
//
// `prompt` is the clause injected into the shot line of the compiled film
// prompt (lib/film/prompt.ts). `css` animates the user's own start frame in
// the picker via the shared `film-cam` keyframe (app/globals.css) — from/to
// are CSS transforms fed through custom properties.

export type CameraCategory =
  | "Essentials"
  | "Dolly & tracking"
  | "Crane & aerial"
  | "POV & rigs"
  | "Angles";

export type CameraMove = {
  id: string;
  label: string;
  hint: string;
  category: CameraCategory;
  prompt: string;
  css: { from: string; to: string; dur: number; timing?: string; blurMid?: boolean };
};

export const CAMERA_CATEGORIES: CameraCategory[] = [
  "Essentials",
  "Dolly & tracking",
  "Crane & aerial",
  "POV & rigs",
  "Angles",
];

export const CAMERA_MOVES: CameraMove[] = [
  // ---- Essentials ----
  {
    id: "static", label: "Locked off", hint: "Tripod. No motion — pure composition.",
    category: "Essentials",
    prompt: "locked-off tripod shot, the camera holds perfectly still",
    css: { from: "scale(1.06)", to: "scale(1.06)", dur: 5 },
  },
  {
    id: "handheld", label: "Handheld", hint: "Documentary energy, organic drift.",
    category: "Essentials",
    prompt: "handheld camera with subtle organic drift and natural breathing sway",
    css: { from: "scale(1.08) translate(0,0) rotate(0deg)", to: "scale(1.08) translate(2px,-2px) rotate(0.35deg)", dur: 1.6 },
  },
  {
    id: "steadicam", label: "Steadicam", hint: "Floating, stabilized glide.",
    category: "Essentials",
    prompt: "smooth Steadicam glide, floating stabilized motion through the scene",
    css: { from: "scale(1.1) translate(-1.5%,1%)", to: "scale(1.1) translate(1.5%,-1%)", dur: 4.5, timing: "cubic-bezier(0.45,0,0.55,1)" },
  },
  {
    id: "pan-left", label: "Pan left", hint: "Steady sweep across the scene.",
    category: "Essentials",
    prompt: "the camera pans left across the scene at a steady speed",
    css: { from: "scale(1.12) translateX(3.5%)", to: "scale(1.12) translateX(-3.5%)", dur: 5, timing: "cubic-bezier(0.4,0,0.6,1)" },
  },
  {
    id: "pan-right", label: "Pan right", hint: "Steady sweep across the scene.",
    category: "Essentials",
    prompt: "the camera pans right across the scene at a steady speed",
    css: { from: "scale(1.12) translateX(-3.5%)", to: "scale(1.12) translateX(3.5%)", dur: 5, timing: "cubic-bezier(0.4,0,0.6,1)" },
  },
  {
    id: "tilt-up", label: "Tilt up", hint: "Rise from subject to what's above.",
    category: "Essentials",
    prompt: "the camera tilts up from the subject toward what rises above",
    css: { from: "scale(1.12) translateY(3.5%)", to: "scale(1.12) translateY(-3.5%)", dur: 5, timing: "cubic-bezier(0.4,0,0.6,1)" },
  },
  {
    id: "tilt-down", label: "Tilt down", hint: "Descend from above onto the subject.",
    category: "Essentials",
    prompt: "the camera tilts down from above, settling on the subject",
    css: { from: "scale(1.12) translateY(-3.5%)", to: "scale(1.12) translateY(3.5%)", dur: 5, timing: "cubic-bezier(0.4,0,0.6,1)" },
  },
  {
    id: "rack-focus", label: "Rack focus", hint: "Focus shifts between planes.",
    category: "Essentials",
    prompt: "static frame with a rack focus shifting between the foreground and background planes",
    css: { from: "scale(1.08)", to: "scale(1.08)", dur: 2.4, blurMid: true },
  },
  {
    id: "whip-pan", label: "Whip pan", hint: "Snap across with motion blur.",
    category: "Essentials",
    prompt: "a fast whip pan snaps across the scene with motion blur",
    css: { from: "scale(1.12) translateX(6%)", to: "scale(1.12) translateX(-6%)", dur: 0.8, timing: "cubic-bezier(.65,0,.35,1)", blurMid: true },
  },
  {
    id: "crash-zoom", label: "Crash zoom", hint: "Sudden aggressive punch-in.",
    category: "Essentials",
    prompt: "a sudden aggressive crash zoom punches in on the subject",
    css: { from: "scale(1)", to: "scale(1.3)", dur: 1.1, timing: "cubic-bezier(.75,0,.9,.2)" },
  },

  // ---- Dolly & tracking ----
  {
    id: "push-in", label: "Push in", hint: "Slow dolly toward the subject.",
    category: "Dolly & tracking",
    prompt: "slow dolly push-in toward the subject, gradual emotional escalation",
    css: { from: "scale(1.02)", to: "scale(1.13)", dur: 4.5, timing: "cubic-bezier(0.33,0,0.2,1)" },
  },
  {
    id: "pull-back", label: "Pull back", hint: "Retreat and reveal the space.",
    category: "Dolly & tracking",
    prompt: "slow dolly pull-back away from the subject, gradually revealing the environment",
    css: { from: "scale(1.13)", to: "scale(1.02)", dur: 4.5, timing: "cubic-bezier(0.33,0,0.2,1)" },
  },
  {
    id: "dolly-left", label: "Dolly left", hint: "Lateral slide, parallax depth.",
    category: "Dolly & tracking",
    prompt: "lateral dolly moving left, foreground and background sliding in parallax",
    css: { from: "scale(1.14) translateX(4%)", to: "scale(1.14) translateX(-4%)", dur: 5, timing: "linear" },
  },
  {
    id: "dolly-right", label: "Dolly right", hint: "Lateral slide, parallax depth.",
    category: "Dolly & tracking",
    prompt: "lateral dolly moving right, foreground and background sliding in parallax",
    css: { from: "scale(1.14) translateX(-4%)", to: "scale(1.14) translateX(4%)", dur: 5, timing: "linear" },
  },
  {
    id: "tracking", label: "Camera tracks subject", hint: "Follows the subject's movement.",
    category: "Dolly & tracking",
    prompt: "tracking shot, the camera follows the subject's movement and matches their pace",
    css: { from: "scale(1.12) translateX(-4.5%)", to: "scale(1.12) translateX(4.5%)", dur: 5, timing: "linear" },
  },
  {
    id: "lead", label: "Lead the subject", hint: "Camera retreats in front of them.",
    category: "Dolly & tracking",
    prompt: "the camera leads the subject, moving backward in front of them as they advance toward the lens",
    css: { from: "scale(1.16)", to: "scale(1.06)", dur: 4.5, timing: "cubic-bezier(0.4,0,0.5,1)" },
  },
  {
    id: "orbit", label: "Orbit", hint: "Slow arc around the subject.",
    category: "Dolly & tracking",
    prompt: "the camera orbits around the subject in a slow arc, keeping them centered",
    css: { from: "scale(1.12) translateX(-3%) rotate(-1.1deg)", to: "scale(1.12) translateX(3%) rotate(1.1deg)", dur: 5.5, timing: "cubic-bezier(0.45,0,0.55,1)" },
  },
  {
    id: "orbit-360", label: "360 orbit", hint: "Full circle around the subject.",
    category: "Dolly & tracking",
    prompt: "the camera performs a deliberate full 360-degree orbit around the subject",
    css: { from: "scale(1.14) translateX(-4%) rotate(-2deg)", to: "scale(1.14) translateX(4%) rotate(2deg)", dur: 3.4, timing: "linear" },
  },
  {
    id: "dolly-zoom", label: "Dolly zoom", hint: "Vertigo — background warps.",
    category: "Dolly & tracking",
    prompt: "dolly zoom (vertigo shot): the camera pulls back while zooming in, the background stretching while the subject stays fixed in frame",
    css: { from: "scale(1.04)", to: "scale(1.26)", dur: 3, timing: "cubic-bezier(0.6,0,0.8,0.4)" },
  },

  // ---- Crane & aerial ----
  {
    id: "crane-up", label: "Crane up", hint: "Lift above the scene.",
    category: "Crane & aerial",
    prompt: "the camera cranes up smoothly, rising above the subject and expanding the view",
    css: { from: "scale(1.15) translateY(4.5%)", to: "scale(1.04) translateY(-4.5%)", dur: 5, timing: "cubic-bezier(0.35,0,0.3,1)" },
  },
  {
    id: "crane-down", label: "Crane down", hint: "Descend from high to eye level.",
    category: "Crane & aerial",
    prompt: "the camera cranes down from high above, descending to the subject's eye level",
    css: { from: "scale(1.04) translateY(-4.5%)", to: "scale(1.15) translateY(4.5%)", dur: 5, timing: "cubic-bezier(0.35,0,0.3,1)" },
  },
  {
    id: "drone-aerial", label: "Drone POV", hint: "High aerial glide over the scene.",
    category: "Crane & aerial",
    prompt: "aerial drone POV gliding slowly forward high over the scene — the camera IS the drone, never visible in frame",
    css: { from: "scale(1.2) translateY(3%)", to: "scale(1.05) translateY(-3%)", dur: 5.5, timing: "cubic-bezier(0.4,0,0.5,1)" },
  },
  {
    id: "fpv-drone", label: "FPV drone", hint: "Fast dive, weaving flight.",
    category: "Crane & aerial",
    prompt: "fast FPV drone shot diving and weaving through the scene — the camera IS the drone, never visible in frame",
    css: { from: "scale(1.04) translate(3%,2.5%) rotate(1.2deg)", to: "scale(1.2) translate(-3%,-2.5%) rotate(-1.6deg)", dur: 2.4, timing: "cubic-bezier(0.5,0,0.6,1)" },
  },

  // ---- POV & rigs ----
  {
    id: "gopro-pov", label: "GoPro POV", hint: "First person, wide action lens.",
    category: "POV & rigs",
    prompt: "first-person GoPro action-cam POV with wide-angle lens distortion and high contrast — the camera IS the character's eyes, the device is never visible in frame",
    css: { from: "scale(1.1) translate(1.5%,1%) rotate(0.8deg)", to: "scale(1.1) translate(-1.5%,-1%) rotate(-0.8deg)", dur: 1.3 },
  },
  {
    id: "bodycam", label: "Bodycam", hint: "Chest-mounted, raw and unstable.",
    category: "POV & rigs",
    prompt: "gritty chest-mounted bodycam POV, unstabilized with harsh realism — the camera IS the bodycam, never visible in frame",
    css: { from: "scale(1.1) translate(-1%,1.5%) rotate(-0.6deg)", to: "scale(1.1) translate(1%,-1.5%) rotate(0.6deg)", dur: 1.1 },
  },
  {
    id: "shoulder-cam", label: "Shoulder cam", hint: "Follows just behind the subject.",
    category: "POV & rigs",
    prompt: "handheld shoulder-cam following just behind the subject, their back framing the shot",
    css: { from: "scale(1.14) translate(0.5%,0.5%)", to: "scale(1.18) translate(-0.5%,-0.5%)", dur: 2.6 },
  },
  {
    id: "snorricam", label: "Snorricam", hint: "Rig locked to the body — world spins.",
    category: "POV & rigs",
    prompt: "snorricam rig locked to the subject's body facing them — their face steady in frame while the world moves and lurches behind them",
    css: { from: "scale(1.16) rotate(-1.6deg)", to: "scale(1.16) rotate(1.6deg)", dur: 1.8 },
  },

  // ---- Angles ----
  {
    id: "low-angle", label: "Low angle", hint: "Looking up — power, scale.",
    category: "Angles",
    prompt: "low camera angle looking up at the subject, monumental and imposing",
    css: { from: "scale(1.18) translateY(5%)", to: "scale(1.12) translateY(3%)", dur: 4.5 },
  },
  {
    id: "high-angle", label: "High angle", hint: "Looking down — small, exposed.",
    category: "Angles",
    prompt: "high camera angle looking down at the subject, isolating and vulnerable",
    css: { from: "scale(1.18) translateY(-5%)", to: "scale(1.12) translateY(-3%)", dur: 4.5 },
  },
  {
    id: "overhead", label: "Overhead", hint: "Bird's-eye, straight down.",
    category: "Angles",
    prompt: "directly overhead bird's-eye shot looking straight down at the scene",
    css: { from: "scale(1.25) translateY(-2%)", to: "scale(1.1) translateY(2%)", dur: 5 },
  },
  {
    id: "worms-eye", label: "Worm's eye", hint: "Ground level, looking up.",
    category: "Angles",
    prompt: "worm's-eye view from ground level looking steeply upward, towering perspective",
    css: { from: "scale(1.2) translateY(6%)", to: "scale(1.14) translateY(4%)", dur: 4.5 },
  },
  {
    id: "dutch", label: "Dutch angle", hint: "Tilted frame — unease.",
    category: "Angles",
    prompt: "dutch angle with the frame tilted diagonally, unsettling off-balance tension",
    css: { from: "scale(1.16) rotate(-5deg)", to: "scale(1.16) rotate(-5deg)", dur: 5 },
  },
];

export function cameraById(id: string): CameraMove {
  return CAMERA_MOVES.find((c) => c.id === id) ?? CAMERA_MOVES[0];
}
