import { notFound } from "next/navigation";
import { CreateApp, type RecentItem } from "@/components/app/create-app";
import type { ModelType } from "@/lib/models";

// Dev-only preview of the studio (no auth). ?mode=video for the video studio.
// Hard 404 in production.
const recent: RecentItem[] = [
  {
    id: "d1",
    type: "image",
    url: "/mock/placeholder-image.svg",
    model: "nano-banana-2",
    prompt: "A red ceramic coffee cup on a wooden table, soft morning light",
    params: { aspect_ratio: "1:1", resolution: "1K", count: 1 },
    credits: 10,
    createdAt: "2026-07-02T10:00:00Z",
  },
  {
    id: "d2",
    type: "video",
    url: "/mock/placeholder-video.mp4",
    model: "seedance-2-fast",
    prompt: "A slow cinematic push-in on a steaming coffee cup",
    params: { seconds: 5, aspect_ratio: "16:9", resolution: "720p", generate_audio: true },
    credits: 130,
    createdAt: "2026-07-02T09:30:00Z",
  },
  {
    id: "d3",
    type: "image",
    url: "/mock/placeholder-image.svg",
    model: "gpt-image-2",
    prompt: "A poster with the text 'APPNAME' in bold grotesque type",
    params: { image_size: "portrait_4_3", quality: "high", count: 2 },
    credits: 85,
    createdAt: "2026-07-02T09:00:00Z",
  },
  { id: "d4", type: "image", url: "/mock/placeholder-image.svg", model: "nano-banana-pro" },
  { id: "d5", type: "video", url: "/mock/placeholder-video.mp4", model: "kling-3" },
  { id: "d6", type: "image", url: "/mock/placeholder-image.svg", model: "nano-banana-2" },
];

export default async function DevStudioPreview({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; plan?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { mode, plan } = await searchParams;
  const m: ModelType = mode === "video" ? "video" : "image";
  return (
    <CreateApp
      mode={m}
      configured
      email="dev@example.com"
      balance={1038}
      recent={recent}
      isAdmin
      plan={plan ?? null}
    />
  );
}
