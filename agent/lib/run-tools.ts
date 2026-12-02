// eve tool definitions for role subagents, built on the tool runtime in src/lib/tools. A role
// subagent exports one per tool file, fixing its role in code:
//
//   // agent/subagents/judge/tools/read_document.ts
//   export default readDocumentTool("judge");
//
// The model never supplies the run, its role or a date cutoff: the run comes from the workflow
// call that opened the subagent (`ctx.session.parent`), the role from the file, and the cutoff
// from the run's as-of date.
import { defineTool } from "eve/tools";
import { z } from "zod";
import type { AgentRole } from "../../src/lib/ai/models.ts";
import { getDb } from "../../src/lib/db/client.ts";
import { getBrief } from "../../src/lib/tools/brief.ts";
import { MAX_DOCUMENT_CHARS, readDocument, writeDocument } from "../../src/lib/tools/handoff.ts";
import { resolveRunContext } from "../../src/lib/tools/run-context.ts";
import { runTool, type ToolResult, type ToolRunContext } from "../../src/lib/tools/runtime.ts";

// Input keys a model might use to pick its own time window. A dated tool that takes a date range
// (start/end, since/until, ...) under another name must clamp it to `ctx.cutoff` itself: this
// check catches only the obvious names, it doesn't make a range safe.
const RESERVED_INPUT_KEYS = /^(cutoff|as_?of|asOf)$/i;

type RunToolSpec<S extends z.ZodObject, T extends Record<string, unknown>> = {
  description: string;
  inputSchema: S;
  /** True when results carry dates; the call's cutoff is then recorded in the evidence ledger. */
  dated: boolean;
  /** What the ledger stores as the call's arguments, when the input is content rather than a query. */
  recordArgs?: (input: z.infer<S>) => Record<string, unknown>;
  run: (input: z.infer<S>, ctx: ToolRunContext) => Promise<ToolResult<T>>;
};

/** Wraps a tool implementation so every call is tied to its run, cut off and recorded. */
export function defineRunTool<S extends z.ZodObject, T extends Record<string, unknown>>(
  role: AgentRole,
  spec: RunToolSpec<S, T>,
) {
  const reserved = Object.keys(spec.inputSchema.shape).filter((key) => RESERVED_INPUT_KEYS.test(key));
  if (reserved.length > 0) {
    throw new Error(`Tool input must not let the model set the cutoff: remove ${reserved.join(", ")}`);
  }
  return defineTool({
    description: spec.description,
    inputSchema: spec.inputSchema,
    async execute(input: z.infer<S>, ctx) {
      const db = getDb();
      const run = await resolveRunContext(db, ctx.session.parent);
      return runTool(
        db,
        { tool: ctx.toolName, dated: spec.dated },
        { run, role, args: input, recordedArgs: spec.recordArgs?.(input) },
        (toolCtx) => spec.run(input, toolCtx),
      );
    },
  });
}

export const readDocumentTool = (role: AgentRole) =>
  defineRunTool(role, {
    description:
      "Read a handoff document (a Markdown dossier another agent wrote in this run) by its ID. Only documents your role is allowed to read are returned.",
    inputSchema: z.object({ documentId: z.uuid().describe("The document ID you were given.") }),
    dated: false,
    run: ({ documentId }, ctx) => readDocument(ctx, documentId),
  });

export const writeDocumentTool = (role: AgentRole) =>
  defineRunTool(role, {
    description:
      "Save a Markdown dossier for later agents in this run and get its document ID. Put long material here and return the ID instead of the text.",
    inputSchema: z.object({ markdown: z.string().min(1).max(MAX_DOCUMENT_CHARS).describe("The full dossier, in Markdown.") }),
    dated: false,
    // The dossier itself lives in handoff_documents, behind its policies; the ledger gets its size.
    recordArgs: ({ markdown }) => ({ chars: markdown.length }),
    run: ({ markdown }, ctx) => writeDocument(ctx, markdown),
  });

export const getBriefTool = (role: AgentRole) =>
  defineRunTool(role, {
    description:
      "Get this run's brief: as-of date, horizon, resolution question, actors, and the decision points with their options and IDs.",
    inputSchema: z.object({}),
    dated: false,
    run: (_input, ctx) => getBrief(ctx),
  });
