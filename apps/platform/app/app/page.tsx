import { redirect } from "next/navigation";

// Old dashboard URL — the studio now lives at /image and /video.
export default function LegacyAppPage() {
  redirect("/image");
}
