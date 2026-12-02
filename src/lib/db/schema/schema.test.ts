import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, test } from "vitest";
import * as schema from "./index";

// The twelve tables in PRD "Data model".
const PRD_TABLES = [
  "actors",
  "agent_outputs",
  "constraint_scores",
  "decision_points",
  "forecasts",
  "handoff_documents",
  "market_links",
  "market_snapshots",
  "options",
  "runs",
  "scenarios",
  "tool_calls",
];

// App tables outside the PRD's data model: model settings (feat-016), and for the tool runtime
// (feat-004) the run/eve-call link plus, in the fortuna_private schema, the agent access tables
// behind the handoff-document policies.
const SETTINGS_TABLES = ["model_presets", "model_settings"];
const AGENT_ACCESS_TABLES = ["agent_token_keys", "handoff_read_allowlist", "run_eve_calls"];

const tables = Object.values(schema as Record<string, unknown>)
  .filter((value): value is PgTable => value instanceof PgTable)
  .map((table) => getTableConfig(table));

describe("schema", () => {
  test("defines exactly the PRD's twelve tables plus the settings and agent access tables", () => {
    expect(tables.map((t) => t.name).sort()).toEqual([...PRD_TABLES, ...SETTINGS_TABLES, ...AGENT_ACCESS_TABLES].sort());
  });

  test("enables row-level security on every table", () => {
    const withoutRls = tables.filter((t) => !t.enableRLS).map((t) => t.name);
    expect(withoutRls).toEqual([]);
  });

  test("forecasts can't be removed by deleting their run", () => {
    const forecasts = getTableConfig(schema.forecasts);
    const runFk = forecasts.foreignKeys.find((fk) => fk.reference().foreignTable === schema.runs);
    expect(runFk?.onDelete).toBe("restrict");
  });
});
