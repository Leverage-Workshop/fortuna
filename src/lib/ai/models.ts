// The one models file (PRD "Agent architecture"): every agent's AI Gateway model is assigned here,
// and nowhere else. Agent definitions under `agent/` import from this file, and run traces record
// the same IDs, so changing a role's model is a one-line edit.
//
// Rules from the PRD:
// - a cheap model for the parser and the market mapper, a stronger one for the constraint agents
//   and the judge;
// - the judge runs on a different vendor from the constraint agents, so their errors are less
//   correlated.
//
// Imports use relative paths with `.ts` extensions so plain-Node scripts and eve can load it.
import type { agentRole } from "../db/schema/enums.ts";

export type AgentRole = (typeof agentRole.enumValues)[number];

/** AI Gateway model IDs ("provider/model") per agent role. */
export const ROLE_MODELS = {
  scenario_parser: "anthropic/claude-haiku-5.5",
  actor: "anthropic/claude-sonnet-5.5",
  political_constraint: "anthropic/claude-sonnet-5.5",
  economic_constraint: "anthropic/claude-sonnet-5.5",
  geopolitical_constraint: "anthropic/claude-sonnet-5.5",
  legal_constraint: "anthropic/claude-sonnet-5.5",
  consensus: "anthropic/claude-sonnet-5.5",
  judge: "openai/gpt-6.2-sol",
  market_mapper: "anthropic/claude-haiku-5.5",
} as const satisfies Record<AgentRole, string>;

/** The orchestrator only routes work to the role subagents, so it gets the cheap model. */
export const ORCHESTRATOR_MODEL = "anthropic/claude-haiku-5.5";

/** The vendor half of a Gateway model ID, such as `anthropic`. */
export function modelVendor(modelId: string): string {
  const slash = modelId.indexOf("/");
  if (slash <= 0) {
    throw new Error(`Not a Gateway model ID: ${modelId}`);
  }
  return modelId.slice(0, slash);
}
