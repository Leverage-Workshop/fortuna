// Which run a tool call belongs to, and the date cutoff it gets. Neither comes from the model:
// the run is found from the eve session that called the tool, and the cutoff from the run's
// as-of date (PRD "Agent architecture": the wrapper sets the cutoff, the model never chooses it).
import "server-only";
import { and, eq } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import type { AppDb } from "../db/types.ts";

export type RunContext = { runId: string; scenarioId: string; asOf: string };

/** The eve call that opened the calling subagent: its `ctx.session.parent`. */
export type ParentCall = { sessionId: string; callId: string };

export class RunContextError extends Error {}

/**
 * Records that eve call `call` drives `runId`, so role subagents it opens can find the run. Every
 * workflow tool call that runs a stage of a run (the parse, and later stages) calls this in a step
 * before opening any subagent. Repeating it for the same run is a no-op; linking a call that
 * already drives another run throws.
 */
export async function linkRunCall(
  db: AppDb,
  input: { runId: string; eveSessionId: string; eveCallId: string },
): Promise<void> {
  await db.insert(schema.runEveCalls).values(input).onConflictDoNothing();
  const [link] = await db
    .select({ runId: schema.runEveCalls.runId })
    .from(schema.runEveCalls)
    .where(and(eq(schema.runEveCalls.eveSessionId, input.eveSessionId), eq(schema.runEveCalls.eveCallId, input.eveCallId)));
  if (link?.runId !== input.runId) {
    throw new RunContextError(`eve call ${input.eveCallId} already drives run ${link?.runId}.`);
  }
}

/**
 * Finds the running run driven by `parent`, the workflow tool call that opened the calling role
 * subagent (see `linkRunCall`). Throws when the call drives no run, or the run is no longer
 * running, so a stray or late call can't act on it.
 */
export async function resolveRunContext(db: AppDb, parent: ParentCall | undefined): Promise<RunContext> {
  if (!parent) throw new RunContextError("This tool runs only inside a Fortuna run's role subagent.");
  const [run] = await db
    .select({ runId: schema.runs.id, scenarioId: schema.runs.scenarioId, status: schema.runs.status, asOf: schema.scenarios.asOf })
    .from(schema.runEveCalls)
    .innerJoin(schema.runs, eq(schema.runs.id, schema.runEveCalls.runId))
    .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.runs.scenarioId))
    .where(and(eq(schema.runEveCalls.eveSessionId, parent.sessionId), eq(schema.runEveCalls.eveCallId, parent.callId)));
  if (!run) throw new RunContextError("No Fortuna run is linked to this session.");
  if (run.status !== "running") throw new RunContextError(`Run ${run.runId} is ${run.status}, not running.`);
  return { runId: run.runId, scenarioId: run.scenarioId, asOf: run.asOf };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The latest instant a date-bearing tool may return data from: the end of the as-of day (UTC),
 * or `now` when that is earlier, so a live run (as of today) is cut off at the moment of the call.
 */
export function cutoffFor(asOf: string, now: Date): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`Invalid as-of date: ${asOf}`);
  const endOfDay = new Date(Date.parse(`${asOf}T00:00:00Z`) + DAY_MS);
  return endOfDay < now ? endOfDay : now;
}
