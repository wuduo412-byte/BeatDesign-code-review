import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { FlowStudio } from "@/components/flows/flow-studio";

// Dev-only preview of the Flows editor (no auth). Hard 404 in production.
export default async function DevFlowsEditorPreview({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { id } = await searchParams;
  return (
    <div className="flex h-dvh flex-col">
      <AppBar email="dev@example.com" balance={1038} isAdmin plan="starter" />
      <FlowStudio flowId={id ?? "dev"} />
    </div>
  );
}
