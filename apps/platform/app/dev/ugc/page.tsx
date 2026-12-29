import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { UgcLab } from "@/components/ugc/ugc-lab";

// Dev-only preview of the UGC Lab (no auth). Hard 404 in production.
export default function DevUgcLabPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar email="dev@example.com" balance={2350} isAdmin plan="plus" />
      <main className="flex-1">
        <UgcLab balance={2350} plan="plus" />
      </main>
    </div>
  );
}
