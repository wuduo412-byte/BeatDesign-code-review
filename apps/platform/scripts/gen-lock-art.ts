// Generates the FeatureLock hero art as full-bleed SVG posters (zero API
// spend, unique per gated surface — the showcase clips stay exclusive to the
// landing/auth surfaces). 1600×900, palette + motif per feature, bloom,
// vignette and grain. Output: public/locks/{key}.svg
// Run: npx tsx scripts/gen-lock-art.ts
import fs from "node:fs";

const W = 1600;
const H = 900;

function lighten(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.min(255, Math.round(v + (255 - v) * f));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

type Lock = { key: string; c: [string, string, string]; motif: (a: string) => string };

const LOCKS: Lock[] = [
  {
    key: "video",
    c: ["#2b4a63", "#131f2c", "#080d13"],
    motif: (a) => `
      <rect x="560" y="250" width="480" height="300" rx="28" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="8"/>
      <path d="M760 340 L900 400 L760 460 Z" fill="${a}" fill-opacity=".9"/>
      <g stroke="#fff" stroke-opacity=".18" stroke-width="6">
        <path d="M520 210 h560 M520 590 h560"/>
        <path d="M560 210 v-40 M660 210 v-40 M760 210 v-40 M860 210 v-40 M960 210 v-40"/>
        <path d="M560 590 v40 M660 590 v40 M760 590 v40 M860 590 v40 M960 590 v40"/>
      </g>
      <circle cx="1250" cy="230" r="90" fill="${a}" fill-opacity=".25"/>`,
  },
  {
    key: "film",
    c: ["#4a3560", "#1d1527", "#0c0810"],
    motif: (a) => `
      <g transform="rotate(-8 560 330)">
        <rect x="420" y="300" width="440" height="60" fill="${a}" fill-opacity=".9"/>
        <rect x="420" y="240" width="440" height="60" fill="#000" fill-opacity=".6"/>
        <path d="M440 240 l60 60 M540 240 l60 60 M640 240 l60 60 M740 240 l60 60" stroke="#fff" stroke-opacity=".7" stroke-width="14"/>
        <rect x="420" y="360" width="440" height="200" rx="10" fill="#000" fill-opacity=".45" stroke="#fff" stroke-opacity=".3" stroke-width="5"/>
      </g>
      <circle cx="1180" cy="480" r="130" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="8"/>
      <circle cx="1180" cy="480" r="46" fill="${a}" fill-opacity=".6"/>
      <g fill="#fff" fill-opacity=".3">
        <circle cx="1180" cy="386" r="18"/><circle cx="1274" cy="480" r="18"/>
        <circle cx="1180" cy="574" r="18"/><circle cx="1086" cy="480" r="18"/>
      </g>`,
  },
  {
    key: "ugc",
    c: ["#5e3546", "#27151d", "#0f080b"],
    motif: (a) => `
      <rect x="660" y="180" width="280" height="540" rx="44" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="9"/>
      <rect x="740" y="200" width="120" height="18" rx="9" fill="#fff" fill-opacity=".3"/>
      <circle cx="800" cy="400" r="70" fill="${a}" fill-opacity=".85"/>
      <path d="M800 470 q-90 20 -90 120 l180 0 q0 -100 -90 -120 Z" fill="${a}" fill-opacity=".55"/>
      <path d="M980 300 q60 -10 80 40 M980 360 q40 -6 56 26" stroke="#fff" stroke-opacity=".4" stroke-width="8" fill="none" stroke-linecap="round"/>
      <circle cx="560" cy="620" r="10" fill="${a}"/><circle cx="600" cy="660" r="7" fill="${a}" fill-opacity=".7"/>`,
  },
  {
    key: "flows",
    c: ["#2f5a55", "#132422", "#080e0d"],
    motif: (a) => `
      <g stroke="#fff" stroke-opacity=".3" stroke-width="6" fill="none">
        <path d="M420 300 C 560 300, 560 450, 700 450"/>
        <path d="M420 600 C 560 600, 560 450, 700 450"/>
        <path d="M860 450 C 1000 450, 1000 340, 1140 340"/>
        <path d="M860 450 C 1000 450, 1000 560, 1140 560"/>
      </g>
      <rect x="300" y="256" width="120" height="88" rx="18" fill="#000" fill-opacity=".5" stroke="${a}" stroke-opacity=".8" stroke-width="5"/>
      <rect x="300" y="556" width="120" height="88" rx="18" fill="#000" fill-opacity=".5" stroke="#fff" stroke-opacity=".4" stroke-width="5"/>
      <rect x="700" y="406" width="160" height="88" rx="18" fill="${a}" fill-opacity=".8"/>
      <rect x="1140" y="296" width="120" height="88" rx="18" fill="#000" fill-opacity=".5" stroke="#fff" stroke-opacity=".4" stroke-width="5"/>
      <rect x="1140" y="516" width="120" height="88" rx="18" fill="#000" fill-opacity=".5" stroke="${a}" stroke-opacity=".8" stroke-width="5"/>`,
  },
  {
    key: "upscale",
    c: ["#5c4a2a", "#241d12", "#0e0b07"],
    motif: (a) => `
      <rect x="620" y="330" width="240" height="240" rx="16" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="7"/>
      <rect x="520" y="230" width="440" height="440" rx="20" fill="none" stroke="${a}" stroke-opacity=".75" stroke-width="7" stroke-dasharray="18 14"/>
      <g stroke="${a}" stroke-width="10" stroke-linecap="round" fill="none">
        <path d="M980 310 l90 -90 M1070 300 v-80 h-80"/>
        <path d="M500 590 l-90 90 M410 600 v80 h80"/>
      </g>
      <g stroke="#fff" stroke-opacity=".14" stroke-width="4">
        <path d="M300 450 h1000 M800 150 v600"/>
      </g>`,
  },
];

function poster(l: Lock): string {
  const [c0, c1, c2] = l.c;
  const acc = lighten(c0, 0.45);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${lighten(c0, 0.1)}"/><stop offset=".55" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
  </linearGradient>
  <radialGradient id="glow" cx=".7" cy=".05" r="1">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".18"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="vig" cx=".5" cy=".5" r=".9">
    <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/>
  </radialGradient>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.05"/></feComponentTransfer><feComposite operator="over" in2="SourceGraphic"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>
${l.motif(acc)}
<rect width="${W}" height="${H}" fill="url(#vig)"/>
<rect width="${W}" height="${H}" fill="#fff" opacity=".04" filter="url(#grain)"/>
</svg>`;
}

fs.mkdirSync("public/locks", { recursive: true });
for (const l of LOCKS) fs.writeFileSync(`public/locks/${l.key}.svg`, poster(l));
console.log(`wrote ${LOCKS.length} lock posters to public/locks/`);
