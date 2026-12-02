import "server-only";
import { createSupabaseServerClient } from "../supabase/server";

export type SessionUser = { id: string; email: string | null };

/**
 * The signed-in user, or null. `getClaims()` verifies the session JWT's signature, so the ID is
 * safe to authorize with; never trust `getSession()` on the server. Call this inside every Server
 * Action and protected page: the proxy's redirect is not a security boundary.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
}
