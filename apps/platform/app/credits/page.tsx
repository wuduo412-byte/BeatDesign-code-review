import { AppBar } from "@/components/app/app-bar";
import { LocalTopUpPanel } from "@/components/app/local-topup-panel";
import { requireSession } from "@/lib/session";
import { resolveModels } from "@/lib/local/model-registry";

const REASON_LABEL: Record<string, string> = {
  grant: "Grant",
  spend: "Generation",
  refund: "Refund",
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function CreditsPage() {
  const { supabase, session } = await requireSession();

  const { data: rows } = await supabase
    .from("credit_ledger")
    .select("id, delta, reason, model, adjustment_reason, description, created_at")
    .order("created_at", { ascending: true })
    .limit(500);

  // Compute running balance oldest -> newest, then show newest first.
  let running = 0;
  const withRunning = (rows ?? []).map((r: Record<string, any>) => {
    running += r.delta as number;
    return { ...r, running };
  });
  const models = await resolveModels();
  const display = withRunning.slice().reverse();

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 lg:px-8">
        <LocalTopUpPanel />
        <div className="mb-5 flex items-baseline justify-between gap-3">
          <h1 className="text-[17px] font-semibold tracking-[-0.01em]">Credits</h1>
          <span className="text-[14px] text-[var(--sub)]">
            Balance <b className="font-semibold text-[var(--ink)]">{session.balance.toLocaleString()}</b>
          </span>
        </div>

        {/* Transparency landmark — every claim here is literally true in-app. */}
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--inset)] px-4 py-3 text-[13px] text-[var(--sub)]">
          <b className="font-semibold text-[var(--ink)]">Upfront &amp; honest.</b>
          Every model shows its exact credit cost <b className="font-medium text-[var(--ink)]">before</b> you spend · credits <b className="font-medium text-[var(--ink)]">never expire</b> · failed generations are always refunded. No hidden fees, ever.
        </div>

        {display.length === 0 ? (
          <div className="rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-12 text-center text-[14px] text-[var(--sub)]">
            No credit activity yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-[var(--r-card)] border border-[var(--line)]">
            {/* header */}
            <div className="hidden grid-cols-[1.4fr_1fr_1.4fr_0.8fr_0.8fr] gap-3 border-b border-[var(--line)] bg-[var(--inset)] px-4 py-2.5 text-[12px] font-medium text-[var(--faint)] sm:grid">
              <span>Date</span>
              <span>Activity</span>
              <span>Model</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Balance</span>
            </div>
            {display.map((r: Record<string, any>) => {
              const modelLabel =
                (r.model && (models.get(r.model)?.label ?? r.model)) ||
                (r.adjustment_reason ? "人工积分调整" : r.description) ||
                "—";
              const positive = (r.delta as number) >= 0;
              return (
                <div
                  key={r.id as string}
                  className="grid grid-cols-2 items-center gap-x-3 gap-y-1 border-b border-[var(--line)] px-4 py-3 text-[13px] last:border-b-0 sm:grid-cols-[1.4fr_1fr_1.4fr_0.8fr_0.8fr]"
                >
                  <span className="text-[var(--sub)]">
                    {dateFmt.format(new Date(r.created_at as string))}
                  </span>
                  <span className="text-[var(--ink)]">
                    {REASON_LABEL[r.reason as string] ?? r.reason}
                  </span>
                  <span className="truncate text-[var(--sub)]">{modelLabel}</span>
                  <span
                    className={[
                      "text-right font-medium",
                      positive ? "text-[var(--positive)]" : "text-[var(--ink)]",
                    ].join(" ")}
                  >
                    {positive ? "+" : ""}
                    {r.delta as number}
                  </span>
                  <span className="text-right text-[var(--sub)]">{r.running}</span>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
