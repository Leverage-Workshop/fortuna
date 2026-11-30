// Maps eve's delegated-usage records onto runs. eve reports what a workflow tool's child agents
// spent as usage owned by the tool's call; the call's output names the run it created.
import type { AgentRole } from "../ai/models.ts";
import { parseToolResultSchema } from "./result.ts";
import type { AgentUsage } from "./store.ts";

/** The fields of eve's call observation this mapping reads. */
export type ObservedCall = { name: string; output?: unknown; usage?: AgentUsage } | undefined;

export type UsageTarget = { runId: string; agentRole: AgentRole; usage: AgentUsage };

/** Workflow tools whose child agent's spend belongs to one role. */
const TOOL_ROLES: Readonly<Record<string, AgentRole>> = { parse_scenario: "scenario_parser" };

/**
 * Returns the run, role and usage to record for a call, or null when the call isn't a known
 * tool, hasn't produced a run ID, or has no usage yet. `usage` overrides the call's own.
 */
export function usageTarget(observed: ObservedCall, usage: AgentUsage | undefined = observed?.usage): UsageTarget | null {
  if (!observed || !usage) return null;
  const agentRole = TOOL_ROLES[observed.name];
  if (!agentRole) return null;
  const output = parseToolResultSchema.safeParse(observed.output);
  if (!output.success || !output.data.runId) return null;
  return {
    runId: output.data.runId,
    agentRole,
    usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUsd: usage.costUsd },
  };
}
