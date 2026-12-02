import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { PageTitle } from "@/components/ui/text";
import { getSessionUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirect";
import { AUTH_NOT_CONFIGURED_MESSAGE, supabaseAuthConfig } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Sign in · Fortuna" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoginPage({ searchParams }: Props) {
  const next = safeNextPath((await searchParams).next);
  if (await getSessionUser()) redirect(next);
  const configured = supabaseAuthConfig() !== null;

  return (
    <div className="flex max-w-md flex-col gap-12">
      <PageTitle eyebrow="Accounts are invite only">Sign in</PageTitle>
      <section className="rounded-card border border-hairline p-4 sm:p-6">
        {configured ? <LoginForm next={next} /> : <p className="text-[14px] text-pink">{AUTH_NOT_CONFIGURED_MESSAGE}</p>}
      </section>
    </div>
  );
}
