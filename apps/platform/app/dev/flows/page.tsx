import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { FlowsHome } from "@/components/flows/flows-home";

// Dev-only preview of the Flows home (no auth). Hard 404 in production.
export default function DevFlowsHomePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar email="dev@example.com" balance={1038} isAdmin plan="starter" />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <FlowsHome />
      </main>
    </div>
  );
}
