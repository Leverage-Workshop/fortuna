import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// App settings, outside the PRD's twelve run tables. Users are Supabase Auth accounts; their IDs
// are stored as plain UUIDs with no foreign key to `auth.users`, so local Docker Postgres (which
// has no auth schema) runs the same migrations. The app filters every preset query by the signed-in
// user; RLS stays on with no policies, so Supabase's API roles still read nothing.

/**
 * The live model assignment every new run reads: one row (id = 1). `models` holds a
 * `ModelAssignment` (see `src/lib/ai/models.ts`) as JSON, so a new role never needs a migration.
 */
export const modelSettings = pgTable(
  "model_settings",
  {
    id: smallint("id").primaryKey().default(1),
    models: jsonb("models").$type<Record<string, string>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by"),
  },
  (t) => [
    check("model_settings_singleton", sql`${t.id} = 1`),
    check("model_settings_models_object", sql`jsonb_typeof(${t.models}) = 'object'`),
  ],
).enableRLS();

/** A user's named snapshots of a model assignment. Loading one fills the form; saving makes it live. */
export const modelPresets = pgTable(
  "model_presets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    models: jsonb("models").$type<Record<string, string>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Also serves the per-user lookups: user_id leads the index.
    unique("model_presets_user_name_unique").on(t.userId, t.name),
    check("model_presets_name_length", sql`char_length(btrim(${t.name})) BETWEEN 1 AND 60`),
    check("model_presets_models_object", sql`jsonb_typeof(${t.models}) = 'object'`),
  ],
).enableRLS();
