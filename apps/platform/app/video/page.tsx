import { StudioPage } from "@/lib/studio-page";

export default function VideoPage({
  searchParams,
}: {
  searchParams: Promise<{ model?: string }>;
}) {
  return StudioPage({ mode: "video", searchParams });
}
