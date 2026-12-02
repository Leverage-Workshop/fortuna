import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";
import { buildCorrection, buildParserBrief } from "../../src/lib/parser/brief.ts";
import { MAX_PARSE_ATTEMPTS, reportPath, type ParseToolResult } from "../../src/lib/parser/result.ts";
import { parsedScenarioSchema } from "../../src/lib/parser/schema.ts";
import { checkParse } from "../../src/lib/parser/validate.ts";
import { abandonParse, beginParse, finishParse } from "../lib/parse-steps.ts";

// Starts a run: stores the scenario, has the scenario_parser subagent break it down as
// structured output, checks the breakdown in code (one correction round), and stores it.
// A workflow tool so each step is checkpointed and the subagent's turn holds no compute.
export default defineWorkflowTool({
  description:
    "Start a Fortuna run: parse a scenario into actors, decision points and options, and store it. Returns the run ID.",
  inputSchema: z.object({
    scenario: z.string().trim().min(10).max(4000).describe("The user's scenario, verbatim."),
    asOf: z.iso.date().describe("The as-of date the user gave, YYYY-MM-DD."),
  }),
  async execute(input, ctx): Promise<ParseToolResult> {
    "use workflow";
    // The session and call IDs let role subagents opened by this call find the run (their
    // `ctx.session.parent`), so their tools never take a run ID from the model.
    const begun = await beginParse({ ...input, eveSessionId: ctx.session.id, eveCallId: ctx.callId });
    if (!begun.ok) return { ok: false, error: begun.error };

    const parser = ctx.agent("scenario_parser", { model: begun.parserModel });
    let message = buildParserBrief(input);
    let problems: string[] = [];

    try {
      for (let attempt = 1; attempt <= MAX_PARSE_ATTEMPTS; attempt++) {
        const response = await parser.send(message, { outputSchema: parsedScenarioSchema, signal: ctx.abortSignal });
        const result = await response.result();
        if (result.status !== "completed") {
          problems = [result.status === "failed" ? result.error.message : "The parser was cancelled."];
          break;
        }

        const check = checkParse(result.data, input.asOf);
        if (check.ok) {
          const { parsed } = check;
          await finishParse({
            scenarioId: begun.scenarioId,
            runId: begun.runId,
            parsed,
            startedAtMs: begun.startedAtMs,
            model: begun.parserModel,
          });
          return {
            ok: true,
            runId: begun.runId,
            scenarioId: begun.scenarioId,
            reportPath: reportPath(begun.runId),
            contaminated: begun.contaminated,
            actors: parsed.actors.map((a) => `${a.name} (${a.regimeType})`),
            decisionPoints: parsed.decisionPoints.map((dp) => ({ label: dp.label, options: dp.options })),
            horizon: parsed.horizon,
            resolutionQuestion: parsed.resolutionQuestion,
          };
        }
        problems = check.problems;
        message = buildCorrection(problems);
      }
    } catch (error) {
      // A throw (a step out of retries, or a cancelled call) must not leave the run "running".
      await abandonParse({ runId: begun.runId });
      throw error;
    }

    await abandonParse({ runId: begun.runId });
    return { ok: false, runId: begun.runId, error: "The parser did not produce a valid breakdown.", problems };
  },
});
