import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { UpscaleStudio } from "@/components/app/upscale-studio";

// Dev-only preview of the Upscale studio (no auth). Hard 404 in production.
export default function DevUpscalePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex h-dvh flex-col">
      <AppBar email="dev@example.com" balance={2350} isAdmin plan="plus" />
      <UpscaleStudio balance={2350} plan="plus" isAdmin recent={[]} />
    </div>
  );
}
