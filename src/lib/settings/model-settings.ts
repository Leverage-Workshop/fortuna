// Reads and writes for the live model assignment and each user's presets. Callers own the
// connection or transaction, so tests can run these inside a rolled-back transaction.
//
// Presets belong to one user: every preset query filters on `user_id`, which callers take from
// the verified Supabase session, never from the request body.
//
// Both tables arrive in migration 0002. Until it is applied (it runs by hand on Supabase), reads
// fall back to the defaults and writes report what is missing, so runs keep working meanwhile.
// Imports use relative paths with `.ts` extensions so eve's bundler and plain Node agree.
import { and, asc, eq, sql } from "drizzle-orm";
import { mergeModels, type ModelAssignment } from "../ai/models.ts";
import * as schema from "../db/schema/index.ts";
import type { AppDb } from "../db/types.ts";

export const SETTINGS_MIGRATION_MESSAGE =
  "The model settings tables are not in this database yet: apply migration 0002_model_settings.";

export type LiveModelSettings = {
  models: ModelAssignment;
  /** Null until someone saves; the defaults are in use. */
  updatedAt: string | null;
  tableMissing: boolean;
};

export type ModelPreset = {
  id: string;
  name: string;
  models: ModelAssignment;
  updatedAt: string;
};

export type WriteOutcome<T> = { ok: true; value: T } | { ok: false; status: 400 | 404 | 409; error: string };

/** The Postgres error code, whether pg threw it directly or Drizzle wrapped it. */
function pgCode(error: unknown): string | undefined {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

const isMissingTable = (error: unknown) => pgCode(error) === "42P01";
const isUniqueViolation = (error: unknown) => pgCode(error) === "23505";

/** The models new runs use: the saved row merged over the defaults. */
export async function loadModelSettings(db: AppDb): Promise<LiveModelSettings> {
  try {
    const [row] = await db
      .select({ models: schema.modelSettings.models, updatedAt: schema.modelSettings.updatedAt })
      .from(schema.modelSettings)
      .where(eq(schema.modelSettings.id, 1));
    return {
      models: mergeModels(row?.models),
      updatedAt: row ? row.updatedAt.toISOString() : null,
      tableMissing: false,
    };
  } catch (error) {
    if (isMissingTable(error)) return { models: mergeModels(null), updatedAt: null, tableMissing: true };
    throw error;
  }
}

/** Makes an assignment live for every run started after this. `models` must already be validated. */
export async function saveModelSettings(
  db: AppDb,
  input: { models: ModelAssignment; userId: string },
): Promise<WriteOutcome<{ updatedAt: string }>> {
  try {
    const now = new Date();
    await db
      .insert(schema.modelSettings)
      .values({ id: 1, models: input.models, updatedAt: now, updatedBy: input.userId })
      .onConflictDoUpdate({
        target: schema.modelSettings.id,
        set: { models: input.models, updatedAt: now, updatedBy: input.userId },
      });
    return { ok: true, value: { updatedAt: now.toISOString() } };
  } catch (error) {
    if (isMissingTable(error)) return { ok: false, status: 400, error: SETTINGS_MIGRATION_MESSAGE };
    throw error;
  }
}

const presetColumns = {
  id: schema.modelPresets.id,
  name: schema.modelPresets.name,
  models: schema.modelPresets.models,
  updatedAt: schema.modelPresets.updatedAt,
};

function toPreset(row: { id: string; name: string; models: unknown; updatedAt: Date }): ModelPreset {
  return { id: row.id, name: row.name, models: mergeModels(row.models), updatedAt: row.updatedAt.toISOString() };
}

function presetWriteFailure(error: unknown): WriteOutcome<never> {
  if (isMissingTable(error)) return { ok: false, status: 400, error: SETTINGS_MIGRATION_MESSAGE };
  if (isUniqueViolation(error)) return { ok: false, status: 409, error: "You already have a preset with that name." };
  throw error;
}

/** The user's presets, by name. */
export async function listModelPresets(
  db: AppDb,
  userId: string,
): Promise<{ presets: ModelPreset[]; tableMissing: boolean }> {
  try {
    const rows = await db
      .select(presetColumns)
      .from(schema.modelPresets)
      .where(eq(schema.modelPresets.userId, userId))
      .orderBy(asc(schema.modelPresets.name));
    return { presets: rows.map(toPreset), tableMissing: false };
  } catch (error) {
    if (isMissingTable(error)) return { presets: [], tableMissing: true };
    throw error;
  }
}

export async function createModelPreset(
  db: AppDb,
  input: { userId: string; name: string; models: ModelAssignment },
): Promise<WriteOutcome<ModelPreset>> {
  try {
    const [row] = await db
      .insert(schema.modelPresets)
      .values({ userId: input.userId, name: input.name, models: input.models })
      .returning(presetColumns);
    return { ok: true, value: toPreset(row!) };
  } catch (error) {
    return presetWriteFailure(error);
  }
}

/** Overwrites one of the user's presets. Another user's preset ID reads as not found. */
export async function updateModelPreset(
  db: AppDb,
  input: { userId: string; id: string; name?: string; models: ModelAssignment },
): Promise<WriteOutcome<ModelPreset>> {
  try {
    const [row] = await db
      .update(schema.modelPresets)
      .set({
        models: input.models,
        updatedAt: sql`now()`,
        ...(input.name === undefined ? {} : { name: input.name }),
      })
      .where(and(eq(schema.modelPresets.id, input.id), eq(schema.modelPresets.userId, input.userId)))
      .returning(presetColumns);
    return row ? { ok: true, value: toPreset(row) } : { ok: false, status: 404, error: "Preset not found." };
  } catch (error) {
    return presetWriteFailure(error);
  }
}

/** Deletes one of the user's presets. The live settings are untouched. */
export async function deleteModelPreset(
  db: AppDb,
  input: { userId: string; id: string },
): Promise<WriteOutcome<{ id: string }>> {
  try {
    const [row] = await db
      .delete(schema.modelPresets)
      .where(and(eq(schema.modelPresets.id, input.id), eq(schema.modelPresets.userId, input.userId)))
      .returning({ id: schema.modelPresets.id });
    return row ? { ok: true, value: row } : { ok: false, status: 404, error: "Preset not found." };
  } catch (error) {
    return presetWriteFailure(error);
  }
}
