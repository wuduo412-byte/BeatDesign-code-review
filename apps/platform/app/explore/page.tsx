import { AppBar } from "@/components/app/app-bar";
import { ExploreContent } from "@/components/app/explore-content";
import { WelcomePopup } from "@/components/app/welcome-popup";
import { requireSession } from "@/lib/session";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const { session } = await requireSession();
  const { welcome } = await searchParams;
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <WelcomePopup show={welcome === "1"} />
        <ExploreContent />
      </main>
    </div>
  );
}
