// Runs only when DATABASE_URL is set, against a database migrated with `npm run db:migrate`.
// Each test runs inside a transaction that is rolled back, so it leaves no rows behind.
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_MODELS } from "@/lib/ai/models";
import { buildPoolConfig } from "@/lib/db/config";
import * as schema from "@/lib/db/schema";
import {
  createModelPreset,
  deleteModelPreset,
  listModelPresets,
  loadModelSettings,
  saveModelSettings,
  updateModelPreset,
} from "@/lib/settings/model-settings";

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const ASTRA = { ...DEFAULT_MODELS, actor: "openai/gpt-6.2-astra" };

describe.skipIf(!process.env.DATABASE_URL)("model settings (integration)", () => {
  let client: pg.Client;
  let db: NodePgDatabase<typeof schema>;

  beforeAll(async () => {
    client = new pg.Client(buildPoolConfig());
    await client.connect();
    db = drizzle(client, { schema });
  });

  afterAll(async () => {
    await client?.end();
  });

  async function inRollback(fn: () => Promise<void>) {
    await client.query("BEGIN");
    try {
      await client.query("DELETE FROM model_settings");
      await fn();
    } finally {
      await client.query("ROLLBACK");
    }
  }

  test("reads the defaults until settings are saved, then the saved row", async () => {
    await inRollback(async () => {
      expect(await loadModelSettings(db)).toEqual({ models: DEFAULT_MODELS, updatedAt: null, tableMissing: false });

      const first = await saveModelSettings(db, { models: ASTRA, userId: ALICE });
      expect(first.ok).toBe(true);
      const second = await saveModelSettings(db, { models: { ...ASTRA, consensus: "openai/gpt-6-sol" }, userId: BOB });
      expect(second.ok).toBe(true);

      const loaded = await loadModelSettings(db);
      expect(loaded.models).toEqual({ ...ASTRA, consensus: "openai/gpt-6-sol" });
      expect(loaded.updatedAt).not.toBeNull();

      const { rows } = await client.query("SELECT id, updated_by FROM model_settings");
      expect(rows).toEqual([{ id: 1, updated_by: BOB }]);
    });
  });

  test("merges a stored row over the defaults, ignoring unknown keys", async () => {
    await inRollback(async () => {
      await client.query(`INSERT INTO model_settings (id, models) VALUES (1, $1)`, [
        JSON.stringify({ actor: "openai/gpt-6.2-astra", retired_role: "x/y" }),
      ]);
      expect((await loadModelSettings(db)).models).toEqual(ASTRA);
    });
  });

  test("rejects a second settings row", async () => {
    await inRollback(async () => {
      await expect(client.query(`INSERT INTO model_settings (id, models) VALUES (2, '{}')`)).rejects.toThrow(
        /model_settings_singleton/,
      );
    });
  });

  test("keeps each user's presets to themselves", async () => {
    await inRollback(async () => {
      const mine = await createModelPreset(db, { userId: ALICE, name: "Fast", models: ASTRA });
      if (!mine.ok) throw new Error(mine.error);
      // The same name is fine for another user.
      expect((await createModelPreset(db, { userId: BOB, name: "Fast", models: DEFAULT_MODELS })).ok).toBe(true);

      expect((await listModelPresets(db, ALICE)).presets.map((p) => [p.name, p.models.actor])).toEqual([
        ["Fast", "openai/gpt-6.2-astra"],
      ]);

      // Bob can't see, change or delete Alice's preset by its ID.
      expect(await updateModelPreset(db, { userId: BOB, id: mine.value.id, models: DEFAULT_MODELS })).toMatchObject({
        ok: false,
        status: 404,
      });
      expect(await deleteModelPreset(db, { userId: BOB, id: mine.value.id })).toMatchObject({ ok: false, status: 404 });
      expect((await listModelPresets(db, ALICE)).presets[0]?.models).toEqual(ASTRA);
    });
  });

  test("updates and deletes the owner's preset", async () => {
    await inRollback(async () => {
      const created = await createModelPreset(db, { userId: ALICE, name: "Cheap", models: DEFAULT_MODELS });
      if (!created.ok) throw new Error(created.error);

      const updated = await updateModelPreset(db, { userId: ALICE, id: created.value.id, models: ASTRA });
      expect(updated).toMatchObject({ ok: true, value: { name: "Cheap", models: ASTRA } });

      expect(await deleteModelPreset(db, { userId: ALICE, id: created.value.id })).toEqual({
        ok: true,
        value: { id: created.value.id },
      });
      expect((await listModelPresets(db, ALICE)).presets).toEqual([]);
    });
  });

  test("reports a duplicate preset name as a conflict", async () => {
    await inRollback(async () => {
      await createModelPreset(db, { userId: ALICE, name: "Fast", models: ASTRA });
      expect(await createModelPreset(db, { userId: ALICE, name: "Fast", models: ASTRA })).toMatchObject({
        ok: false,
        status: 409,
      });
    });
  });

  test("falls back to the defaults when the migration is not applied yet", async () => {
    await inRollback(async () => {
      await client.query("ALTER TABLE model_settings RENAME TO model_settings_hidden");
      expect(await loadModelSettings(db)).toEqual({ models: DEFAULT_MODELS, updatedAt: null, tableMissing: true });
    });
    await inRollback(async () => {
      await client.query("ALTER TABLE model_presets RENAME TO model_presets_hidden");
      expect(await listModelPresets(db, ALICE)).toEqual({ presets: [], tableMissing: true });
    });
  });
});
