// Short-lived tokens that tell the database which run and agent role a tool call acts for (PRD
// "How eve enforces this"). The database checks them in `fortuna_private.agent_claims()`
// (migration 0004_agent_access), so the two must agree on the format:
// hex(payload JSON) "." hex(HMAC-SHA256(key, hex payload)).
import "server-only";
import { createHmac } from "node:crypto";
import type { AgentRole } from "../ai/models.ts";

/**
 * Covers one tool's queries plus clock skew between the app and the database. The token is set
 * with set_config(..., true), so it dies with its transaction whatever its expiry.
 */
export const AGENT_TOKEN_TTL_SECONDS = 300;

export type AgentClaims = { runId: string; agentRole: AgentRole };

export function signAgentToken(
  key: Buffer,
  claims: AgentClaims,
  now: Date = new Date(),
  ttlSeconds: number = AGENT_TOKEN_TTL_SECONDS,
): string {
  if (key.length < 32) throw new Error("agent token key must be at least 32 bytes");
  const payload = JSON.stringify({
    run_id: claims.runId,
    agent_role: claims.agentRole,
    exp: Math.floor(now.getTime() / 1000) + ttlSeconds,
  });
  const payloadHex = Buffer.from(payload, "utf8").toString("hex");
  const signature = createHmac("sha256", key).update(payloadHex, "utf8").digest("hex");
  return `${payloadHex}.${signature}`;
}
