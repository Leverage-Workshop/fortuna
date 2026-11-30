// Durable steps for the parse_scenario workflow tool. Each step does its own I/O (clock,
// database) so the workflow body stays deterministic on replay. Steps can retry, so each one
// either runs in a single transaction or is an idempotent assignment.
import { ROLE_MODELS } from "../../src/lib/ai/models.ts";
import { getDb } from "../../src/lib/db/client.ts";
import { checkAsOf, isContaminated } from "../../src/lib/parser/brief.ts";
import type { ParsedScenario } from "../../src/lib/parser/schema.ts";
import { createParseRun, failRun, storeParse, type ParseRunIds } from "../../src/lib/parser/store.ts";

export type BegunParse =
  | { ok: false; error: string }
  | (ParseRunIds & { ok: true; contaminated: boolean; startedAtMs: number });

/** Checks the as-of date, then creates the scenario and a running run. */
export async function beginParse(input: {
  scenario: string;
  asOf: string;
  eveSessionId: string;
}): Promise<BegunParse> {
  "use step";
  const now = new Date();
  const error = checkAsOf(input.asOf, now);
  if (error) return { ok: false, error };

  const contaminated = isContaminated(input.asOf, now);
  const ids = await getDb().transaction((tx) =>
    createParseRun(tx, { ...input, contaminated, startedAt: now }),
  );
  return { ok: true, ...ids, contaminated, startedAtMs: now.getTime() };
}

/** Stores a checked parse and completes the run. */
export async function finishParse(input: ParseRunIds & { parsed: ParsedScenario; startedAtMs: number }) {
  "use step";
  const finishedAt = new Date();
  await getDb().transaction((tx) =>
    storeParse(tx, {
      ...input,
      model: ROLE_MODELS.scenario_parser,
      durationMs: finishedAt.getTime() - input.startedAtMs,
      finishedAt,
    }),
  );
}

/** Marks the run failed when the parse errored, was cancelled or never passed the checks. */
export async function abandonParse(input: { runId: string }) {
  "use step";
  await failRun(getDb(), { runId: input.runId, finishedAt: new Date() });
}
