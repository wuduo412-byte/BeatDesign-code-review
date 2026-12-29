// Generates the Film Studio picker art as self-animating SVG posters (zero
// API spend — same tactic as the UGC Lab posters): one shared cinematic scene
// whose layers are animated per camera move (reusing each move's css.from/to
// transform pair from lib/film/cameras.ts), and re-colored per grade with a
// handcrafted palette so every card previews its actual look.
// Output: public/film/cam-{id}.svg + public/film/grade-{id}.svg
// Run: npx tsx scripts/gen-film-art.ts
import fs from "node:fs";
import { CAMERA_MOVES, type CameraMove } from "../lib/film/cameras";
import { GRADES } from "../lib/film/grades";

const W = 640;
const H = 400;
const CX = W / 2;

type Palette = {
  skyTop: string;
  skyBot: string;
  glow: string; // sun / moon / practical light
  far: string;
  mid: string;
  ground: string;
  fig: string;
  accent?: string; // optional second light (neon signage etc.)
};

// ---- scene ---------------------------------------------------------------
// Layered landscape with ~18% bleed on every side so the animated transforms
// never reveal an edge. Layers: sky -> glow -> far ridge -> mid ridge ->
// ground -> subject figure -> foreground rocks (biggest parallax).

type SceneOpts = {
  horizon?: number; // y of the ground line (default 250)
  figScale?: number; // subject size multiplier
  overhead?: boolean; // special top-down composition
};

function figure(x: number, groundY: number, s: number, fill: string): string {
  // Simple standing silhouette: head + shoulders + tapered body.
  const h = 86 * s;
  const head = 11 * s;
  const y = groundY - h;
  return `
    <g fill="${fill}">
      <circle cx="${x}" cy="${y + head}" r="${head}"/>
      <path d="M ${x - 16 * s} ${groundY}
               C ${x - 15 * s} ${y + head * 2.6}, ${x - 8 * s} ${y + head * 2.1}, ${x} ${y + head * 2.1}
               C ${x + 8 * s} ${y + head * 2.1}, ${x + 15 * s} ${y + head * 2.6}, ${x + 16 * s} ${groundY} Z"/>
    </g>`;
}

function scene(p: Palette, o: SceneOpts = {}): string {
  const horizon = o.horizon ?? 250;
  const fs_ = o.figScale ?? 1;

  if (o.overhead) {
    // Bird's-eye: ground fills the frame, path lines, figure = dot + shadow.
    return `
    <g class="rig">
      <rect x="-120" y="-80" width="${W + 240}" height="${H + 160}" fill="url(#gGround)"/>
      <g stroke="${p.far}" stroke-width="3" opacity=".5" fill="none">
        <path d="M -80 90 C 180 130, 420 60, ${W + 90} 120"/>
        <path d="M -80 210 C 200 250, 460 180, ${W + 90} 240"/>
        <path d="M -80 330 C 220 370, 430 300, ${W + 90} 350"/>
      </g>
      <ellipse cx="${CX + 46}" cy="${H / 2 + 26}" rx="34" ry="12" fill="#000" opacity=".35"/>
      <circle cx="${CX}" cy="${H / 2}" r="13" fill="${p.fig}"/>
      <circle cx="${CX}" cy="${H / 2}" r="30" fill="none" stroke="${p.glow}" stroke-opacity=".5" stroke-width="2.5"/>
    </g>`;
  }

  const glowY = Math.max(60, horizon - 140);
  return `
    <g class="rig">
      <rect x="-120" y="-80" width="${W + 240}" height="${horizon + 90}" fill="url(#gSky)"/>
      <circle cx="${CX + 110}" cy="${glowY}" r="46" fill="${p.glow}"/>
      <circle cx="${CX + 110}" cy="${glowY}" r="86" fill="${p.glow}" opacity=".22"/>
      ${p.accent ? `<circle cx="${CX - 190}" cy="${glowY + 40}" r="26" fill="${p.accent}" opacity=".8"/><circle cx="${CX - 190}" cy="${glowY + 40}" r="52" fill="${p.accent}" opacity=".2"/>` : ""}
      <g class="far">
        <path d="M -120 ${horizon} L 60 ${horizon - 92} L 200 ${horizon - 30} L 330 ${horizon - 110} L 470 ${horizon - 40} L 620 ${horizon - 96} L ${W + 120} ${horizon - 20} L ${W + 120} ${horizon + 40} L -120 ${horizon + 40} Z" fill="${p.far}"/>
      </g>
      <g class="mid">
        <path d="M -120 ${horizon + 6} L 40 ${horizon - 44} L 190 ${horizon - 6} L 340 ${horizon - 56} L 520 ${horizon - 8} L ${W + 120} ${horizon - 40} L ${W + 120} ${horizon + 60} L -120 ${horizon + 60} Z" fill="${p.mid}"/>
      </g>
      <rect x="-120" y="${horizon}" width="${W + 240}" height="${H - horizon + 90}" fill="url(#gGround)"/>
      <ellipse cx="${CX - 40}" cy="${horizon + 74 * fs_ * 0.9 + 86 * fs_}" rx="${52 * fs_}" ry="${9 * fs_}" fill="#000" opacity=".3"/>
      ${figure(CX - 40, horizon + 74 * fs_ * 0.9 + 86 * fs_, fs_, p.fig)}
      <g class="fore">
        <path d="M -120 ${H + 90} L -120 ${H - 60} Q 40 ${H - 118}, 150 ${H - 40} L 170 ${H + 90} Z" fill="#000" opacity=".55"/>
        <path d="M ${W + 120} ${H + 90} L ${W + 120} ${H - 78} Q ${W - 90} ${H - 128}, ${W - 190} ${H - 52} L ${W - 200} ${H + 90} Z" fill="#000" opacity=".5"/>
      </g>
    </g>`;
}

// Static frame chrome for POV rigs — drawn OUTSIDE the animated rig so the
// device UI stays locked while the world moves (the "camera IS the device" rule).
function hud(kind: "action" | "drone"): string {
  if (kind === "action") {
    return `
    <g stroke="#fff" stroke-opacity=".8" stroke-width="5" fill="none">
      <path d="M 26 62 v-24 a12 12 0 0 1 12 -12 h24 M ${W - 26} 62 v-24 a12 12 0 0 0 -12 -12 h-24
               M 26 ${H - 62} v24 a12 12 0 0 0 12 12 h24 M ${W - 26} ${H - 62} v24 a12 12 0 0 1 -12 12 h-24"/>
    </g>
    <circle cx="52" cy="${H - 34}" r="7" fill="#ff4d4d">
      <animate attributeName="opacity" values="1;.15;1" dur="1.4s" repeatCount="indefinite"/>
    </circle>
    <rect x="66" y="${H - 41}" width="34" height="14" rx="3" fill="#000" opacity=".45"/>`;
  }
  return `
    <g stroke="#fff" stroke-opacity=".7" stroke-width="3.5" fill="none">
      <path d="M ${CX} 30 v 16 M ${CX} ${H - 30} v -16 M 34 ${H / 2} h 16 M ${W - 34} ${H / 2} h -16"/>
      <circle cx="${CX}" cy="${H / 2}" r="30" stroke-dasharray="10 12"/>
    </g>`;
}

// ---- svg shell ------------------------------------------------------------

function shell(
  p: Palette,
  inner: string,
  anim: { from: string; to: string; dur: number; timing?: string },
  extraCss = "",
  chrome = "",
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="gSky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${p.skyTop}"/><stop offset="1" stop-color="${p.skyBot}"/>
  </linearGradient>
  <linearGradient id="gGround" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${p.ground}"/><stop offset="1" stop-color="#000"/>
  </linearGradient>
  <radialGradient id="gVig" cx=".5" cy=".5" r=".75">
    <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
  </radialGradient>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.045"/></feComponentTransfer><feComposite operator="over" in2="SourceGraphic"/></filter>
</defs>
<style>
  .rig { transform-origin: ${CX}px ${H / 2}px; animation: cam ${anim.dur}s ${anim.timing ?? "ease-in-out"} infinite alternate; }
  @keyframes cam { from { transform: ${anim.from}; } to { transform: ${anim.to}; } }
  ${extraCss}
</style>
<rect width="${W}" height="${H}" fill="${p.ground}"/>
${inner}
<rect width="${W}" height="${H}" fill="url(#gVig)"/>
${chrome}
<rect width="${W}" height="${H}" fill="#fff" opacity=".035" filter="url(#grain)"/>
</svg>`;
}

// ---- camera posters --------------------------------------------------------

const CAT_PALETTES: Record<string, Palette> = {
  Essentials: { skyTop: "#22364c", skyBot: "#5e7793", glow: "#d9e2ec", far: "#1b2c3e", mid: "#14212f", ground: "#0d1620", fig: "#05090e" },
  "Dolly & tracking": { skyTop: "#2c2450", skyBot: "#6c5a96", glow: "#e4d9f4", far: "#241d42", mid: "#1a1531", ground: "#110e20", fig: "#060410" },
  "Crane & aerial": { skyTop: "#173e3c", skyBot: "#4e8078", glow: "#d2ece2", far: "#123230", mid: "#0d2523", ground: "#081817", fig: "#03100f" },
  "POV & rigs": { skyTop: "#4a3116", skyBot: "#8f6a38", glow: "#f4dcae", far: "#3a2812", mid: "#2b1d0d", ground: "#1c1308", fig: "#0e0903" },
  Angles: { skyTop: "#452336", skyBot: "#82526a", glow: "#f0d6e0", far: "#371c2c", mid: "#281420", ground: "#1a0d15", fig: "#0d0409" },
};

// Composition tweaks so the angle cards read as their angle.
const SCENE_OVERRIDES: Record<string, SceneOpts> = {
  "low-angle": { horizon: 305, figScale: 1.6 },
  "worms-eye": { horizon: 320, figScale: 1.8 },
  "high-angle": { horizon: 135, figScale: 0.55 },
  overhead: { overhead: true },
  "drone-aerial": { horizon: 150, figScale: 0.5 },
  "fpv-drone": { horizon: 165, figScale: 0.55 },
};

// Differential parallax for lateral moves: fore slides further than far.
const PARALLAX_IDS = new Set(["dolly-left", "dolly-right", "tracking", "orbit", "orbit-360"]);

function cameraPoster(m: CameraMove): string {
  const p = CAT_PALETTES[m.category];
  const opts = SCENE_OVERRIDES[m.id] ?? {};
  let extra = "";
  if (PARALLAX_IDS.has(m.id)) {
    const dir = m.id === "dolly-left" ? 1 : -1; // fore counter-slides
    extra = `
  .fore { animation: fore ${m.css.dur}s ${m.css.timing ?? "ease-in-out"} infinite alternate; }
  .far  { animation: far ${m.css.dur}s ${m.css.timing ?? "ease-in-out"} infinite alternate; }
  @keyframes fore { from { transform: translateX(${dir * 22}px); } to { transform: translateX(${-dir * 22}px); } }
  @keyframes far  { from { transform: translateX(${-dir * 8}px); } to { transform: translateX(${dir * 8}px); } }`;
  }
  if (m.id === "rack-focus") {
    extra = `
  .fore { animation: bfore ${m.css.dur}s ease-in-out infinite alternate; }
  .far, .mid { animation: bfar ${m.css.dur}s ease-in-out infinite alternate; }
  @keyframes bfore { from { filter: blur(3.5px); } to { filter: blur(0); } }
  @keyframes bfar  { from { filter: blur(0); } to { filter: blur(3.5px); } }`;
  }
  const chrome =
    m.id === "gopro-pov" || m.id === "bodycam"
      ? hud("action")
      : m.id === "drone-aerial" || m.id === "fpv-drone"
        ? hud("drone")
        : "";
  return shell(p, scene(p, opts), m.css, extra, chrome);
}

// ---- grade posters ----------------------------------------------------------
// Handcrafted palette per grade (matched to each prompt's stated look). The
// scene gets a slow ken-burns drift so cards feel alive without a start frame.

const GRADE_PALETTES: Record<string, Palette> = {
  none: { skyTop: "#54626f", skyBot: "#a89684", glow: "#f0d9b4", far: "#3c4756", mid: "#2c3542", ground: "#1e242e", fig: "#0c0f14" },
  "cyan-density": { skyTop: "#16323e", skyBot: "#6e6248", glow: "#cfae6e", far: "#122834", mid: "#0d1e27", ground: "#08141b", fig: "#030a0e" },
  "teal-orange": { skyTop: "#0c3540", skyBot: "#d9822f", glow: "#ffb45e", far: "#0e2e37", mid: "#092229", ground: "#06181e", fig: "#02090c" },
  "desert-amber": { skyTop: "#8f4d1c", skyBot: "#d9a45e", glow: "#ffd9a0", far: "#6e3a16", mid: "#542c10", ground: "#381d0a", fig: "#160b04" },
  "emerald-anxiety": { skyTop: "#17352b", skyBot: "#586e42", glow: "#b8c98a", far: "#122a22", mid: "#0c1f19", ground: "#071410", fig: "#020a07" },
  "warm-kodak": { skyTop: "#b57c4c", skyBot: "#e8c69a", glow: "#ffe9c4", far: "#7e5234", mid: "#603e28", ground: "#41291b", fig: "#1a0f08" },
  "bleach-bypass": { skyTop: "#5e6266", skyBot: "#aeb1b4", glow: "#e8e9ea", far: "#44474b", mid: "#303336", ground: "#1f2123", fig: "#0a0b0c" },
  "pastel-auteur": { skyTop: "#93aec2", skyBot: "#eccabc", glow: "#f8e3d0", far: "#a8879c", mid: "#846b88", ground: "#5e4e64", fig: "#251d2c" },
  "tungsten-noir": { skyTop: "#0e1f34", skyBot: "#38290f", glow: "#e8a24c", far: "#0c1928", mid: "#08121e", ground: "#050c14", fig: "#020509" },
  "mono-cyan": { skyTop: "#0d2b33", skyBot: "#356067", glow: "#9fd4d8", far: "#0b232a", mid: "#071a20", ground: "#041114", fig: "#010708" },
  "crimson-noir": { skyTop: "#26060e", skyBot: "#6e1120", glow: "#e0344c", far: "#1e050b", mid: "#140307", ground: "#0c0204", fig: "#040101" },
  "faded-70s": { skyTop: "#a08a54", skyBot: "#cdb686", glow: "#efe0b0", far: "#645838", mid: "#4c422c", ground: "#332c20", fig: "#15120c" },
  "moonlight-blue": { skyTop: "#0c1730", skyBot: "#33497c", glow: "#cfd8ec", far: "#0a1228", mid: "#060c1c", ground: "#040814", fig: "#010306" },
  "nordic-winter": { skyTop: "#8298a8", skyBot: "#ccd5da", glow: "#eef2f4", far: "#566876", mid: "#404e58", ground: "#2c363e", fig: "#11161a" },
  "mediterranean-gold": { skyTop: "#427a9c", skyBot: "#e8bc6c", glow: "#ffe2a0", far: "#356078", mid: "#7e6038", ground: "#64492a", fig: "#241a0e" },
  "neon-night": { skyTop: "#120e2a", skyBot: "#341648", glow: "#e64cc8", far: "#0d0a20", mid: "#080616", ground: "#05040e", fig: "#020108", accent: "#46e0e8" },
  "milky-indie": { skyTop: "#7e8184", skyBot: "#bab8b2", glow: "#e6e2d8", far: "#54565a", mid: "#404244", ground: "#303234", fig: "#141517" },
  "sepia-prestige": { skyTop: "#4e351c", skyBot: "#96703e", glow: "#ffce8a", far: "#3a2b18", mid: "#291e10", ground: "#1a1108", fig: "#0a0703" },
  "urban-sodium": { skyTop: "#12222a", skyBot: "#6c4f1a", glow: "#d9a83c", far: "#0e1a20", mid: "#0a1216", ground: "#060d0e", fig: "#020505" },
};

const DRIFT = { from: "scale(1.05) translate(-6px, 3px)", to: "scale(1.12) translate(6px, -3px)", dur: 14 };

// ---- run --------------------------------------------------------------------

fs.mkdirSync("public/film", { recursive: true });

for (const m of CAMERA_MOVES) {
  fs.writeFileSync(`public/film/cam-${m.id}.svg`, cameraPoster(m));
}
for (const g of GRADES) {
  const p = GRADE_PALETTES[g.id];
  if (!p) throw new Error(`No palette for grade ${g.id}`);
  fs.writeFileSync(`public/film/grade-${g.id}.svg`, shell(p, scene(p), DRIFT));
}
console.log(`wrote ${CAMERA_MOVES.length} camera + ${GRADES.length} grade posters to public/film/`);
