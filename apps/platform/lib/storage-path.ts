// Storage-path safety. A client-supplied path must resolve to the caller's own
// prefix with NO traversal — `startsWith(userId + "/")` alone is NOT enough,
// because `${uid}/../${victim}/inputs/x.png` also starts with `${uid}/` and
// would let the service-role client read another user's object (IDOR).
export function isSafeUserPath(
  path: string | undefined | null,
  userId: string,
  prefix = "",
): boolean {
  if (!path) return false;
  const p = path.trim();
  if (
    p.length === 0 ||
    p.startsWith("/") ||
    p.includes("..") ||
    p.includes("\\") ||
    p.includes("\0") ||
    p.includes("//")
  ) {
    return false;
  }
  return p.startsWith(`${userId}/${prefix}`);
}
