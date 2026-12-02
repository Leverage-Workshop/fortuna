import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { CONSTRAINT_ROLES, MODEL_SLOTS, type AgentRole } from "../ai/models.ts";
import { signAgentToken } from "./agent-token.ts";
import { canRead, HANDOFF_READ_ALLOWLIST } from "./allowlist.ts";
import { cutoffFor } from "./run-context.ts";
import { clipSummary } from "./runtime.ts";

const ROLES = MODEL_SLOTS.filter((s): s is AgentRole => s !== "orchestrator");
const key = Buffer.alloc(32, 7);

describe("signAgentToken", () => {
  test("hex payload with the run, role and expiry, signed over the hex payload", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const token = signAgentToken(key, { runId: "r-1", agentRole: "judge" }, now, 60);
    const [payloadHex, signature] = token.split(".");
    expect(JSON.parse(Buffer.from(payloadHex!, "hex").toString("utf8"))).toEqual({
      run_id: "r-1",
      agent_role: "judge",
      exp: now.getTime() / 1000 + 60,
    });
    expect(signature).toBe(createHmac("sha256", key).update(payloadHex!).digest("hex"));
    expect(token).toMatch(/^([0-9a-f]{2})+\.[0-9a-f]{64}$/);
  });

  test("refuses a short key", () => {
    expect(() => signAgentToken(Buffer.alloc(16), { runId: "r", agentRole: "actor" })).toThrow(/32 bytes/);
  });
});

describe("cutoffFor", () => {
  test("a past as-of date cuts off at the end of that day (UTC)", () => {
    expect(cutoffFor("2016-07-01", new Date("2026-12-02T12:00:00Z")).toISOString()).toBe("2016-07-02T00:00:00.000Z");
  });

  test("a live run (as of today) cuts off at the moment of the call", () => {
    const now = new Date("2026-12-02T12:34:56Z");
    expect(cutoffFor("2026-12-02", now)).toEqual(now);
  });

  test("rejects a malformed date", () => {
    expect(() => cutoffFor("July 2016", new Date())).toThrow(/as-of/);
  });
});

describe("clipSummary", () => {
  test("keeps short summaries and cuts long ones by code point", () => {
    expect(clipSummary("ok")).toBe("ok");
    const clipped = clipSummary(`${"a".repeat(1998)}😀😀😀`);
    expect(Array.from(clipped)).toHaveLength(2000);
    expect(clipped.endsWith("😀…")).toBe(true);
  });
});

describe("HANDOFF_READ_ALLOWLIST", () => {
  test("covers every agent role and names only agent roles", () => {
    expect(Object.keys(HANDOFF_READ_ALLOWLIST).sort()).toEqual([...ROLES].sort());
    for (const authors of Object.values(HANDOFF_READ_ALLOWLIST)) {
      for (const author of authors) expect(ROLES).toContain(author);
    }
  });

  test("every role reads its own role's documents", () => {
    for (const role of ROLES) expect(canRead(role, role)).toBe(true);
  });

  test("constraint agents read only their own lens: no parser, actor, consensus, other lens or judge", () => {
    for (const reader of CONSTRAINT_ROLES) {
      expect(HANDOFF_READ_ALLOWLIST[reader]).toEqual([reader]);
      expect(canRead(reader, "scenario_parser")).toBe(false);
      expect(canRead(reader, "actor")).toBe(false);
      expect(canRead(reader, "consensus")).toBe(false);
      expect(canRead(reader, "judge")).toBe(false);
      for (const other of CONSTRAINT_ROLES) {
        if (other !== reader) expect(canRead(reader, other)).toBe(false);
      }
    }
  });

  test("the judge reads every lens, actors and consensus, but no market data", () => {
    for (const author of [...CONSTRAINT_ROLES, "actor", "consensus"] as const) expect(canRead("judge", author)).toBe(true);
    expect(canRead("judge", "market_mapper")).toBe(false);
  });

  test("consensus and actors see no constraint output", () => {
    for (const reader of ["consensus", "actor"] as const) {
      for (const author of CONSTRAINT_ROLES) expect(canRead(reader, author)).toBe(false);
    }
    expect(HANDOFF_READ_ALLOWLIST.consensus).toEqual(["consensus"]);
  });
});
