"use client";

import { clearLocalConsent, ensureUploadConsent } from "@/components/app/upload-consent";

// Shared upload entry point: every surface posts media through here so the
// media-upload agreement (see components/app/upload-consent.tsx) gates the
// FIRST upload once, app-wide. Returns the raw Response so existing call
// sites keep their own `r.json()` / error handling unchanged.
export async function uploadFile(fd: FormData): Promise<Response> {
  const consented = await ensureUploadConsent();
  if (!consented) {
    return new Response(JSON.stringify({ error: "Upload cancelled." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  // Server says the attestation isn't on file (cleared/desynced): reset the
  // local cache, run the agreement, retry once.
  if (res.status === 428) {
    clearLocalConsent();
    const ok = await ensureUploadConsent();
    if (ok) return fetch("/api/upload", { method: "POST", body: fd });
  }
  return res;
}
