// Cinematic color-grade library. Sourced from the user's grading prompt
// library (18 grades, each with a full prompt-injection block + use cases),
// adapted from "film still" to motion language. `prompt` is injected verbatim
// into the COLOR GRADE section of the compiled film prompt; `cssFilter`
// approximates the grade live on the user's start frame in the picker.

export type ColorGrade = {
  id: string;
  label: string;
  hint: string; // one-liner under the label
  useFor: string; // hover reveal — best use cases
  prompt: string;
  cssFilter: string;
};

export const GRADE_NONE: ColorGrade = {
  id: "none",
  label: "No grade",
  hint: "The model's natural color",
  useFor: "Let the start frame and scene set the palette.",
  prompt: "",
  cssFilter: "none",
};

export const GRADES: ColorGrade[] = [
  GRADE_NONE,
  {
    id: "cyan-density",
    label: "European Neo-Noir",
    hint: "Cool cyan shadows, muted amber",
    useFor: "Paris, London, Berlin, winter streets, loneliness, surveillance, phone calls, crime, psychological drama, urban mystery.",
    prompt:
      "Cinematic 35mm film footage, cool cyan-teal shadows, muted amber and dirty beige highlights, heavily desaturated color palette, deep crushed blacks, dense contrast, soft highlight rolloff, slightly underexposed, subtle green-cyan cast in the midtones, restrained warm skin tones, atmospheric haze, fine analog film grain, subtle halation around practical lights, Kodak Vision3-inspired color science, European neo-noir drama, no HDR, no vivid colors.",
    cssFilter: "contrast(1.2) saturate(0.55) brightness(0.88) sepia(0.25) hue-rotate(155deg)",
  },
  {
    id: "teal-orange",
    label: "Classic Teal & Orange",
    hint: "Blockbuster complementary contrast",
    useFor: "Action, sports, cars, luxury advertising, heroic characters, blockbuster scenes, high-energy urban footage, premium campaigns.",
    prompt:
      "Modern cinematic blockbuster color grade, deep teal and blue-green shadows, warm amber and orange highlights, natural warm skin tone separation, strong complementary color contrast, rich blacks, controlled saturation, crisp tonal separation, luminous highlights, refined digital cinema color science, polished Hollywood feature film finish, restrained film grain, no flat lighting, no washed-out colors.",
    cssFilter: "contrast(1.18) saturate(1.25) hue-rotate(-8deg)",
  },
  {
    id: "desert-amber",
    label: "Desert Amber",
    hint: "Monumental heat, burnt orange",
    useFor: "Deserts, supercars, westerns, Middle East settings, dystopian worlds, heat, power, scale, epic landscapes, monumental architecture.",
    prompt:
      "Monochromatic cinematic amber color grade, burnt orange atmosphere, ochre and sand-colored midtones, deep warm brown shadows, pale golden highlights, intense dry heat haze, muted blue tones, dusty low-chroma palette, dense contrast, sun-bleached textures, soft highlight rolloff, subtle analog film grain, monumental desert cinema aesthetic, epic large-format feature film look, no vivid greens, no clean digital whites, no HDR.",
    cssFilter: "sepia(0.55) saturate(1.2) contrast(1.15) brightness(1.02)",
  },
  {
    id: "emerald-anxiety",
    label: "Green Noir",
    hint: "Sickly fluorescents, paranoia",
    useFor: "Subways, hospitals, offices at night, underground spaces, paranoia, crime, techno-thrillers, surveillance rooms, institutional interiors.",
    prompt:
      "Psychological thriller color grade, deep emerald and green-cyan shadows, cold fluorescent midtones, muted and slightly sickly skin tones, dirty neutral highlights, dense green-black shadow detail, restrained saturation, subtle yellow-green contamination in practical lighting, hard tonal separation, slightly underexposed image, oppressive atmosphere, fine 35mm film grain, institutional lighting aesthetic, European crime thriller cinematography, no bright clean whites, no vivid colors.",
    cssFilter: "sepia(0.3) hue-rotate(60deg) saturate(0.8) contrast(1.2) brightness(0.85)",
  },
  {
    id: "warm-kodak",
    label: "Warm Kodak Memory",
    hint: "Golden nostalgia, soft film warmth",
    useFor: "Romance, childhood memories, road trips, friendships, Italy, summer, family, coming-of-age stories, nostalgic travel.",
    prompt:
      "Warm nostalgic 35mm film color grade, creamy ivory highlights, soft golden skin tones, muted reds and faded coral accents, subtle olive-green shadows, warm neutral midtones, gentle contrast, lifted but rich blacks, soft highlight rolloff, natural color fading, delicate film grain, subtle halation, Kodak film print-inspired warmth, intimate memory-like atmosphere, romantic humanist cinema, no HDR, no clinical digital sharpness, no overly saturated colors.",
    cssFilter: "sepia(0.28) saturate(1.05) contrast(0.95) brightness(1.06)",
  },
  {
    id: "bleach-bypass",
    label: "Bleach Bypass",
    hint: "Silver-grey, brutal contrast",
    useFor: "War, crime, boxing, military scenes, riots, brutal urban imagery, raw masculinity, industrial scenes, conflict.",
    prompt:
      "Bleach bypass-inspired cinematic grade, heavily desaturated colors, silver-grey midtones, aggressive contrast, metallic highlights, deep crushed blacks, minimal color separation, cold neutral shadows, hard texture, dense image structure, restrained skin saturation, gritty film grain, harsh tonal compression, slightly underexposed, severe dramatic atmosphere, war-film and crime-thriller cinematography, no glossy commercial colors, no soft pastel tones, no HDR.",
    cssFilter: "saturate(0.25) contrast(1.45) brightness(0.95)",
  },
  {
    id: "pastel-auteur",
    label: "Pastel Auteur",
    hint: "Curated pastels, art-film symmetry",
    useFor: "Fashion, symmetrical compositions, hotels, stylized cafés, quirky characters, editorial scenes, architecture, art films.",
    prompt:
      "Stylized auteur cinema color grade, soft pastel cyan, faded coral, muted mustard, dusty pink and creamy ivory palette, restrained saturation, gently lifted blacks, low-to-medium contrast, soft diffuse highlights, controlled tonal symmetry, clean color blocking, subtle analog grain, muted skin tones, whimsical editorial color separation, refined European art-film aesthetic, carefully curated production design, no deep crushed blacks, no vivid neon colors, no HDR.",
    cssFilter: "saturate(0.75) contrast(0.85) brightness(1.1) sepia(0.12)",
  },
  {
    id: "tungsten-noir",
    label: "Tungsten Noir",
    hint: "Amber lamps against blue night",
    useFor: "Bars, apartments at night, hotel rooms, restaurants, intimate night scenes, noir interiors, late-night conversations.",
    prompt:
      "Moody tungsten night cinematography, deep blue-black and cyan shadows, rich amber practical lights, warm tungsten highlights, restrained orange skin tones, strong warm-versus-cool color separation, dense blacks, slightly underexposed, soft pools of practical light, pronounced but elegant halation around lamps and streetlights, atmospheric haze, fine analog film grain, Kodak Vision3 500T-inspired color science, intimate neo-noir feature film aesthetic, no daylight balance, no clean LED whites, no HDR.",
    cssFilter: "sepia(0.35) hue-rotate(-15deg) saturate(1.15) contrast(1.2) brightness(0.82)",
  },
  {
    id: "mono-cyan",
    label: "Cold Sci-Fi Cyan",
    hint: "Near-monochrome, sterile future",
    useFor: "Sci-fi, artificial intelligence, futuristic architecture, isolation, underwater visuals, laboratories, dystopia, cold future worlds.",
    prompt:
      "Near-monochromatic cyan cinematic color grade, dominant blue-green shadows and midtones, pale cyan highlights, minimal warm color information, cold metallic neutrals, deep blue-black density, heavily restrained saturation outside the cyan spectrum, sharp tonal separation, atmospheric mist, sterile environmental color cast, fine film grain, soft highlight bloom, austere science-fiction cinematography, isolated and emotionally cold visual atmosphere, no orange-teal blockbuster contrast, no vivid reds.",
    cssFilter: "sepia(0.5) hue-rotate(140deg) saturate(1.1) contrast(1.15) brightness(0.9)",
  },
  {
    id: "crimson-noir",
    label: "Crimson Noir",
    hint: "Red-lit danger, deep blacks",
    useFor: "Nightclubs, revenge, danger, seduction, underground culture, fashion films, music videos, red-lit environments.",
    prompt:
      "Crimson noir cinematic color grade, deep burgundy and black-red shadows, saturated crimson practical lights, muted neutral midtones, restrained skin tones, rich black density, selective red color isolation, hard contrast, slightly underexposed, deep shadow falloff, subtle red halation, atmospheric smoke and haze, fine analog film grain, dramatic monochromatic color dominance, dangerous neo-noir feature film aesthetic, premium music-film cinematography, no bright primary colors, no clean white lighting, no HDR.",
    cssFilter: "sepia(0.5) hue-rotate(-45deg) saturate(1.6) contrast(1.3) brightness(0.8)",
  },
  {
    id: "faded-70s",
    label: "Faded 70s Print",
    hint: "Aged dyes, tobacco and olive",
    useFor: "Vintage sport, old apartments, road trips, documentary-style imagery, music culture, nostalgia, archival scenes, retro street photography.",
    prompt:
      "Faded 1970s film print color grade, tobacco-yellow highlights, olive-green shadows, muted brown and beige midtones, faded reds, restrained blue tones, softened contrast, slightly lifted blacks, aged color dyes, subtle exposure inconsistency, dense analog film grain, gentle halation, faded skin tones, warm photographic patina, imperfect photochemical color reproduction, vintage European cinema aesthetic, archival film print texture, nostalgic documentary realism, no modern digital clarity, no HDR.",
    cssFilter: "sepia(0.4) saturate(0.8) contrast(0.88) brightness(1.05)",
  },
  {
    id: "moonlight-blue",
    label: "Moonlight Blue",
    hint: "Poetic cobalt night",
    useFor: "Night beaches, lonely streets, romance at night, dreams, quiet sadness, rooftops, nocturnal portraits, slow cinema.",
    prompt:
      "Poetic moonlight cinematic color grade, deep cobalt and midnight-blue shadows, cool lavender-blue midtones, pale silver highlights, restrained skin saturation, soft low-key exposure, gentle blue atmospheric haze, deep but smooth blacks, subtle highlight bloom, delicate halation, fine 35mm film grain, low chroma, soft tonal transitions, dreamy nocturnal color separation, melancholic art-film cinematography, emotionally quiet feature film aesthetic, no warm orange practical dominance, no vivid neon colors, no HDR.",
    cssFilter: "sepia(0.4) hue-rotate(180deg) saturate(0.9) contrast(1.05) brightness(0.85)",
  },
  {
    id: "nordic-winter",
    label: "Nordic Winter",
    hint: "Pale slate, overcast bleakness",
    useFor: "Snow, Scandinavian architecture, crime thrillers, bleak landscapes, minimalist interiors, emotional distance, overcast cities.",
    prompt:
      "Nordic winter cinematic grade, pale blue-grey shadows, cold neutral midtones, desaturated skin tones, soft white highlights, muted slate and steel palette, minimal warm colors, low saturation, dense but controlled blacks, overcast exposure, soft diffuse daylight, subtle cyan atmospheric cast, fine natural film grain, restrained contrast, bleak Scandinavian crime-drama cinematography, austere visual realism, no golden warmth, no saturated greens, no HDR.",
    cssFilter: "saturate(0.45) contrast(1.05) brightness(1.02) sepia(0.15) hue-rotate(170deg)",
  },
  {
    id: "mediterranean-gold",
    label: "Mediterranean Golden",
    hint: "Sun-drenched elegant summer",
    useFor: "Italy, Spain, south of France, yachts, classic cars, villas, romance, summer luxury, coastal roads, elegant travel.",
    prompt:
      "Sun-drenched Mediterranean cinematic color grade, warm golden highlights, creamy stone-colored midtones, soft olive and muted cyan shadows, sun-kissed natural skin tones, faded Mediterranean blues, restrained saturation, gentle contrast, luminous daylight, soft highlight rolloff, subtle heat haze, fine 35mm film grain, delicate halation, Kodak print-inspired warmth, elegant European summer cinema aesthetic, luxurious but natural feature film cinematography, no harsh HDR, no vivid tropical saturation, no sterile digital whites.",
    cssFilter: "sepia(0.3) saturate(1.25) contrast(1.05) brightness(1.08)",
  },
  {
    id: "neon-night",
    label: "Neon Magenta-Cyan",
    hint: "Cyber-noir signage bloom",
    useFor: "Tokyo, Seoul, futuristic streets, nightlife, cyberpunk, fashion, music video visuals, neon urban environments, wet streets.",
    prompt:
      "High-end neon night cinematic grade, deep cyan and blue-black shadows, selective magenta and violet practical highlights, controlled neon color separation, restrained skin tones, dense blacks, low ambient exposure, luminous signage bloom, soft halation around neon sources, atmospheric humidity and haze, rich reflective surfaces, fine film grain, deep color density, modern cyber-noir cinematography, premium fashion-film visual finish, no rainbow neon clutter, no oversaturation, no HDR.",
    cssFilter: "saturate(1.5) hue-rotate(15deg) contrast(1.25) brightness(0.9)",
  },
  {
    id: "milky-indie",
    label: "Milky Black Indie",
    hint: "Lifted blacks, quiet realism",
    useFor: "Indie drama, conversations, cafés, awkward realism, young characters, street photography, everyday life, low-key emotional stories.",
    prompt:
      "Contemporary indie-film color grade, softly lifted milky blacks, muted neutral shadows, natural beige and grey midtones, restrained warm skin tones, low saturation, gentle contrast, soft overcast highlights, subtle color fading, organic fine film grain, minimal halation, slightly flat photochemical tonal response, intimate observational cinematography, naturalistic contemporary drama aesthetic, understated feature film look, no blockbuster contrast, no vivid colors, no HDR, no overly polished commercial look.",
    cssFilter: "saturate(0.7) contrast(0.85) brightness(1.05)",
  },
  {
    id: "sepia-prestige",
    label: "Golden Sepia Prestige",
    hint: "Candlelit period drama",
    useFor: "Historical dramas, churches, old libraries, aristocratic interiors, period films, prestige storytelling, candlelit rooms, old estates.",
    prompt:
      "Prestige historical drama color grade, deep warm brown shadows, muted sepia midtones, golden candlelit highlights, restrained burgundy and olive accents, rich black density, soft highlight rolloff, low chroma, painterly tonal transitions, subtle smoke and atmospheric diffusion, fine film grain, elegant halation around candles and practical lights, classical photochemical color reproduction, old-master-inspired cinematography, premium period feature film aesthetic, no modern cool LEDs, no vivid primary colors, no HDR.",
    cssFilter: "sepia(0.6) saturate(1.1) contrast(1.12) brightness(0.95)",
  },
  {
    id: "urban-sodium",
    label: "Dirty Urban Sodium",
    hint: "Sodium-vapor streets, wet asphalt",
    useFor: "NYC streets, parking lots, gas stations, subway exits, crime, late-night city scenes, alleyways, gritty urban narratives.",
    prompt:
      "Dirty urban sodium-vapor cinematic grade, deep cyan-black shadows, sickly amber and sodium-yellow practical lights, muted concrete-grey midtones, restrained skin tones, aggressive warm-cool contamination, dense blacks, underexposed night exposure, atmospheric street haze, wet reflective surfaces, subtle green cast in fluorescent areas, strong halation around streetlights, coarse 35mm film grain, gritty urban crime-film cinematography, raw night realism, no clean white balance, no glossy neon colors, no HDR.",
    cssFilter: "sepia(0.45) hue-rotate(-25deg) saturate(1.2) contrast(1.25) brightness(0.8)",
  },
];

export function gradeById(id: string): ColorGrade {
  return GRADES.find((g) => g.id === id) ?? GRADE_NONE;
}
