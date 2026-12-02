import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseAuthConfig } from "./config";

/**
 * A Supabase client bound to this request's auth cookies, for Server Components and Server
 * Actions. Used for Auth only: data goes through Drizzle (`getDb()`). Null when Auth is not
 * configured. Create one per request; never share it across requests.
 */
export async function createSupabaseServerClient() {
  const config = supabaseAuthConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
