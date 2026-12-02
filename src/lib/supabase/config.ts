// Supabase Auth settings. Server-only names on purpose: sign-in, sign-out and session checks all run
// on the server (Server Actions, proxy, Server Components), so the browser never needs them.
// The publishable key is not a secret, but keeping it server-side keeps one rule for env vars.

export type SupabaseAuthConfig = { url: string; publishableKey: string };

/** The Supabase Auth settings, or null when this deployment has none (sign-in is then disabled). */
export function supabaseAuthConfig(env: Record<string, string | undefined> = process.env): SupabaseAuthConfig | null {
  const url = env.SUPABASE_URL?.trim();
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export const AUTH_NOT_CONFIGURED_MESSAGE =
  "Sign-in is not configured: set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (see docs/INFRASTRUCTURE.md).";
