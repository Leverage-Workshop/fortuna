// Runs only when DATABASE_URL is set, against a database migrated with `npm run db:migrate`.
// Each test runs inside a transaction that is rolled back, so it leaves no rows behind.
import { eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildPoolConfig } from "@/lib/db/config";
import * as schema from "@/lib/db/schema";
import type { ParsedScenario } from "@/lib/parser/schema";
import { createParseRun, failRun, recordAgentUsage, storeParse } from "@/lib/parser/store";
import { loadRunReport } from "@/lib/report/load-run-report";

const parsed: ParsedScenario = {
  actors: [
    { name: "UK Government", regimeType: "democratic", profile: "New leadership after the referendum." },
    { name: "EU27", regimeType: "democratic", profile: "The 27 remaining member states." },
  ],
  decisionPoints: [
    { label: "Article 50 timing", actors: ["UK Government"], options: ["Invoke within 12 months", "Delay"] },
    { label: "Exit form", actors: ["uk government", "EU27"], options: ["Deal", "No deal", "Extension"] },
  ],
  horizon: "2020-12-31",
  resolutionQuestion: "UK is no longer an EU member state on 31 December 2020.",
  rationale: "Two actors, two decision points.",
};

describe.skipIf(!process.env.DATABASE_URL)("parse run storage (integration)", () => {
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
      await fn();
    } finally {
      await client.query("ROLLBACK");
    }
  }

  const startedAt = new Date("2026-11-27T12:00:00Z");
  const finishedAt = new Date("2026-11-27T12:00:04Z");
  const newRun = () =>
    createParseRun(db, {
      scenario: "  Will the UK leave the EU by 2020?  ",
      asOf: "2016-07-01",
      contaminated: true,
      eveSessionId: "sess_test",
      startedAt,
    });

  test("stores a parse and the report shows it", async () => {
    await inRollback(async () => {
      const ids = await newRun();
      await storeParse(db, { ...ids, parsed, model: "anthropic/claude-haiku-5.5", durationMs: 4000.4, finishedAt });

      const report = await loadRunReport(db, ids.runId);
      expect(report!.scenario).toMatchObject({
        text: "Will the UK leave the EU by 2020?",
        asOf: "2016-07-01",
        horizon: "2020-12-31",
        resolutionQuestion: parsed.resolutionQuestion,
        contaminated: true,
      });
      expect(report!.run).toMatchObject({ status: "completed", eveSessionId: "sess_test", costUsd: 0 });
      expect(report!.actors.map((a) => [a.name, a.regimeType]).sort()).toEqual([
        ["EU27", "democratic"],
        ["UK Government", "democratic"],
      ]);
      expect(report!.decisionPoints.map((dp) => [dp.position, dp.label, dp.options.map((o) => o.label)])).toEqual([
        [1, "Article 50 timing", ["Invoke within 12 months", "Delay"]],
        [2, "Exit form", ["Deal", "No deal", "Extension"]],
      ]);

      // The joint decision resolves both names, case-insensitively, to actor IDs.
      const actorIds = new Map(report!.actors.map((a) => [a.name, a.id]));
      const { rows } = await client.query<{ actor_ids: string[] }>(
        "SELECT actor_ids FROM decision_points WHERE scenario_id = $1 AND position = 2",
        [ids.scenarioId],
      );
      expect(rows[0]?.actor_ids).toEqual([actorIds.get("UK Government"), actorIds.get("EU27")]);

      expect(report!.decisionPoints[1]!.actorNames).toEqual(["UK Government", "EU27"]);
      expect(report!.agentOutputs).toMatchObject([
        { agentRole: "scenario_parser", model: "anthropic/claude-haiku-5.5", durationMs: 4000, costUsd: null },
      ]);

      const output = await client.query<{ rationale: string; output_json: Record<string, unknown> }>(
        "SELECT rationale, output_json FROM agent_outputs WHERE run_id = $1",
        [ids.runId],
      );
      expect(output.rows[0]?.rationale).toBe(parsed.rationale);
      expect(output.rows[0]?.output_json).toEqual({
        actors: parsed.actors,
        decisionPoints: parsed.decisionPoints,
        horizon: parsed.horizon,
        resolutionQuestion: parsed.resolutionQuestion,
      });
    });
  });

  test("records agent usage idempotently and sums run cost", async () => {
    await inRollback(async () => {
      const ids = await newRun();
      const before = await recordAgentUsage(db, {
        runId: ids.runId,
        agentRole: "scenario_parser",
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 1 },
      });
      expect(before).toBe(false);

      await storeParse(db, { ...ids, parsed, model: "m/m", durationMs: 1, finishedAt });
      const usage = { inputTokens: 1200, outputTokens: 340, costUsd: 0.000291 };
      expect(await recordAgentUsage(db, { runId: ids.runId, agentRole: "scenario_parser", usage })).toBe(true);
      expect(await recordAgentUsage(db, { runId: ids.runId, agentRole: "scenario_parser", usage })).toBe(true);

      const report = await loadRunReport(db, ids.runId);
      expect(report!.run.costUsd).toBeCloseTo(0.000291, 6);
      expect(report!.agentOutputs[0]).toMatchObject({ inputTokens: 1200, outputTokens: 340 });
      expect(report!.agentOutputs[0]!.costUsd).toBeCloseTo(0.000291, 6);
    });
  });

  test("a retried store changes nothing once the run has completed", async () => {
    await inRollback(async () => {
      const ids = await newRun();
      const store = () => storeParse(db, { ...ids, parsed, model: "m/m", durationMs: 1, finishedAt });
      await store();
      await store();
      const report = await loadRunReport(db, ids.runId);
      expect(report!.actors).toHaveLength(2);
      expect(report!.decisionPoints).toHaveLength(2);
      expect(report!.agentOutputs).toHaveLength(1);
    });
  });

  test("failing a run never overwrites a completed one", async () => {
    await inRollback(async () => {
      const ids = await newRun();
      await storeParse(db, { ...ids, parsed, model: "m/m", durationMs: 1, finishedAt });
      await failRun(db, { runId: ids.runId, finishedAt: new Date("2026-11-27T13:00:00Z") });
      const report = await loadRunReport(db, ids.runId);
      expect(report!.run.status).toBe("completed");
    });
  });

  test("a failed parse leaves a failed run with no breakdown", async () => {
    await inRollback(async () => {
      const ids = await newRun();
      await failRun(db, { runId: ids.runId, finishedAt });
      const report = await loadRunReport(db, ids.runId);
      expect(report!.run).toMatchObject({ status: "failed" });
      expect(report!.actors).toEqual([]);
      expect(report!.agentOutputs).toEqual([]);
    });
  });
  test("a retried run start for the same eve call returns the first run", async () => {
    await inRollback(async () => {
      const start = () =>
        createParseRun(db, {
          scenario: "Will the UK leave the EU by 2020?",
          asOf: "2016-07-01",
          contaminated: true,
          eveSessionId: "sess_retry",
          eveCallId: "call_retry",
          startedAt,
        });
      const first = await start();
      expect(await start()).toEqual(first);
      expect(await db.$count(schema.runs, eq(schema.runs.eveSessionId, "sess_retry"))).toBe(1);
      expect(await db.$count(schema.scenarios, eq(schema.scenarios.id, first.scenarioId))).toBe(1);
      const links = await db.select().from(schema.runEveCalls).where(eq(schema.runEveCalls.runId, first.runId));
      expect(links).toMatchObject([{ eveSessionId: "sess_retry", eveCallId: "call_retry" }]);

      // Once the run has ended, a late retry is refused rather than handed the old run.
      await failRun(db, { runId: first.runId, finishedAt });
      await expect(start()).rejects.toThrow(/already failed/);
    });
  });
});
