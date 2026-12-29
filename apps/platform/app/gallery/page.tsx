import { AppBar } from "@/components/app/app-bar";
import { GalleryGrid, type GalleryItem } from "@/components/app/gallery-grid";
import { requireSubscription } from "@/lib/session";
import { expandJobOutputs, type JobRow } from "@/lib/history";
import { resolveModels } from "@/lib/local/model-registry";

export default async function GalleryPage() {
  const modelRegistry = await resolveModels();
  const { supabase, session } = await requireSubscription();

  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, type, model, output_media_url, credits_cost, created_at, prompt, params")
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(48); // first page — 200 jobs expanded to ~800 tiles on first paint

  // Expand batch jobs so every output is its own tile (a batch of N is a single
  // job whose N results live in params.outputs; output_media_url is only #1).
  const items: GalleryItem[] = (jobs ?? []).flatMap((j: Record<string, any>) =>
    expandJobOutputs(j as JobRow).map((it) => ({
      id: it.id,
      jobId: it.jobId,
      path: it.path,
      type: it.type,
      url: it.url,
      model: modelRegistry.get(it.model as string)?.label ?? (it.model as string),
      credits: (it.credits ?? 0) as number,
      createdAt: (it.createdAt ?? "") as string,
      prompt: it.prompt ?? null,
      params: it.params ?? null,
    })),
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <GalleryGrid items={items} />
      </main>
    </div>
  );
}
