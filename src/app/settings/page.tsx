import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ModelSettingsForm } from "@/components/settings/model-settings-form";
import { Button } from "@/components/ui/button";
import { LABEL, PageTitle } from "@/components/ui/text";
import { fetchGatewayCatalog } from "@/lib/ai/catalog";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { listModelPresets, loadModelSettings } from "@/lib/settings/model-settings";
import { signOutAction } from "./actions";

export const metadata: Metadata = { title: "Settings · Fortuna" };

/**
 * /settings: the live model per agent role, and the signed-in user's presets. The proxy sends
 * signed-out visitors to /login; this page checks the session again rather than trusting that.
 */
export default async function SettingsPage() {
  await connection(); // per-user and live data; never prerender
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/settings");

  const db = getDb();
  const [settings, presets, catalog] = await Promise.all([
    loadModelSettings(db),
    listModelPresets(db, user.id),
    fetchGatewayCatalog(),
  ]);

  return (
    <div className="flex flex-col gap-12">
      <PageTitle eyebrow="Per-role models via AI Gateway">Settings</PageTitle>

      <section aria-labelledby="account-title" className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-hairline p-4 sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 id="account-title" className={`${LABEL} text-ink-muted`}>
            Signed in
          </h2>
          <p className="font-mono text-[14px] text-ink">{user.email ?? user.id}</p>
        </div>
        <form action={signOutAction}>
          <Button type="submit">Sign out</Button>
        </form>
      </section>

      <section aria-labelledby="models-title" className="flex flex-col gap-6 rounded-card border border-hairline p-4 sm:p-6">
        <header className="flex flex-col gap-2">
          <h2 id="models-title" className={LABEL}>
            Models
          </h2>
          <p className="max-w-2xl text-[14px] leading-[1.5] text-ink-soft">
            The live models are shared: saving changes the model each agent uses in every run started afterwards, and
            each run records the models it used. A run in progress keeps the models it started with.
          </p>
        </header>
        <ModelSettingsForm
          initial={settings.models}
          updatedAt={settings.updatedAt}
          presets={presets.presets}
          tableMissing={settings.tableMissing || presets.tableMissing}
          catalog={catalog.ok ? catalog.languageModels : null}
        />
      </section>
    </div>
  );
}
