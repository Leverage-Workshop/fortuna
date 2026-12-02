// The tool wrapper every agent tool goes through (PRD "Tools and data sources": rules for every
// tool). It sets the cutoff from the run's as-of date, runs the tool, and records the call in
// tool_calls (arguments, cutoff, result summary, source URL, retrieval time) for the report's
// evidence ledger. The returned `toolCallId` is what constraint scores cite as evidence.
import "server-only";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import type { AppDb } from "../db/types.ts";
import type { AgentRole } from "../ai/models.ts";
import { cutoffFor, type RunContext } from "./run-context.ts";

/** What a tool's implementation sees: never anything the model chose about time or identity. */
export type ToolRunContext = RunContext & {
  role: AgentRole;
  /** Data dated after this instant must be dropped, and any date range the tool takes clamped to it. */
  cutoff: Date;
  db: AppDb;
};

/** What a tool returns to the wrapper: the model's output plus the ledger fields. */
export type ToolResult<T extends Record<string, unknown>> = {
  output: T;
  /** One line for the evidence ledger. */
  summary: string;
  sourceUrl?: string | null;
  /** When the source was read; defaults to when the call finished. */
  retrievedAt?: Date;
};

export type ToolCallSpec = {
  tool: string;
  /** True for tools whose results carry dates: their cutoff is recorded with the call. */
  dated: boolean;
};

const MAX_SUMMARY = 2000;
const PENDING_SUMMARY = "Running";

/** Cuts by code point, so a summary never ends in half a surrogate pair. */
export function clipSummary(text: string): string {
  const chars = Array.from(text);
  return chars.length > MAX_SUMMARY ? `${chars.slice(0, MAX_SUMMARY - 1).join("")}…` : text;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs one tool call for `role` in `run` and records it. The ledger row is written before the
 * tool runs, so a call that has effects (write_document) always has a row, and a failing ledger
 * write stops the call before its effects instead of after them. The result is filled in once the
 * tool returns; if that update fails, the call still succeeds, so the model never repeats an
 * effect because of the ledger. A failed call keeps its error as the summary and is rethrown.
 *
 * `recordedArgs` replaces the arguments stored in the ledger, for tools whose input is content
 * rather than a query (a dossier's text belongs in handoff_documents, not in tool_calls).
 */
export async function runTool<T extends Record<string, unknown>>(
  db: AppDb,
  spec: ToolCallSpec,
  call: { run: RunContext; role: AgentRole; args: unknown; recordedArgs?: unknown; now?: Date },
  execute: (ctx: ToolRunContext) => Promise<ToolResult<T>>,
): Promise<T & { toolCallId: string }> {
  const cutoff = cutoffFor(call.run.asOf, call.now ?? new Date());
  const [row] = await db
    .insert(schema.toolCalls)
    .values({
      runId: call.run.runId,
      agentRole: call.role,
      tool: spec.tool,
      argsJson: call.recordedArgs ?? call.args ?? {},
      cutoff: spec.dated ? cutoff : null,
      resultSummary: PENDING_SUMMARY,
    })
    .returning({ id: schema.toolCalls.id });
  const toolCallId = row!.id;

  const finish = async (fields: { summary: string; sourceUrl?: string | null; retrievedAt?: Date }) => {
    try {
      await db
        .update(schema.toolCalls)
        .set({
          resultSummary: clipSummary(fields.summary),
          sourceUrl: fields.sourceUrl ?? null,
          retrievedAt: fields.retrievedAt ?? new Date(),
        })
        .where(eq(schema.toolCalls.id, toolCallId));
    } catch (error) {
      console.error("runTool: failed to record the result of a tool call", { toolCallId, error });
    }
  };

  let result: ToolResult<T>;
  try {
    result = await execute({ ...call.run, role: call.role, cutoff, db });
  } catch (error) {
    await finish({ summary: `Failed: ${errorText(error)}` });
    throw error;
  }
  await finish(result);
  return { ...result.output, toolCallId };
}
