import { defineAgent, defineDynamic } from "eve";
import { getDb } from "../src/lib/db/client.ts";
import { loadModelSettings } from "../src/lib/settings/model-settings.ts";

// The orchestrator: it takes a scenario from the user and delegates each step of a run to the
// role subagents through authored workflow tools (PRD "How eve enforces this").
export default defineAgent({
  description: "Fortuna's run orchestrator: turns a scenario and as-of date into a stored run.",
  // Chosen on /settings. Read once per turn (memoized), so a change applies from the next turn.
  model: defineDynamic((ctx) =>
    ctx.memo(["orchestrator-model", ctx.turn?.id ?? null], async () => (await loadModelSettings(getDb())).models.orchestrator),
  ),
  // Only the authored tools: no bash, files or web, and no built-in `agent` copy, so the
  // orchestrator can delegate only to the declared roles.
  defaultTools: false,
  tool: false,
});
