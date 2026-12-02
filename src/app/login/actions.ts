"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/auth/redirect";
import { AUTH_NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignInState = { error: string | null; email: string };

const credentials = z.object({
  email: z.email("Enter a valid email address.").max(320),
  password: z.string().min(1, "Enter your password.").max(1024),
});

/**
 * Email + password sign-in through Supabase Auth. Accounts are created in the Supabase dashboard
 * (sign-ups are off). Failures read the same whether the email exists or not, and Supabase Auth
 * rate-limits sign-in attempts.
 */
export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = credentials.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your email and password.", email };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: AUTH_NOT_CONFIGURED_MESSAGE, email };

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const limited = error.status === 429;
    return { error: limited ? "Too many attempts. Wait a minute and try again." : "Email or password is incorrect.", email };
  }
  redirect(safeNextPath(formData.get("next")));
}
