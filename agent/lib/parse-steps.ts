// Durable steps for the parse_scenario workflow tool. Each step does its own I/O (clock,
// database) so the workflow body stays deterministic on replay. Steps can retry, so each one
// either runs in a single transaction or is an idempotent assignment.
import { getDb } from "../../src/lib/db/client.ts";
import { checkAsOf, isContaminated } from "../../src/lib/parser/brief.ts";
import type { ParsedScenario } from "../../src/lib/parser/schema.ts";
import { createParseRun, failRun, storeParse, type ParseRunIds } from "../../src/lib/parser/store.ts";
import { loadModelSettings } from "../../src/lib/settings/model-settings.ts";

export type BegunParse =
  | { ok: false; error: string }
  | (ParseRunIds & { ok: true; contaminated: boolean; startedAtMs: number; parserModel: string });

/**
 * Checks the as-of date, reads the parser's model from the saved settings, then creates the
 * scenario and a running run. The model is returned so the whole run uses it, even if the
 * settings change mid-run.
 */
export async function beginParse(input: {
  scenario: string;
  asOf: string;
  eveSessionId: string;
  eveCallId: string;
}): Promise<BegunParse> {
  "use step";
  const now = new Date();
  const error = checkAsOf(input.asOf, now);
  if (error) return { ok: false, error };

  const contaminated = isContaminated(input.asOf, now);
  const { models } = await loadModelSettings(getDb());
  const ids = await getDb().transaction((tx) =>
    createParseRun(tx, { ...input, contaminated, startedAt: now }),
  );
  return { ok: true, ...ids, contaminated, startedAtMs: now.getTime(), parserModel: models.scenario_parser };
}

/** Stores a checked parse and completes the run, recording the model the parser ran on. */
export async function finishParse(
  input: ParseRunIds & { parsed: ParsedScenario; startedAtMs: number; model: string },
) {
  "use step";
  const finishedAt = new Date();
  await getDb().transaction((tx) =>
    storeParse(tx, {
      ...input,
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
