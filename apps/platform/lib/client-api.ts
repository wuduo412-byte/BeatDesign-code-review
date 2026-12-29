// Client-side transport safety for our own JSON APIs.
//
// Two leaks this closes, both of which put machine text in front of a customer:
//
//  1. `await r.json()` on a non-JSON response. Vercel serves an HTML page for a
//     504/502 (function timeout, cold-start crash), and a proxy can return a
//     plain-text gateway error. json() then throws
//     `SyntaxError: Unexpected token '<' ...`, which every call site funnels
//     into `setError((e as Error).message)` and renders verbatim.
//  2. A dead network. fetch() rejects with `TypeError: Failed to fetch` /
//     `Load failed`, which reads like a bug report, not an app message.
//
// Server-authored `error` strings ARE trusted — routes already map provider text
// through lib/errors before it leaves the server. Anything that is NOT a
// server-authored string gets fixed, friendly copy instead.

const SERVER_UNREACHABLE =
  "We couldn't reach the server — check your connection and try again.";
const SERVER_HICCUP =
  "Something went wrong on our end. Nothing was charged — please try again in a moment.";

/** Fallback copy for a failed request whose body wasn't usable JSON. */
export const UPLOAD_FAILED =
  "We couldn't upload that file — please try again.";
export const REQUEST_FAILED = SERVER_HICCUP;

/**
 * Parse a JSON response without ever throwing. A non-JSON body (HTML error
 * page, empty 204, truncated stream) yields {} rather than a SyntaxError.
 *
 * Returns the same loose shape as the native `Response.json()` (which the DOM
 * lib types as `any`) so this is a drop-in at every existing call site — the
 * only behavioural change is that a non-JSON body can no longer throw.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJson(r: Response): Promise<any> {
  try {
    const data: unknown = await r.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

/**
 * The message to show for a failed response. Prefers the server's own `error`
 * string (already customer-safe); falls back to fixed copy when the body was
 * not JSON — which is exactly when the raw parser error used to leak.
 */
export function responseError(
  body: Record<string, unknown>,
  fallback = SERVER_HICCUP,
): string {
  const e = body.error;
  return typeof e === "string" && e.trim() ? e : fallback;
}

/**
 * Last line of defence for `catch (e)` blocks. Anything that is not a plain
 * server-authored sentence becomes friendly copy, so parser/network/stack text
 * can never render.
 */
export function clientErrorMessage(e: unknown, fallback = SERVER_HICCUP): string {
  if (typeof e === "string" && looksHuman(e)) return e;
  if (e instanceof Error) {
    // fetch() network rejection — TypeError across browsers.
    if (e instanceof TypeError) return SERVER_UNREACHABLE;
    // JSON.parse on an HTML/text body.
    if (e instanceof SyntaxError) return SERVER_HICCUP;
    if (looksHuman(e.message)) return e.message;
  }
  return fallback;
}

// A message we're willing to render: prose, not machine output. Rejects JSON
// fragments, URLs, stack frames, bare exception classes and parser chatter.
function looksHuman(msg: string): boolean {
  const m = msg.trim();
  if (!m || m.length > 400) return false;
  if (/[{}[\]<>]|https?:\/\/|\bat \w+ \(|\w+Error:|Unexpected token|Failed to fetch|Load failed|NetworkError/i.test(m))
    return false;
  return true;
}
