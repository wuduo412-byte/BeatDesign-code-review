// Setting preset library — where the ad takes place. Categories mirror the
// market taxonomy (Everyday / Epic). Each setting contributes three prompt
// blocks: scene prose, a Lighting: section and an Ambient: section — all
// distilled from the reverse-engineered Marketing Studio prompt dump.

export type SettingCategory = "Everyday" | "Epic";

export type SettingPreset = {
  id: string;
  label: string;
  category: SettingCategory;
  blurb: string;
  useFor: string; // hover reveal
  prose: string; // where the creator is (scene block)
  lighting: string;
  ambient: string;
  grad: string; // preset card background
};

export const SETTINGS: SettingPreset[] = [
  // ---------------- Everyday ----------------
  {
    id: "bedroom",
    label: "Sunlit Bedroom",
    category: "Everyday",
    blurb: "Lived-in, soft window light",
    useFor: "The default trust machine — skincare, fashion, lifestyle, anything 'talking to a friend'.",
    prose:
      "a bright lived-in bedroom by a window — unmade bed, plants and posters on the walls, everyday clutter that feels real",
    lighting:
      "Soft natural daylight from the window on one side, slightly uneven exposure, gentle warm tones, no ring light.",
    ambient: "Quiet bedroom atmosphere, distant outdoor birds through the window, faint fabric rustle.",
    grad: "linear-gradient(135deg,#54452f 0%,#221c13 60%,#0d0b07 100%)",
  },
  {
    id: "kitchen",
    label: "Morning Kitchen",
    category: "Everyday",
    blurb: "Morning sun, wooden island",
    useFor: "Food & drink, appliances, supplements, family products.",
    prose:
      "a bright modern kitchen with morning sunlight, a wooden island, indoor plants and a few everyday items on the counter",
    lighting: "Warm morning sunlight through the window mixed with soft overhead light, natural shadows.",
    ambient: "Kitchen room tone — fridge hum, distant street sounds, the occasional clink of dishes.",
    grad: "linear-gradient(135deg,#5e5432 0%,#262114 60%,#0e0c08 100%)",
  },
  {
    id: "bathroom",
    label: "Marble Bath",
    category: "Everyday",
    blurb: "Clean vanity, routine energy",
    useFor: "Skincare, haircare, grooming, wellness routines.",
    prose:
      "a stylish modern bathroom with a marble vanity, glass shower, brushed fixtures, a hand towel and a sprig of eucalyptus",
    lighting: "Soft natural daylight mixed with warm sconce light, gentle and flattering, slightly imperfect.",
    ambient: "Natural bathroom acoustics — slight echo, a soft tap drip, quiet room tone.",
    grad: "linear-gradient(135deg,#3f5258 0%,#1a2225 60%,#0a0e0f 100%)",
  },
  {
    id: "gym",
    label: "Neon Gym",
    category: "Everyday",
    blurb: "Weights, mirrors, neon accents",
    useFor: "Fitness gear, wearables, hydration, activewear, supplements.",
    prose:
      "a moody modern gym — weight racks and equipment blurred behind, big mirrors, a subtle neon glow",
    lighting: "Warm overhead gym lighting with gentle rim light on hair and shoulders, mirror reflections adding depth.",
    ambient: "Low gym hum, distant treadmill whir, faint clink of weights, muffled bass-heavy music far away.",
    grad: "linear-gradient(135deg,#37455e 0%,#161c27 60%,#0a0c11 100%)",
  },
  {
    id: "car",
    label: "Front Seat",
    category: "Everyday",
    blurb: "Front-seat confessional",
    useFor: "Hot takes, honest reviews, before-the-errand energy — the most native UGC frame on earth.",
    prose:
      "the front seat of a parked car, seatbelt off, daylight through the windshield, a normal everyday interior",
    lighting: "Bright natural daylight through the windshield, slightly blown highlights, honest and unpolished.",
    ambient: "Muffled street sounds through the glass, the occasional passing car, close dry acoustics.",
    grad: "linear-gradient(135deg,#4a4a52 0%,#1e1e23 60%,#0c0c0f 100%)",
  },
  {
    id: "street",
    label: "Sidewalk",
    category: "Everyday",
    blurb: "Busy street energy",
    useFor: "Street interviews, on-the-go products, snacks, tech.",
    prose:
      "a busy city sidewalk — storefronts, parked cars and pedestrians passing in the background",
    lighting: "Open daylight with soft clouds, natural contrast, no artificial light.",
    ambient: "Street ambience — traffic, footsteps, distant chatter and a far-off siren.",
    grad: "linear-gradient(135deg,#4f5560 0%,#1f2226 60%,#0c0d0f 100%)",
  },
  {
    id: "cafe",
    label: "Corner Café",
    category: "Everyday",
    blurb: "Espresso-bar warmth",
    useFor: "Lifestyle brands, books/apps, drinks, fashion accessories.",
    prose:
      "a cozy café table by the window — an espresso cup, warm wood, soft bokeh of people and machines behind",
    lighting: "Warm window daylight with golden interior tones, soft shadows across the table.",
    ambient: "Espresso machine hisses, low café chatter, cups on saucers, a chair scrape.",
    grad: "linear-gradient(135deg,#5e4630 0%,#251c13 60%,#0e0b07 100%)",
  },
  {
    id: "airport",
    label: "Gate 22",
    category: "Everyday",
    blurb: "Travel-day realism",
    useFor: "Luggage, travel gear, comfort products, tech.",
    prose:
      "a cozy airport gate lounge — rows of seats, big terminal windows, travelers and rolling suitcases in the background",
    lighting: "Warm interior tungsten mixed with cool daylight from the terminal windows, soft rim light.",
    ambient: "Muffled airport announcements, distant gate chatter, rolling luggage wheels.",
    grad: "linear-gradient(135deg,#3d4a63 0%,#181e29 60%,#0a0c11 100%)",
  },
  {
    id: "studio",
    label: "Studio White",
    category: "Everyday",
    blurb: "High-key e-commerce look",
    useFor: "Jewelry, cosmetics, product-forward ads where crisp detail beats authenticity.",
    prose:
      "a neutral bright studio background with a clean, sharp e-commerce look, waist-up framing",
    lighting: "High-key even lighting, vibrant colors, sharp focus on the creator and the product.",
    ambient: "Near-silent studio room tone with a subtle, tasteful music bed kept low under the voice.",
    grad: "linear-gradient(135deg,#6e6e72 0%,#2c2c2e 60%,#101011 100%)",
  },

  // ---------------- Epic ----------------
  {
    id: "volcano-rim",
    label: "Lava Fields",
    category: "Epic",
    blurb: "Lava, sparks, heat haze",
    useFor: "Extreme claims, heat/cold products, maximum absurdity with a straight face.",
    prose:
      "the rocky ledge of an active volcano — glowing lava churning below, smoke, heat haze and floating sparks",
    lighting: "Dramatic warm orange-red light from the lava under-lighting the face, cool ambient daylight above, strong rim light on hair.",
    ambient: "Deep volcanic rumble, occasional lava pop and hiss, wind across the crater rim.",
    grad: "linear-gradient(135deg,#7a2f14 0%,#33130a 60%,#120705 100%)",
  },
  {
    id: "skydive",
    label: "Free Fall",
    category: "Epic",
    blurb: "10,000 feet of freefall",
    useFor: "The ultimate pattern interrupt — pair with the FreeFall hook.",
    prose:
      "mid-skydive freefall from 10,000 feet — open blue sky, clouds rushing past, the ground patchwork far below",
    lighting: "Brilliant high-altitude daylight, hard sun, deep blue sky gradients.",
    ambient: "Roaring wind, flapping fabric, muffled shout-level voices.",
    grad: "linear-gradient(135deg,#2b5a8a 0%,#12263a 60%,#080f16 100%)",
  },
  {
    id: "underwater",
    label: "Deep Blue",
    category: "Epic",
    blurb: "Sunbeams through blue",
    useFor: "Waterproof claims, dreamy beauty shots, anything 'impossible'.",
    prose:
      "underwater in clear blue water — sunbeams cutting down from the surface, bubbles drifting up, hair floating weightless",
    lighting: "Soft blue volumetric light from above, gentle caustics playing across skin and product.",
    ambient: "Muffled underwater hush, slow bubble streams, a distant deep thrum.",
    grad: "linear-gradient(135deg,#1e5a6e 0%,#0d2630 60%,#060f13 100%)",
  },
  {
    id: "desert-highway",
    label: "Route 66",
    category: "Epic",
    blurb: "Golden-hour convertible cruise",
    useFor: "Cool-factor lifestyle ads — pair with the Car roof hook.",
    prose:
      "an empty desert highway at golden hour — open mesas, warm orange sky, road lines blurring past a vintage convertible",
    lighting: "Warm golden-hour sun from a low side angle, long shadows, strong rim light, soft amber glow on skin.",
    ambient: "Open desert wind, faint engine hum, tire-on-asphalt hiss — no other traffic.",
    grad: "linear-gradient(135deg,#8a5a24 0%,#3a2410 60%,#140d06 100%)",
  },
  {
    id: "rooftop",
    label: "Blue Hour",
    category: "Epic",
    blurb: "City skyline, string lights",
    useFor: "Premium lifestyle, drinks, fashion — aspirational but still handheld.",
    prose:
      "a city rooftop at dusk — skyline glowing behind, string lights overhead, a soft breeze moving hair and clothes",
    lighting: "Blue-hour ambient light with warm string-light glow on the face, city bokeh behind.",
    ambient: "Distant city hum, faint rooftop breeze, a far-off horn.",
    grad: "linear-gradient(135deg,#3a3560 0%,#171527 60%,#0a0910 100%)",
  },
];

export const SETTING_CATEGORIES: SettingCategory[] = ["Everyday", "Epic"];

export function settingById(id: string): SettingPreset {
  return SETTINGS.find((s) => s.id === id) ?? SETTINGS.find((s) => s.id === "bedroom")!;
}
