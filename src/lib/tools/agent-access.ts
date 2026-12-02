// Runs queries as an agent role instead of the table owner, so row-level security applies (PRD
// "How eve enforces this"). Never the Supabase service-role key: the app's own login switches to
// the `fortuna_agent` role for one transaction and presents a signed token naming the run and
// the caller's role. Imports use relative paths with `.ts` extensions so eve and plain Node agree.
import "server-only";
import { eq, sql } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import type { AppDb } from "../db/types.ts";
import { signAgentToken, type AgentClaims } from "./agent-token.ts";

// The key never changes after migration 0004 creates it, so one read per process is enough.
let cachedKey: Promise<Buffer> | undefined;

async function readTokenKey(db: AppDb): Promise<Buffer> {
  const [row] = await db
    .select({ key: schema.agentTokenKeys.key })
    .from(schema.agentTokenKeys)
    .where(eq(schema.agentTokenKeys.id, 1));
  if (!row) throw new Error("Agent token key missing: apply migration 0004_agent_access");
  return Buffer.from(row.key);
}

function tokenKey(db: AppDb): Promise<Buffer> {
  cachedKey ??= readTokenKey(db).catch((error) => {
    cachedKey = undefined;
    throw error;
  });
  return cachedKey;
}

export class AgentTokenRejectedError extends Error {}

/**
 * Runs `fn` in a transaction as `fortuna_agent`, with a token for `claims`. Inside it, the
 * handoff_documents policies decide what the caller may read and write. The role and token are
 * reset before the transaction ends, so a caller's own enclosing transaction (tests) is left as
 * the owner again; a rollback reverts them anyway.
 */
export async function withAgentAccess<T>(db: AppDb, claims: AgentClaims, fn: (tx: AppDb) => Promise<T>): Promise<T> {
  const key = await tokenKey(db);
  return db.transaction(async (tx) => {
    // Signed once the transaction holds a connection, so pool waits don't eat into its lifetime.
    const token = signAgentToken(key, claims);
    await tx.execute(sql`SELECT set_config('fortuna.agent_token', ${token}, true)`);
    // Checked up front: a rejected token would otherwise look like "no such document".
    const check = await tx.execute(sql`SELECT fortuna_private.agent_claims() IS NOT NULL AS ok`);
    if (check.rows[0]?.ok !== true) {
      throw new AgentTokenRejectedError("The database rejected the agent token (clock skew or a changed key).");
    }
    await tx.execute(sql`SET LOCAL ROLE fortuna_agent`);
    const result = await fn(tx);
    await tx.execute(sql`RESET ROLE`);
    await tx.execute(sql`SELECT set_config('fortuna.agent_token', '', true)`);
    return result;
  });
}
