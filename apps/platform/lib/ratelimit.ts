import type { DbClient } from "@/lib/db-client";
import type { NextRequest } from "next/server";

// DB-backed fixed-window limiter (works across serverless instances via the
// rate_limit_hit RPC). Fail-OPEN: a limiter error never blocks a legitimate
// request 鈥?abuse control must not become an availability risk.
export async function rateLimit(
  admin: DbClient,
  key: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("rate_limit_hit", {
      p_key: key,
      p_max: max,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate_limit_hit failed:", error.message);
      return true;
    }
    return data === true;
  } catch (e) {
    console.error("rate_limit_hit threw:", (e as Error).message);
    return true;
  }
}

export function clientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "anon"
  );
}
