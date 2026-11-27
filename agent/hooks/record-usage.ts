import { call } from "eve/events";
import { defineHook } from "eve/hooks";
import type { AgentUsage } from "../../src/lib/parser/store.ts";
import { usageTarget, type ObservedCall } from "../../src/lib/parser/usage.ts";

// Records each role subagent's tokens and cost on its run (PRD "Run report": run trace and
// cost). eve reports a workflow tool's delegated spend as usage owned by the tool's call, and
// the call's output names the run. Both events are handled because either may arrive last; the
// call's own usage (the total across the subagent's turns) wins, and the write is an
// idempotent assignment. Failures are logged, not thrown, so they never fail the user's turn.
async function record(observed: ObservedCall, fallback?: AgentUsage) {
  const target = usageTarget(observed, observed?.usage ?? fallback);
  if (!target) return;
  try {
    const { getDb } = await import("../../src/lib/db/client.ts");
    const { recordAgentUsage } = await import("../../src/lib/parser/store.ts");
    await getDb().transaction((tx) => recordAgentUsage(tx, target));
  } catch (error) {
    console.error("record-usage: failed to record agent usage", { runId: target.runId, error });
  }
}

export default defineHook({
  events: {
    async "usage.recorded"(event, ctx) {
      const owner = event.data.owner;
      if (!owner || !("callId" in owner)) return;
      await record(call(ctx.view, owner.callId), event.data.usage);
    },
    async "call.settled"(event, ctx) {
      await record(call(ctx.view, event.data.callId));
    },
  },
});
