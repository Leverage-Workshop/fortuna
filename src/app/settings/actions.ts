"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { catalogErrors, fetchGatewayCatalog } from "@/lib/ai/catalog";
import { modelAssignmentSchema, type ModelAssignment } from "@/lib/ai/models";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { PRESET_NAME_MAX, type ActionResult } from "@/lib/settings/shared";
import {
  createModelPreset,
  deleteModelPreset,
  saveModelSettings,
  updateModelPreset,
  type ModelPreset,
  type WriteOutcome,
} from "@/lib/settings/model-settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Server Actions for /settings. Each one checks the session itself (the proxy's redirect is not a
// security boundary), takes the user ID only from the verified session, validates its input with
// Zod, and checks model IDs against the AI Gateway catalog. Next.js rejects cross-origin calls.

const SIGNED_OUT = "Your session has ended: sign in again.";
const DB_FAILED = "The database request failed. Try again.";

const presetName = z
  .string("Required")
  .trim()
  .min(1, "Required")
  .max(PRESET_NAME_MAX, `Must be at most ${PRESET_NAME_MAX} characters`);
const presetId = z.uuid("Preset not found.");

const createPresetInput = z.object({ name: presetName, models: z.unknown() });
const updatePresetInput = z.object({ id: presetId, models: z.unknown() });
const deletePresetInput = z.object({ id: presetId });

type Checked = { ok: true; models: ModelAssignment } | { ok: false; result: ActionResult<never> };

async function checkModels(input: unknown): Promise<Checked> {
  const parsed = modelAssignmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, result: { success: false, error: "Fix the highlighted models.", fieldErrors: z.flattenError(parsed.error).fieldErrors } };
  }
  const unknown = catalogErrors(parsed.data, await fetchGatewayCatalog());
  if (Object.keys(unknown).length > 0) {
    return { ok: false, result: { success: false, error: "Fix the highlighted models.", fieldErrors: unknown } };
  }
  return { ok: true, models: parsed.data };
}

/** Runs a write for the signed-in user, turning outcomes and failures into an ActionResult. */
async function asUser<T>(
  label: string,
  write: (user: SessionUser) => Promise<WriteOutcome<T> | ActionResult<T>>,
): Promise<ActionResult<T>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SIGNED_OUT };
  try {
    const outcome = await write(user);
    if ("success" in outcome) return outcome;
    return outcome.ok ? { success: true, data: outcome.value } : { success: false, error: outcome.error };
  } catch (error) {
    console.error(`${label} failed:`, error);
    return { success: false, error: DB_FAILED };
  }
}

/** Makes the assignment live for runs started from now on. */
export async function saveModelSettingsAction(input: unknown): Promise<ActionResult<{ updatedAt: string }>> {
  return asUser("Saving model settings", async (user) => {
    const checked = await checkModels(input);
    if (!checked.ok) return checked.result;
    return saveModelSettings(getDb(), { models: checked.models, userId: user.id });
  });
}

export async function createPresetAction(input: unknown): Promise<ActionResult<ModelPreset>> {
  return asUser("Creating a model preset", async (user) => {
    const parsed = createPresetInput.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Name the preset.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
    }
    const checked = await checkModels(parsed.data.models);
    if (!checked.ok) return checked.result;
    return createModelPreset(getDb(), { userId: user.id, name: parsed.data.name, models: checked.models });
  });
}

export async function updatePresetAction(input: unknown): Promise<ActionResult<ModelPreset>> {
  return asUser("Updating a model preset", async (user) => {
    const parsed = updatePresetInput.safeParse(input);
    if (!parsed.success) return { success: false, error: "Preset not found." };
    const checked = await checkModels(parsed.data.models);
    if (!checked.ok) return checked.result;
    return updateModelPreset(getDb(), { userId: user.id, id: parsed.data.id, models: checked.models });
  });
}

export async function deletePresetAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return asUser("Deleting a model preset", async (user) => {
    const parsed = deletePresetInput.safeParse(input);
    if (!parsed.success) return { success: false, error: "Preset not found." };
    return deleteModelPreset(getDb(), { userId: user.id, id: parsed.data.id });
  });
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  redirect("/login");
}
