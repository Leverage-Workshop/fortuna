// Model assignment per agent role (PRD "Agent architecture"). The live assignment is chosen on the
// /settings page and stored in `model_settings`; this file holds the defaults used until it is
// saved, and the rules every assignment must pass. Runs record the model each agent actually used.
//
// Rules from the PRD:
// - a cheap model for the parser and the market mapper, a stronger one for the constraint agents
//   and the judge;
// - the judge runs on a different vendor from the constraint agents, so their errors are less
//   correlated.
//
// No server-only imports: the settings form validates with the same schema in the browser.
// Imports use relative paths with `.ts` extensions so plain-Node scripts and eve can load it.
import { z } from "zod";

/** Every model slot: the orchestrator plus the nine agent roles (the `agent_role` enum). */
export const MODEL_SLOTS = [
  "orchestrator",
  "scenario_parser",
  "actor",
  "political_constraint",
  "economic_constraint",
  "geopolitical_constraint",
  "legal_constraint",
  "consensus",
  "judge",
  "market_mapper",
] as const;

export type ModelSlot = (typeof MODEL_SLOTS)[number];

/** The nine agent roles; a test checks this matches the `agent_role` enum. */
export type AgentRole = Exclude<ModelSlot, "orchestrator">;

/** AI Gateway model IDs ("provider/model") for every slot. */
export type ModelAssignment = Record<ModelSlot, string>;

export const CONSTRAINT_ROLES = [
  "political_constraint",
  "economic_constraint",
  "geopolitical_constraint",
  "legal_constraint",
] as const satisfies readonly AgentRole[];

// Defaults (2026-12-01): the current OpenAI GPT-6.x line on AI Gateway. GPT-6.1 Terra is the
// cheap tier; GPT-6.2 Sol the stronger one. The judge stays on Anthropic, because the PRD keeps
// it on a different vendor from the constraint agents.
const CHEAP = "openai/gpt-6.1-terra";
const STRONG = "openai/gpt-6.2-sol";

export const DEFAULT_MODELS: Readonly<ModelAssignment> = Object.freeze({
  orchestrator: CHEAP,
  scenario_parser: CHEAP,
  actor: STRONG,
  political_constraint: STRONG,
  economic_constraint: STRONG,
  geopolitical_constraint: STRONG,
  legal_constraint: STRONG,
  consensus: STRONG,
  judge: "anthropic/claude-sonnet-5.5",
  market_mapper: CHEAP,
});

const GATEWAY_MODEL_ID = /^[a-z0-9-]+\/[a-z0-9._-]+$/;

/** The vendor half of a Gateway model ID, such as `openai`. */
export function modelVendor(modelId: string): string {
  const slash = modelId.indexOf("/");
  if (slash <= 0) {
    throw new Error(`Not a Gateway model ID: ${modelId}`);
  }
  return modelId.slice(0, slash);
}

const modelId = z
  .string("Required")
  .trim()
  .min(1, "Required")
  .max(120, "Must be at most 120 characters")
  .regex(GATEWAY_MODEL_ID, "Use an AI Gateway ID: provider/model, such as openai/gpt-6.2-sol");

/** A complete assignment, checked against the PRD's vendor rule. */
export const modelAssignmentSchema = z
  .object({
    orchestrator: modelId,
    scenario_parser: modelId,
    actor: modelId,
    political_constraint: modelId,
    economic_constraint: modelId,
    geopolitical_constraint: modelId,
    legal_constraint: modelId,
    consensus: modelId,
    judge: modelId,
    market_mapper: modelId,
  })
  .strict()
  .superRefine((models, ctx) => {
    const judgeVendor = modelVendor(models.judge);
    const clash = CONSTRAINT_ROLES.filter((role) => modelVendor(models[role]) === judgeVendor);
    if (clash.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["judge"],
        message: `The judge must use a different vendor from the constraint agents (${judgeVendor} is also used by ${clash.length} of them)`,
      });
    }
  }) satisfies z.ZodType<ModelAssignment>;

/**
 * Merges a stored assignment over the defaults: known slots holding a valid ID win, anything else
 * is dropped. A row saved before a slot existed still loads, with that slot at its default.
 */
export function mergeModels(stored: unknown): ModelAssignment {
  if (stored === null || typeof stored !== "object" || Array.isArray(stored)) {
    return { ...DEFAULT_MODELS };
  }
  const source = stored as Record<string, unknown>;
  const picked = Object.fromEntries(
    MODEL_SLOTS.flatMap((slot) => {
      const value = source[slot];
      return typeof value === "string" && GATEWAY_MODEL_ID.test(value) ? [[slot, value]] : [];
    }),
  );
  return { ...DEFAULT_MODELS, ...picked };
}

/** True when two assignments agree on every slot. */
export function modelsEqual(a: ModelAssignment, b: ModelAssignment): boolean {
  return MODEL_SLOTS.every((slot) => a[slot] === b[slot]);
}
