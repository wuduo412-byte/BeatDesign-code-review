import type { NextConfig } from "next";

// Baseline security headers (SEC-2). We deliberately do NOT ship a strict CSP
// yet — the app inlines styles and loads Stripe/Supabase/Unsplash/fal-signed
// assets, so a wrong CSP would break checkout or media silently. The headers
// below are the high-value, low-risk set: clickjacking, MIME sniffing,
// referrer leakage, HTTPS pinning, and locking down powerful browser APIs.
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  // 允许并行起多个本地实例（各自独立的构建目录）
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // PGlite 含 WASM 与 Node fs 依赖，交给 Node 运行时直接加载，避免被 bundler 处理。
  serverExternalPackages: ["undici","sharp","@electric-sql/pglite"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
