// Generates the UGC Lab preset artwork as static SVG posters (zero API spend,
// license-free). One stylized "film still" per viral hook + scene: palette
// from the preset's gradient, a vector scene motif, light bloom, vignette and
// film grain. Output: public/ugc/{hook|scene}-{id}.svg
// Run: npx tsx scripts/gen-ugc-art.ts
import fs from "node:fs";
import { HOOKS } from "@/lib/ugc/hooks";
import { SETTINGS } from "@/lib/ugc/settings";

const W = 640;
const H = 400;

function hexes(grad: string): [string, string, string] {
  const m = grad.match(/#[0-9a-fA-F]{6}/g) ?? ["#333333", "#1a1a1a", "#0a0a0a"];
  return [m[0], m[1] ?? m[0], m[2] ?? m[1] ?? m[0]];
}
function lighten(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.min(255, Math.round(v + (255 - v) * f));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

// Motifs: minimal vector scenes drawn in soft white + a palette accent.
// (ink = low-opacity white stroke; acc = accent fill.)
const MOTIFS: Record<string, (acc: string) => string> = {
  // ---- hooks ----
  "camera-bump": (a) => `
    <g transform="rotate(-9 320 190)">
      <rect x="230" y="140" width="180" height="110" rx="18" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5"/>
      <circle cx="320" cy="195" r="38" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5"/>
      <circle cx="320" cy="195" r="18" fill="${a}" fill-opacity=".8"/>
      <rect x="252" y="122" width="44" height="20" rx="6" fill="#fff" fill-opacity=".35"/>
    </g>
    <path d="M430 120 l36 -18 M438 150 l40 -8 M430 180 l34 8" stroke="${a}" stroke-width="6" stroke-linecap="round" opacity=".8"/>`,
  "backflip-fail": (a) => `
    <path d="M180 260 q140 -190 300 -30" fill="none" stroke="${a}" stroke-width="6" stroke-dasharray="2 16" stroke-linecap="round" opacity=".9"/>
    <g transform="rotate(140 330 150)">
      <circle cx="330" cy="130" r="16" fill="#fff" fill-opacity=".7"/>
      <path d="M330 146 l0 44 M330 160 l-26 18 M330 160 l26 12 M330 190 l-20 30 M330 190 l24 28" stroke="#fff" stroke-opacity=".7" stroke-width="7" stroke-linecap="round"/>
    </g>
    <path d="M170 300 h300" stroke="#fff" stroke-opacity=".25" stroke-width="5" stroke-linecap="round"/>`,
  freefall: (a) => `
    <ellipse cx="150" cy="110" rx="70" ry="24" fill="#fff" fill-opacity=".16"/>
    <ellipse cx="480" cy="80" rx="90" ry="28" fill="#fff" fill-opacity=".12"/>
    <path d="M240 60 v90 M320 40 v120 M400 70 v80" stroke="#fff" stroke-opacity=".2" stroke-width="4" stroke-linecap="round"/>
    <g transform="rotate(18 320 230)">
      <circle cx="320" cy="205" r="15" fill="#fff" fill-opacity=".75"/>
      <path d="M320 220 l0 44 M320 232 l-30 -14 M320 232 l30 -14 M320 264 l-22 26 M320 264 l22 26" stroke="#fff" stroke-opacity=".75" stroke-width="7" stroke-linecap="round"/>
    </g>
    <circle cx="320" cy="240" r="86" fill="none" stroke="${a}" stroke-opacity=".5" stroke-width="3" stroke-dasharray="4 12"/>`,
  "product-hit": (a) => `
    <path d="M110 150 q120 10 210 44" stroke="${a}" stroke-width="6" stroke-dasharray="3 14" stroke-linecap="round" fill="none" opacity=".9"/>
    <g transform="rotate(14 360 220)">
      <rect x="320" y="180" width="86" height="86" rx="12" fill="${a}" fill-opacity=".85"/>
      <rect x="320" y="212" width="86" height="12" fill="#fff" fill-opacity=".4"/>
    </g>
    <g stroke="#fff" stroke-opacity=".7" stroke-width="5" stroke-linecap="round">
      <path d="M418 158 l16 -22 M446 196 l26 -10 M436 172 l22 -18"/>
    </g>`,
  "object-mic": (a) => `
    <g transform="rotate(-16 320 200)">
      <circle cx="320" cy="140" r="42" fill="${a}" fill-opacity=".85"/>
      <path d="M292 128 q28 24 56 0 M296 148 q24 20 48 0" stroke="#0008" stroke-width="4" fill="none"/>
      <rect x="306" y="182" width="28" height="96" rx="12" fill="#fff" fill-opacity=".55"/>
    </g>
    <path d="M410 96 l10 -26 M436 128 l24 -12 M428 108 l18 -20" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round"/>`,
  blizzard: (a) => `
    <g stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round">
      <path d="M80 90 l460 130 M60 160 l480 120 M120 60 l420 150"/>
    </g>
    <g fill="#fff" fill-opacity=".8">
      <circle cx="160" cy="120" r="7"/><circle cx="260" cy="90" r="5"/><circle cx="360" cy="140" r="8"/>
      <circle cx="440" cy="100" r="5"/><circle cx="520" cy="170" r="7"/><circle cx="210" cy="200" r="5"/>
    </g>
    <rect x="360" y="210" width="120" height="90" rx="12" fill="${a}" fill-opacity=".8"/>
    <path d="M360 250 h120" stroke="#fff" stroke-opacity=".4" stroke-width="5"/>`,
  volcano: (a) => `
    <path d="M120 330 L300 110 L360 170 L520 330 Z" fill="#000" fill-opacity=".45"/>
    <path d="M280 132 q30 -22 66 8 l-20 34 q-16 -12 -30 0 Z" fill="${a}" fill-opacity=".95"/>
    <g fill="${a}">
      <circle cx="300" cy="92" r="6"/><circle cx="342" cy="76" r="4"/><circle cx="368" cy="108" r="5"/>
    </g>
    <path d="M310 170 q6 60 -14 160 M340 176 q18 66 40 150" stroke="${a}" stroke-opacity=".8" stroke-width="7" stroke-linecap="round" fill="none"/>`,
  "car-roof": (a) => `
    <circle cx="500" cy="110" r="44" fill="${a}" fill-opacity=".9"/>
    <g fill="#000" fill-opacity=".5">
      <path d="M150 250 q60 -44 170 -44 q90 0 150 44 l0 30 l-320 0 Z"/>
    </g>
    <circle cx="230" cy="286" r="22" fill="#000" fill-opacity=".65" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>
    <circle cx="410" cy="286" r="22" fill="#000" fill-opacity=".65" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>
    <path d="M80 330 h480 M120 352 h60 M240 352 h60 M360 352 h60" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>`,
  "cozy-review": (a) => `
    <rect x="150" y="200" width="280" height="90" rx="26" fill="#000" fill-opacity=".4" stroke="#fff" stroke-opacity=".4" stroke-width="4"/>
    <rect x="130" y="180" width="60" height="110" rx="24" fill="#000" fill-opacity=".45"/>
    <rect x="390" y="180" width="60" height="110" rx="24" fill="#000" fill-opacity=".45"/>
    <circle cx="500" cy="120" r="34" fill="${a}" fill-opacity=".9"/>
    <path d="M500 154 v60" stroke="#fff" stroke-opacity=".5" stroke-width="5"/>`,
  "tilt-reveal": (a) => `
    <path d="M170 200 q150 -110 300 0 q-150 110 -300 0 Z" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5"/>
    <circle cx="320" cy="200" r="44" fill="${a}" fill-opacity=".85"/>
    <circle cx="320" cy="200" r="18" fill="#000" fill-opacity=".7"/>
    <circle cx="306" cy="186" r="7" fill="#fff" fill-opacity=".9"/>`,
  "mirror-selfie": (a) => `
    <rect x="220" y="80" width="200" height="240" rx="16" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5"/>
    <g stroke="${a}" stroke-width="10" stroke-linecap="round">
      <path d="M258 250 h124"/>
    </g>
    <circle cx="250" cy="250" r="20" fill="${a}" fill-opacity=".9"/>
    <circle cx="390" cy="250" r="20" fill="${a}" fill-opacity=".9"/>
    <rect x="300" y="120" width="40" height="72" rx="10" fill="#fff" fill-opacity=".35"/>`,
  "asmr-unbox": (a) => `
    <g transform="translate(240 150)">
      <rect x="0" y="60" width="160" height="90" rx="10" fill="${a}" fill-opacity=".85"/>
      <path d="M0 60 l-44 -34 M160 60 l44 -34" stroke="${a}" stroke-width="12" stroke-linecap="round"/>
    </g>
    <path d="M170 130 q-24 30 0 60 M140 110 q-40 50 0 100" stroke="#fff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M470 130 q24 30 0 60 M500 110 q40 50 0 100" stroke="#fff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  "try-on": (a) => `
    <path d="M320 90 q0 -22 22 -22 M250 130 l70 -30 l70 30" stroke="#fff" stroke-opacity=".6" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M250 130 l-30 50 l40 20 l0 110 l120 0 l0 -110 l40 -20 l-30 -50 q-35 26 -70 26 q-35 0 -70 -26 Z" fill="${a}" fill-opacity=".8"/>`,
  tutorial: (a) => `
    <circle cx="320" cy="160" r="56" fill="${a}" fill-opacity=".85"/>
    <rect x="300" y="216" width="40" height="26" rx="8" fill="#fff" fill-opacity=".5"/>
    <g stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round">
      <path d="M320 70 v-26 M250 90 l-20 -20 M390 90 l20 -20 M232 160 h-30 M408 160 h30"/>
    </g>
    <path d="M200 300 l24 24 l44 -48" stroke="#fff" stroke-opacity=".8" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M380 290 l40 40 M420 290 l-40 40" stroke="#fff" stroke-opacity=".45" stroke-width="8" stroke-linecap="round"/>`,
  "street-interview": (a) => `
    <circle cx="230" cy="140" r="30" fill="#fff" fill-opacity=".55"/>
    <circle cx="410" cy="140" r="30" fill="#fff" fill-opacity=".35"/>
    <rect x="170" y="220" width="120" height="66" rx="8" fill="${a}" fill-opacity=".85"/>
    <path d="M170 244 h120 M230 220 v66" stroke="#0008" stroke-width="4"/>
    <rect x="360" y="212" width="90" height="74" rx="10" fill="#000" fill-opacity=".5" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>
    <path d="M360 240 h90" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>
    <text x="405" y="266" font-size="26" fill="#fff" fill-opacity=".8" text-anchor="middle" font-family="monospace">?</text>`,
  "couple-skit": (a) => `
    <g transform="rotate(-12 260 220)"><rect x="230" y="160" width="60" height="110" rx="12" fill="${a}" fill-opacity=".85"/></g>
    <g transform="rotate(12 380 220)"><rect x="350" y="160" width="60" height="110" rx="12" fill="#fff" fill-opacity=".45"/></g>
    <g stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round">
      <path d="M320 130 l0 -18 M300 140 l-12 -16 M340 140 l12 -16"/>
    </g>`,

  // ---- scenes ----
  bedroom: (a) => `
    <rect x="360" y="70" width="150" height="150" rx="8" fill="${a}" fill-opacity=".28"/>
    <path d="M360 145 h150 M435 70 v150" stroke="#fff" stroke-opacity=".4" stroke-width="4"/>
    <path d="M360 220 L240 340 h270 Z" fill="${a}" fill-opacity=".14"/>
    <rect x="120" y="250" width="240" height="70" rx="14" fill="#000" fill-opacity=".45"/>
    <rect x="140" y="228" width="70" height="30" rx="10" fill="#fff" fill-opacity=".4"/>`,
  kitchen: (a) => `
    <rect x="160" y="220" width="320" height="100" rx="10" fill="#000" fill-opacity=".45"/>
    <rect x="160" y="220" width="320" height="14" fill="#fff" fill-opacity=".3"/>
    <path d="M250 190 q0 -30 34 -30 h20" stroke="#fff" stroke-opacity=".55" stroke-width="6" fill="none" stroke-linecap="round"/>
    <circle cx="330" cy="196" r="20" fill="${a}" fill-opacity=".85"/>
    <path d="M480 80 l-30 60 M510 96 l-36 50 M450 70 l-24 64" stroke="${a}" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>`,
  bathroom: (a) => `
    <circle cx="320" cy="160" r="62" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="6"/>
    <rect x="200" y="250" width="240" height="20" rx="8" fill="#fff" fill-opacity=".35"/>
    <g stroke="#fff" stroke-opacity=".16" stroke-width="3">
      <path d="M80 90 h480 M80 140 h480 M80 190 h480 M80 240 h480"/>
      <path d="M160 60 v280 M280 60 v280 M400 60 v280 M520 60 v280"/>
    </g>
    <circle cx="460" cy="120 " r="18" fill="${a}" fill-opacity=".8"/>`,
  gym: (a) => `
    <g stroke="#fff" stroke-opacity=".7" stroke-width="10" stroke-linecap="round">
      <path d="M200 210 h240"/>
    </g>
    <rect x="160" y="176" width="34" height="68" rx="10" fill="${a}" fill-opacity=".9"/>
    <rect x="446" y="176" width="34" height="68" rx="10" fill="${a}" fill-opacity=".9"/>
    <rect x="128" y="188" width="22" height="44" rx="8" fill="#fff" fill-opacity=".5"/>
    <rect x="490" y="188" width="22" height="44" rx="8" fill="#fff" fill-opacity=".5"/>
    <path d="M100 320 h440" stroke="${a}" stroke-opacity=".7" stroke-width="4"/>`,
  car: (a) => `
    <path d="M120 120 L520 120 L470 260 L170 260 Z" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5"/>
    <path d="M170 260 h300 v40 h-300 Z" fill="#000" fill-opacity=".5"/>
    <circle cx="250" cy="330" r="26" fill="none" stroke="${a}" stroke-width="8"/>
    <path d="M250 330 l16 -18" stroke="${a}" stroke-width="8" stroke-linecap="round"/>`,
  street: (a) => `
    <g fill="#000" fill-opacity=".5">
      <rect x="90" y="90" width="80" height="180"/><rect x="190" y="60" width="90" height="210"/>
      <rect x="300" y="110" width="70" height="160"/><rect x="390" y="70" width="100" height="200"/>
    </g>
    <g fill="${a}" fill-opacity=".7">
      <rect x="205" y="80" width="14" height="14"/><rect x="235" y="110" width="14" height="14"/>
      <rect x="405" y="90" width="14" height="14"/><rect x="440" y="130" width="14" height="14"/>
    </g>
    <g stroke="#fff" stroke-opacity=".5" stroke-width="10">
      <path d="M120 330 h50 M210 330 h50 M300 330 h50 M390 330 h50"/>
    </g>`,
  cafe: (a) => `
    <path d="M250 180 h140 v70 q0 40 -70 40 q-70 0 -70 -40 Z" fill="${a}" fill-opacity=".85"/>
    <path d="M390 196 q40 6 0 44" stroke="${a}" stroke-width="9" fill="none" stroke-linecap="round"/>
    <path d="M290 150 q-10 -20 8 -34 M330 150 q-10 -20 8 -34" stroke="#fff" stroke-opacity=".55" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M200 310 h240" stroke="#fff" stroke-opacity=".4" stroke-width="6" stroke-linecap="round"/>`,
  airport: (a) => `
    <path d="M200 240 L420 140 q26 -10 30 6 q2 12 -22 22 L240 260 l60 40 l-34 12 l-80 -44 Z" fill="#fff" fill-opacity=".55"/>
    <g stroke="#fff" stroke-opacity=".2" stroke-width="3">
      <path d="M80 90 h480 M80 300 h480"/>
      <path d="M140 90 v210 M240 90 v210 M340 90 v210 M440 90 v210"/>
    </g>
    <circle cx="500" cy="110" r="20" fill="${a}" fill-opacity=".8"/>`,
  studio: (a) => `
    <path d="M120 340 q200 -60 400 0 Z" fill="#fff" fill-opacity=".12"/>
    <rect x="150" y="90" width="90" height="64" rx="8" transform="rotate(-18 195 122)" fill="#fff" fill-opacity=".5"/>
    <rect x="400" y="90" width="90" height="64" rx="8" transform="rotate(18 445 122)" fill="#fff" fill-opacity=".5"/>
    <path d="M195 158 v70 M445 158 v70" stroke="#fff" stroke-opacity=".45" stroke-width="6"/>
    <circle cx="320" cy="230" r="46" fill="${a}" fill-opacity=".7"/>`,
  "volcano-rim": (a) => `
    <path d="M100 340 L290 120 L350 180 L540 340 Z" fill="#000" fill-opacity=".5"/>
    <path d="M270 140 q36 -26 78 6 l-22 40 q-18 -14 -36 0 Z" fill="${a}" fill-opacity=".95"/>
    <g fill="${a}"><circle cx="300" cy="100" r="6"/><circle cx="350" cy="84" r="4"/><circle cx="380" cy="116" r="5"/></g>
    <path d="M60 350 h520" stroke="${a}" stroke-opacity=".6" stroke-width="5"/>`,
  skydive: (a) => `
    <ellipse cx="170" cy="120" rx="80" ry="26" fill="#fff" fill-opacity=".2"/>
    <ellipse cx="470" cy="90" rx="100" ry="30" fill="#fff" fill-opacity=".14"/>
    <path d="M60 320 q260 -70 520 0" stroke="#fff" stroke-opacity=".4" stroke-width="5" fill="none"/>
    <g fill="${a}" fill-opacity=".5">
      <path d="M300 170 l40 0 l-20 34 Z"/>
    </g>
    <path d="M240 60 v70 M320 40 v100 M400 66 v60" stroke="#fff" stroke-opacity=".22" stroke-width="4" stroke-linecap="round"/>`,
  underwater: (a) => `
    <path d="M180 40 L240 340 M320 40 L340 340 M460 40 L420 340" stroke="#fff" stroke-opacity=".14" stroke-width="26"/>
    <g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4">
      <circle cx="220" cy="250" r="10"/><circle cx="260" cy="190" r="7"/><circle cx="300" cy="140" r="12"/>
      <circle cx="360" cy="230" r="8"/><circle cx="410" cy="170" r="10"/>
    </g>
    <path d="M100 330 q60 -18 120 0 q60 18 120 0 q60 -18 120 0" stroke="${a}" stroke-opacity=".6" stroke-width="5" fill="none"/>`,
  "desert-highway": (a) => `
    <circle cx="320" cy="140" r="52" fill="${a}" fill-opacity=".9"/>
    <path d="M80 250 h140 v-40 h30 v40 h60" stroke="#000" stroke-opacity=".5" stroke-width="0" fill="#000" fill-opacity=".4"/>
    <path d="M240 340 L320 200 L400 340 Z" fill="#000" fill-opacity=".5"/>
    <path d="M320 340 v-24 M320 296 v-20 M320 256 v-16" stroke="#fff" stroke-opacity=".7" stroke-width="6" stroke-linecap="round"/>`,
  rooftop: (a) => `
    <g fill="#000" fill-opacity=".5">
      <rect x="80" y="200" width="70" height="140"/><rect x="170" y="160" width="90" height="180"/>
      <rect x="290" y="220" width="60" height="120"/><rect x="370" y="140" width="100" height="200"/><rect x="490" y="190" width="70" height="150"/>
    </g>
    <path d="M100 120 q220 90 440 -10" stroke="#fff" stroke-opacity=".4" stroke-width="4" fill="none"/>
    <g fill="${a}">
      <circle cx="160" cy="140" r="6"/><circle cx="240" cy="158" r="6"/><circle cx="320" cy="164" r="6"/>
      <circle cx="400" cy="152" r="6"/><circle cx="480" cy="128" r="6"/>
    </g>`,
};

function poster(id: string, grad: string): string {
  const [c0, c1, c2] = hexes(grad);
  const acc = lighten(c0, 0.45);
  const motif = (MOTIFS[id] ?? (() => ""))(acc);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${lighten(c0, 0.12)}"/><stop offset=".55" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
  </linearGradient>
  <radialGradient id="glow" cx=".72" cy=".08" r="1">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".22"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="vig" cx=".5" cy=".5" r=".85">
    <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
  </radialGradient>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer><feComposite operator="over" in2="SourceGraphic"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>
${motif}
<rect width="${W}" height="${H}" fill="url(#vig)"/>
<rect width="${W}" height="${H}" fill="#fff" opacity=".04" filter="url(#grain)"/>
</svg>`;
}

fs.mkdirSync("public/ugc", { recursive: true });
let n = 0;
for (const h of HOOKS) {
  fs.writeFileSync(`public/ugc/hook-${h.id}.svg`, poster(h.id, h.grad));
  n++;
}
for (const s of SETTINGS) {
  fs.writeFileSync(`public/ugc/scene-${s.id}.svg`, poster(s.id, s.grad));
  n++;
}
const missing = [...HOOKS.map((h) => h.id), ...SETTINGS.map((s) => s.id)].filter((id) => !MOTIFS[id]);
console.log(`wrote ${n} posters to public/ugc/${missing.length ? ` — MISSING MOTIFS: ${missing.join(", ")}` : ""}`);
