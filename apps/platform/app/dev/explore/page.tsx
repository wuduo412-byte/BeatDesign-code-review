import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { ExploreContent } from "@/components/app/explore-content";

// Dev-only preview of Explore (no auth). Hard 404 in production.
export default function DevExplorePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar email="dev@example.com" balance={1038} isAdmin />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <ExploreContent />
      </main>
    </div>
  );
}
