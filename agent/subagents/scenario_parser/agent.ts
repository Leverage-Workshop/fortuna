import { defineAgent } from "eve";
import { DEFAULT_MODELS } from "../../../src/lib/ai/models.ts";

// The scenario parser role (PRD "Agent architecture"): sees the user's scenario and as-of date,
// has no tools, and returns the breakdown as structured output.
export default defineAgent({
  description: "Breaks a scenario into actors, decision points, options, a horizon and a resolution question.",
  // Only a compile-time default: parse_scenario opens this subagent with the model saved on
  // /settings, read when the run starts (`ctx.agent("scenario_parser", { model })`).
  model: DEFAULT_MODELS.scenario_parser,
  defaultTools: false,
  // Reachable only through the parse_scenario workflow tool, which forces the output schema and
  // stores the result.
  tool: false,
});
