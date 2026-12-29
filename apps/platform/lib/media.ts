// Thumbnail URLs for stored media.
//
// Generated images land in Storage as full-resolution PNGs — a Nano Banana 2K
// render is ~1.5 MB. Every grid in the app (history, gallery, explore, flows,
// pickers) rendered dozens of those originals at ~200px, so a single screen
// pulled 20-30 MB and images visibly "filled in" top-to-bottom.
//
// Supabase can serve the same object through its image-render endpoint, which
// content-negotiates WebP. Measured on a real 1.45 MB PNG: 86 KB via /render
// (~17x smaller) with no visible quality loss at thumbnail size.
//
// NOTE: width/quality params are ignored unless they were baked into the signed
// token at signing time (verified against the live project — a derived URL with
// &width=160 returns the same bytes as no params). We deliberately do NOT
// re-sign here: that would mean an extra round trip per image, and it would not
// work for the plain URLs already persisted in jobs.output_media_url. The path
// swap alone is free, retroactive, and gets most of the win. Signing thumbs with
// a baked transform (~35 KB) is a later optimisation for the loaders themselves.
const OBJECT_SIGN = "/storage/v1/object/sign/";
const RENDER_SIGN = "/storage/v1/render/image/sign/";
const OBJECT_PUBLIC = "/storage/v1/object/public/";
const RENDER_PUBLIC = "/storage/v1/render/image/public/";

// Videos must never go through the image renderer, and non-Supabase URLs
// (Unsplash marketing art, provider CDNs) are left untouched.
const VIDEO_EXT = /\.(mp4|mov|webm|m4v)(\?|$)/i;

export function thumbUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (VIDEO_EXT.test(url)) return url;
  if (url.includes(RENDER_SIGN) || url.includes(RENDER_PUBLIC)) return url; // already a thumb
  if (url.includes(OBJECT_SIGN)) return url.replace(OBJECT_SIGN, RENDER_SIGN);
  if (url.includes(OBJECT_PUBLIC)) return url.replace(OBJECT_PUBLIC, RENDER_PUBLIC);
  return url;
}
