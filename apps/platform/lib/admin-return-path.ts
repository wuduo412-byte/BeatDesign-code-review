export function isAdminReturnPath(path: string | null | undefined): path is string {
  return typeof path === "string" && /^\/admin(?:\/[^?#\\]*)?(?:\?[^#\\]*)?$/.test(path);
}
