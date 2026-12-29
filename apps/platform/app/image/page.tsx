import { StudioPage } from "@/lib/studio-page";

export default function ImagePage({
  searchParams,
}: {
  searchParams: Promise<{ model?: string }>;
}) {
  return StudioPage({ mode: "image", searchParams });
}
