// Database writes for a parse run. Callers own the transaction (the parse steps wrap
// `storeParse` in one), so tests can run these inside a rolled-back transaction.
// Imports use relative paths with `.ts` extensions so eve's bundler and plain Node agree.
import { and, eq, sql } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import type { AppDb } from "../db/types.ts";
import type { AgentRole } from "../ai/models.ts";
import { linkRunCall } from "../tools/run-context.ts";
import type { ParsedScenario } from "./schema.ts";

export type ParseRunIds = { scenarioId: string; runId: string };

/**
 * Creates the scenario and a running run for it, before the parser is called, and links the run
 * to the eve call driving it. A second call for the same eve call (a retried workflow step)
 * returns the first run if it is still running, and throws if it has ended.
 */
export async function createParseRun(
  db: AppDb,
  input: {
    scenario: string;
    asOf: string;
    contaminated: boolean;
    eveSessionId: string;
    /** The workflow tool call driving the run; role subagents find the run through it. */
    eveCallId?: string;
    startedAt: Date;
  },
): Promise<ParseRunIds> {
  // A retried workflow step finds the run its first attempt committed.
  if (input.eveCallId) {
    const [existing] = await db
      .select({ scenarioId: schema.runs.scenarioId, runId: schema.runs.id, status: schema.runs.status })
      .from(schema.runEveCalls)
      .innerJoin(schema.runs, eq(schema.runs.id, schema.runEveCalls.runId))
      .where(and(eq(schema.runEveCalls.eveSessionId, input.eveSessionId), eq(schema.runEveCalls.eveCallId, input.eveCallId)));
    if (existing) {
      if (existing.status !== "running") throw new Error(`Run ${existing.runId} for this call has already ${existing.status}.`);
      return { scenarioId: existing.scenarioId, runId: existing.runId };
    }
  }
  const [scenario] = await db
    .insert(schema.scenarios)
    .values({ text: input.scenario.trim(), asOf: input.asOf, contaminated: input.contaminated })
    .returning({ id: schema.scenarios.id });
  const [run] = await db
    .insert(schema.runs)
    .values({
      scenarioId: scenario!.id,
      eveSessionId: input.eveSessionId,
      status: "running",
      startedAt: input.startedAt,
    })
    .returning({ id: schema.runs.id });
  if (input.eveCallId) {
    await linkRunCall(db, { runId: run!.id, eveSessionId: input.eveSessionId, eveCallId: input.eveCallId });
  }
  return { scenarioId: scenario!.id, runId: run!.id };
}

/**
 * Stores a checked parse: horizon and resolution question on the scenario, the actors,
 * decision points (with actor IDs resolved from names) and options, the parser's agent output,
 * and marks the run completed. Token usage and cost arrive later via `recordAgentUsage`.
 * Does nothing unless the run is still running: a workflow step can retry after its commit.
 */
export async function storeParse(
  db: AppDb,
  input: ParseRunIds & { parsed: ParsedScenario; model: string; durationMs: number; finishedAt: Date },
): Promise<void> {
  const { scenarioId, runId, parsed } = input;

  // Locks the run so a concurrent retry waits, then sees it completed.
  const [run] = await db.select({ status: schema.runs.status }).from(schema.runs).where(eq(schema.runs.id, runId)).for("update");
  if (run?.status !== "running") return;

  await db
    .update(schema.scenarios)
    .set({ horizon: parsed.horizon, resolutionQuestion: parsed.resolutionQuestion })
    .where(eq(schema.scenarios.id, scenarioId));

  const actorRows = await db
    .insert(schema.actors)
    .values(parsed.actors.map((a) => ({ scenarioId, name: a.name, regimeType: a.regimeType, profile: a.profile })))
    .returning({ id: schema.actors.id, name: schema.actors.name });
  const actorId = new Map(actorRows.map((a) => [a.name.trim().toLowerCase(), a.id]));
  const resolveActor = (name: string) => {
    const id = actorId.get(name.trim().toLowerCase());
    if (!id) throw new Error(`Unknown actor "${name}": run checkParse before storeParse`);
    return id;
  };

  for (const [i, dp] of parsed.decisionPoints.entries()) {
    const [row] = await db
      .insert(schema.decisionPoints)
      .values({ scenarioId, label: dp.label, actorIds: dp.actors.map(resolveActor), position: i + 1 })
      .returning({ id: schema.decisionPoints.id });
    await db
      .insert(schema.options)
      .values(dp.options.map((label, j) => ({ decisionPointId: row!.id, label, position: j + 1 })));
  }

  const { rationale, ...output } = parsed;
  await db.insert(schema.agentOutputs).values({
    runId,
    agentRole: "scenario_parser",
    model: input.model,
    outputJson: output,
    rationale,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    createdAt: input.finishedAt,
  });

  await db
    .update(schema.runs)
    .set({ status: "completed", finishedAt: input.finishedAt })
    .where(eq(schema.runs.id, runId));
}

/** Marks a running run failed, e.g. when the parser's output never passed the checks. */
export async function failRun(db: AppDb, input: { runId: string; finishedAt: Date }): Promise<void> {
  await db
    .update(schema.runs)
    .set({ status: "failed", finishedAt: input.finishedAt })
    .where(and(eq(schema.runs.id, input.runId), eq(schema.runs.status, "running")));
}

export type AgentUsage = { inputTokens: number; outputTokens: number; costUsd?: number };

/**
 * Records one agent's token usage and cost on its output row, then sets the run's cost to the
 * sum of its agents' costs. Both writes are assignments, so a repeated event changes nothing.
 * Returns false when the run has no output for that role yet.
 */
export async function recordAgentUsage(
  db: AppDb,
  input: { runId: string; agentRole: AgentRole; usage: AgentUsage },
): Promise<boolean> {
  const updated = await db
    .update(schema.agentOutputs)
    .set({
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      costUsd: input.usage.costUsd ?? null,
    })
    .where(and(eq(schema.agentOutputs.runId, input.runId), eq(schema.agentOutputs.agentRole, input.agentRole)))
    .returning({ id: schema.agentOutputs.id });
  if (updated.length === 0) return false;

  await db
    .update(schema.runs)
    .set({
      costUsd: sql`(SELECT coalesce(sum(${schema.agentOutputs.costUsd}), 0) FROM ${schema.agentOutputs} WHERE ${schema.agentOutputs.runId} = ${input.runId})`,
    })
    .where(eq(schema.runs.id, input.runId));
  return true;
}
