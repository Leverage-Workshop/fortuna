// read_document and write_document (PRD "Tools and data sources": all roles). Long material moves
// between agents as Markdown dossiers stored by ID, never through the orchestrator's context.
// Both run as the agent role (withAgentAccess), so row-level security checks every query; the
// read also filters on the caller's allowlist in code, so either layer alone blocks a forbidden read.
import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import { withAgentAccess } from "./agent-access.ts";
import { HANDOFF_READ_ALLOWLIST } from "./allowlist.ts";
import type { ToolResult, ToolRunContext } from "./runtime.ts";

/** About 25,000 words: room for a full dossier, small enough to keep a reader's context sane. */
export const MAX_DOCUMENT_CHARS = 150_000;

export type ReadDocumentOutput = {
  documentId: string;
  authorRole: string;
  createdAt: string;
  markdown: string;
};

export type WriteDocumentOutput = { documentId: string };

/**
 * One handoff document of the caller's run, if the caller's role may read its author's. The same
 * error covers "doesn't exist" and "not allowed", so a role learns nothing about documents it
 * can't read.
 */
export async function readDocument(ctx: ToolRunContext, documentId: string): Promise<ToolResult<ReadDocumentOutput>> {
  const readable = HANDOFF_READ_ALLOWLIST[ctx.role];
  const [doc] = await withAgentAccess(ctx.db, { runId: ctx.runId, agentRole: ctx.role }, (tx) =>
    tx
      .select({
        id: schema.handoffDocuments.id,
        authorRole: schema.handoffDocuments.authorRole,
        markdown: schema.handoffDocuments.markdown,
        createdAt: schema.handoffDocuments.createdAt,
      })
      .from(schema.handoffDocuments)
      .where(
        and(
          eq(schema.handoffDocuments.id, documentId),
          eq(schema.handoffDocuments.runId, ctx.runId),
          inArray(schema.handoffDocuments.authorRole, [...readable]),
        ),
      ),
  );
  if (!doc) throw new Error(`No document ${documentId} that ${ctx.role} may read in this run.`);
  return {
    output: {
      documentId: doc.id,
      authorRole: doc.authorRole,
      createdAt: doc.createdAt.toISOString(),
      markdown: doc.markdown,
    },
    summary: `Read ${doc.authorRole} document ${doc.id} (${doc.markdown.length} chars)`,
  };
}

/** Stores a dossier authored by the caller's role in the caller's run and returns its ID. */
export async function writeDocument(ctx: ToolRunContext, markdown: string): Promise<ToolResult<WriteDocumentOutput>> {
  const text = markdown.trim();
  if (!text) throw new Error("The document is empty.");
  if (text.length > MAX_DOCUMENT_CHARS) throw new Error(`The document is over ${MAX_DOCUMENT_CHARS} characters.`);
  // The ID is made here, not returned by the insert: RETURNING would also need the row to pass
  // the read policy.
  const id = randomUUID();
  await withAgentAccess(ctx.db, { runId: ctx.runId, agentRole: ctx.role }, (tx) =>
    tx.insert(schema.handoffDocuments).values({ id, runId: ctx.runId, authorRole: ctx.role, markdown: text }),
  );
  return { output: { documentId: id }, summary: `Wrote ${ctx.role} document ${id} (${text.length} chars)` };
}
