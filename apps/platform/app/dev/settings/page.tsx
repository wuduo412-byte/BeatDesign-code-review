import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { SettingsView } from "@/components/app/settings-view";

// Dev-only preview of Settings (no auth). Hard 404 in production.
export default function DevSettingsPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar email="dev@example.com" balance={1038} isAdmin />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <h1 className="mb-5 font-display text-[20px] font-bold tracking-[-0.01em]">
          Settings
        </h1>
        <SettingsView
          email="dev@example.com"
          username="ethan"
          balance={1038}
          jobs={[
            { id: "j1", type: "image", model: "Nano Banana 2", status: "succeeded", credits: 10, createdAt: new Date().toISOString() },
            { id: "j2", type: "video", model: "Seedance 2.0 Fast", status: "succeeded", credits: 104, createdAt: new Date().toISOString() },
            { id: "j3", type: "video", model: "Seedance 2.0 Fast", status: "failed", credits: 104, createdAt: new Date().toISOString() },
          ]}
          ledger={[
            { id: "l1", reason: "spend", delta: -104, description: "video · Seedance 2.0 Fast", createdAt: new Date().toISOString() },
            { id: "l2", reason: "refund", delta: 104, description: "refund: failed generation", createdAt: new Date().toISOString() },
            { id: "l3", reason: "grant", delta: 1000, description: "alpha seed", createdAt: new Date().toISOString() },
          ]}
        />
      </main>
    </div>
  );
}
