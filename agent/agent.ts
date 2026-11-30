import { defineAgent } from "eve";
import { ORCHESTRATOR_MODEL } from "../src/lib/ai/models.ts";

// The orchestrator: it takes a scenario from the user and delegates each step of a run to the
// role subagents through authored workflow tools (PRD "How eve enforces this").
export default defineAgent({
  description: "Fortuna's run orchestrator: turns a scenario and as-of date into a stored run.",
  model: ORCHESTRATOR_MODEL,
  // Only the authored tools: no bash, files or web, and no built-in `agent` copy, so the
  // orchestrator can delegate only to the declared roles.
  defaultTools: false,
  tool: false,
});
