/** Where to go after signing in: a same-site path only, so `?next=` can't send anyone off-site. */
export function safeNextPath(value: unknown, fallback = "/settings"): string {
  if (typeof value !== "string") return fallback;
  // One leading slash, no protocol-relative `//` or `/\`, no control characters.
  if (!/^\/(?![/\\])[^\s\\]*$/.test(value)) return fallback;
  return value;
}
