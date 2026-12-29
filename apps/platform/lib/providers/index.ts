import { MODELS, type ModelKey, type ModelType } from "@/lib/models";
import { FalProvider } from "./fal";
import { MockProvider } from "./mock";
import { LocalHttpProvider, readLocalJobRoute } from "./local-http";
import type { Provider } from "./types";

export * from "./types";
export { MOCK_IMAGE_URL, MOCK_VIDEO_URL } from "./mock";

// Golden rule: mock unless MOCK_PROVIDERS is explicitly "false" (Phase 7 only).
export function mockEnabled(): boolean {
  return process.env.MOCK_PROVIDERS !== "false";
}

export type SlugKind = "text" | "imageInput" | "reference";

// Routes strictly by the registry (all fal in v1). `slugKind` selects text-to
// vs image-input vs multi-reference endpoint for the submit.
function realProvider(model: ModelKey, slugKind: SlugKind): Provider {
  const def = MODELS[model] as import("@/lib/models").ModelDef;
  let slug = def.falSlug;
  if (slugKind === "imageInput" && def.falSlugImageInput) slug = def.falSlugImageInput;
  if (slugKind === "reference") slug = def.falSlugReference ?? def.falSlugImageInput ?? def.falSlug;
  return new FalProvider(slug, def);
}

// For NEW submissions: mock when enabled, otherwise the real provider.
export function getProvider(
  model: ModelKey,
  opts?: { slugKind?: SlugKind },
): Provider {
  const def = MODELS[model];
  if (!def) throw new Error(`Unknown model: ${model}`);
  return mockEnabled()
    ? new MockProvider(def.type)
    : realProvider(model, opts?.slugKind ?? "text");
}

// For polling an EXISTING job: honour the provider it was submitted with.
// (fal polling goes through the stored response_url, so the slug is irrelevant.)
export function providerForJob(job: {
  provider: string;
  model: ModelKey;
  type: ModelType;
  input_media_url: string | null;
  provider_request_id?: string | null;
}): Provider {
  const localRoute = readLocalJobRoute(job.provider_request_id);
  if (localRoute) return new LocalHttpProvider(localRoute.baseUrl, job.type, localRoute.tag);
  if (job.provider === "mock") return new MockProvider(job.type);
  return realProvider(job.model, job.input_media_url ? "imageInput" : "text");
}
