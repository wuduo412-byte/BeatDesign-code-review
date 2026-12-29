// Client-side download that actually downloads. A bare <a download> on a
// cross-origin signed URL NAVIGATES instead of downloading (the attribute is
// ignored cross-origin) — fetch to a blob first, fall back to a new tab.
export async function downloadUrl(url: string, name: string) {
  try {
    const r = await fetch(url);
    const blob = await r.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = name;
    a.click();
    URL.revokeObjectURL(objUrl);
  } catch {
    window.open(url, "_blank");
  }
}
