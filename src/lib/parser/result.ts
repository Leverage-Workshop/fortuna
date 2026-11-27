// What the parse_scenario tool returns to the orchestrator. The usage hook reads `runId` back
// from the settled call, so this schema is shared by both.
import { z } from "zod";

export const parseToolResultSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    runId: z.uuid(),
    scenarioId: z.uuid(),
    reportPath: z.string(),
    contaminated: z.boolean(),
    actors: z.array(z.string()),
    decisionPoints: z.array(z.object({ label: z.string(), options: z.array(z.string()) })),
    horizon: z.string(),
    resolutionQuestion: z.string(),
  }),
  z.object({
    ok: z.literal(false),
    runId: z.uuid().optional(),
    error: z.string(),
    problems: z.array(z.string()).optional(),
  }),
]);

export type ParseToolResult = z.infer<typeof parseToolResultSchema>;

/** How many times the parser may answer before the run fails: one try plus one correction. */
export const MAX_PARSE_ATTEMPTS = 2;

export function reportPath(runId: string): string {
  return `/runs/${runId}`;
}
