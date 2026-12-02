// Runs only when DATABASE_URL is set, against a database migrated with `npm run db:migrate`.
// Each test runs inside a transaction that is rolled back, so it leaves no rows behind.
// Covers feat-004: the tool runtime (run lookup, cutoff, evidence ledger) and the handoff
// document isolation, in code and in row-level security on its own.
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { AgentRole } from "@/lib/ai/models";
import { buildPoolConfig } from "@/lib/db/config";
import * as schema from "@/lib/db/schema";
import type { ParsedScenario } from "@/lib/parser/schema";
import { createParseRun, storeParse } from "@/lib/parser/store";
import { AgentTokenRejectedError, withAgentAccess } from "@/lib/tools/agent-access";
import { AGENT_TOKEN_TTL_SECONDS, signAgentToken } from "@/lib/tools/agent-token";
import { HANDOFF_READ_ALLOWLIST } from "@/lib/tools/allowlist";
import { getBrief } from "@/lib/tools/brief";
import { readDocument, writeDocument } from "@/lib/tools/handoff";
import { linkRunCall, resolveRunContext, type RunContext } from "@/lib/tools/run-context";
import { runTool } from "@/lib/tools/runtime";

type Db = NodePgDatabase<typeof schema>;

const parsed: ParsedScenario = {
  actors: [
    { name: "UK Government", regimeType: "democratic", profile: "Says it will deliver Brexit." },
    { name: "EU27", regimeType: "democratic", profile: "Insists on no talks before Article 50." },
  ],
  decisionPoints: [{ label: "Article 50 timing", actors: ["UK Government"], options: ["Invoke", "Delay"] }],
  horizon: "2020-12-31",
  resolutionQuestion: "UK is no longer an EU member state on 31 December 2020.",
  rationale: "Test parse.",
};

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("tool runtime and handoff documents (integration)", () => {
  let client: pg.Client;
  let db: Db;

  beforeAll(async () => {
    client = new pg.Client(buildPoolConfig());
    await client.connect();
    db = drizzle(client, { schema });
  });

  afterAll(async () => {
    await client?.end();
  });

  // An outer Drizzle transaction, so the code's own transactions become savepoints inside it.
  async function inRollback(fn: (tx: Db) => Promise<void>) {
    await db
      .transaction(async (tx) => {
        await fn(tx as unknown as Db);
        throw new Rollback();
      })
      .catch((error) => {
        if (!(error instanceof Rollback)) throw error;
      });
  }

  /** A scenario and running run driven by eve call `callId`, with its parse stored. */
  async function newRun(tx: Db, opts: { callId?: string; asOf?: string } = {}): Promise<RunContext> {
    const callId = opts.callId ?? `call_${randomUUID()}`;
    const asOf = opts.asOf ?? "2016-07-01";
    const ids = await createParseRun(tx, {
      scenario: "Will the UK leave the EU by 2020, and how?",
      asOf,
      contaminated: true,
      eveSessionId: "sess_tools",
      eveCallId: callId,
      startedAt: new Date("2026-12-02T12:00:00Z"),
    });
    await storeParse(tx, { ...ids, parsed, model: "test/model", durationMs: 1, finishedAt: new Date("2026-12-02T12:00:01Z") });
    // storeParse completes the run; later stages keep it running while role agents work.
    await tx.update(schema.runs).set({ status: "running", finishedAt: null }).where(eq(schema.runs.id, ids.runId));
    return resolveRunContext(tx, { sessionId: "sess_tools", callId });
  }

  const ctxFor = (tx: Db, run: RunContext, role: AgentRole) => ({ ...run, role, cutoff: new Date(), db: tx });

  /** Inserts a document as the owner, for any author role. */
  async function ownerDoc(tx: Db, runId: string, authorRole: AgentRole) {
    const [row] = await tx
      .insert(schema.handoffDocuments)
      .values({ runId, authorRole, markdown: `# ${authorRole} dossier` })
      .returning({ id: schema.handoffDocuments.id });
    return row!.id;
  }

  /** Every handoff document `role` sees in `runId` with no filter in the query: RLS alone. */
  const visibleTo = (tx: Db, run: RunContext, role: AgentRole) =>
    withAgentAccess(tx, { runId: run.runId, agentRole: role }, async (agentTx) =>
      (await agentTx.select({ authorRole: schema.handoffDocuments.authorRole }).from(schema.handoffDocuments))
        .map((d) => d.authorRole)
        .sort(),
    );

  test("the database allowlist matches HANDOFF_READ_ALLOWLIST", async () => {
    const rows = await db.select().from(schema.handoffReadAllowlist);
    const fromDb = rows.map((r) => `${r.readerRole}>${r.authorRole}`).sort();
    const fromCode = Object.entries(HANDOFF_READ_ALLOWLIST)
      .flatMap(([reader, authors]) => authors.map((a) => `${reader}>${a}`))
      .sort();
    expect(fromDb).toEqual(fromCode);
  });

  test("resolveRunContext finds the running run by its eve call and refuses anything else", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx, { callId: "call_lookup" });
      expect(run.asOf).toBe("2016-07-01");
      await expect(resolveRunContext(tx, undefined)).rejects.toThrow(/role subagent/);
      await expect(resolveRunContext(tx, { sessionId: "sess_tools", callId: "call_other" })).rejects.toThrow(/No Fortuna run/);
      await expect(resolveRunContext(tx, { sessionId: "sess_other", callId: "call_lookup" })).rejects.toThrow(/No Fortuna run/);

      // A later stage's workflow call (feat-010's approval, the constraint pass) links itself too.
      await linkRunCall(tx, { runId: run.runId, eveSessionId: "sess_tools", eveCallId: "call_stage2" });
      await linkRunCall(tx, { runId: run.runId, eveSessionId: "sess_tools", eveCallId: "call_stage2" }); // retry: no-op
      expect((await resolveRunContext(tx, { sessionId: "sess_tools", callId: "call_stage2" })).runId).toBe(run.runId);
      const other = await newRun(tx);
      await expect(linkRunCall(tx, { runId: other.runId, eveSessionId: "sess_tools", eveCallId: "call_stage2" })).rejects.toThrow(
        /already drives run/,
      );

      await tx.update(schema.runs).set({ status: "completed" }).where(eq(schema.runs.id, run.runId));
      await expect(resolveRunContext(tx, { sessionId: "sess_tools", callId: "call_lookup" })).rejects.toThrow(/completed, not running/);
      await expect(resolveRunContext(tx, { sessionId: "sess_tools", callId: "call_stage2" })).rejects.toThrow(/completed, not running/);
    });
  });

  test("runTool records each call with its cutoff, summary and source, and returns the tool_calls ID", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      const now = new Date("2026-12-02T12:00:00Z");
      const retrievedAt = new Date("2026-12-02T11:59:00Z");

      const dated = await runTool(
        tx,
        { tool: "get_series", dated: true },
        { run, role: "economic_constraint", args: { series: "DEXUSUK" }, now },
        async (ctx) => {
          expect(ctx.cutoff.toISOString()).toBe("2016-07-02T00:00:00.000Z");
          expect(ctx.role).toBe("economic_constraint");
          return { output: { value: 1.32 }, summary: "GBP/USD 1.32", sourceUrl: "https://fred.example/DEXUSUK", retrievedAt };
        },
      );
      expect(dated.value).toBe(1.32);

      const internal = await runTool(
        tx,
        { tool: "write_document", dated: false },
        { run, role: "judge", args: { markdown: "# long dossier" }, recordedArgs: { chars: 14 }, now },
        async () => ({ output: {}, summary: "wrote" }),
      );

      await expect(
        runTool(tx, { tool: "get_polls", dated: true }, { run, role: "political_constraint", args: { country: "UK" }, now }, async () => {
          throw new Error("source unreachable");
        }),
      ).rejects.toThrow("source unreachable");

      const calls = await tx.select().from(schema.toolCalls).where(eq(schema.toolCalls.runId, run.runId));
      const byTool = Object.fromEntries(calls.map((c) => [c.tool, c]));
      expect(byTool.get_series).toMatchObject({
        id: dated.toolCallId,
        agentRole: "economic_constraint",
        argsJson: { series: "DEXUSUK" },
        cutoff: new Date("2016-07-02T00:00:00Z"),
        resultSummary: "GBP/USD 1.32",
        sourceUrl: "https://fred.example/DEXUSUK",
        retrievedAt,
      });
      expect(byTool.write_document).toMatchObject({ id: internal.toolCallId, argsJson: { chars: 14 }, cutoff: null, sourceUrl: null });
      expect(byTool.get_polls).toMatchObject({ agentRole: "political_constraint", resultSummary: "Failed: source unreachable" });
      expect(byTool.get_polls!.cutoff).toEqual(new Date("2016-07-02T00:00:00Z"));
    });
  });

  test("write_document stores the caller's dossier; read_document returns it only to allowed roles", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      const written = await writeDocument(ctxFor(tx, run, "political_constraint"), "  # Political lens\n\nLeave won 51.9%.  ");
      const [stored] = await tx.select().from(schema.handoffDocuments).where(eq(schema.handoffDocuments.id, written.output.documentId));
      expect(stored).toMatchObject({ runId: run.runId, authorRole: "political_constraint", markdown: "# Political lens\n\nLeave won 51.9%." });

      for (const reader of ["political_constraint", "judge"] as const) {
        const read = await readDocument(ctxFor(tx, run, reader), written.output.documentId);
        expect(read.output).toMatchObject({ authorRole: "political_constraint", markdown: stored!.markdown });
      }
      for (const reader of ["economic_constraint", "actor", "consensus", "market_mapper"] as const) {
        await expect(readDocument(ctxFor(tx, run, reader), written.output.documentId)).rejects.toThrow(/No document/);
      }
      // A role in another run can't read it either.
      const other = await newRun(tx);
      await expect(readDocument(ctxFor(tx, other, "judge"), written.output.documentId)).rejects.toThrow(/No document/);
      await expect(writeDocument(ctxFor(tx, run, "judge"), "   ")).rejects.toThrow(/empty/);
    });
  });

  test("row-level security alone limits reads to the token's run and allowlist", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      const other = await newRun(tx);
      for (const author of ["scenario_parser", "actor", "political_constraint", "economic_constraint", "consensus", "judge", "market_mapper"] as const) {
        await ownerDoc(tx, run.runId, author);
      }
      await ownerDoc(tx, other.runId, "political_constraint");

      expect(await visibleTo(tx, run, "political_constraint")).toEqual(["political_constraint"]);
      expect(await visibleTo(tx, run, "consensus")).toEqual(["consensus"]);
      expect(await visibleTo(tx, run, "actor")).toEqual(["actor", "scenario_parser"]);
      expect(await visibleTo(tx, run, "judge")).toEqual(
        ["actor", "consensus", "economic_constraint", "judge", "political_constraint", "scenario_parser"].sort(),
      );
      expect(await visibleTo(tx, run, "market_mapper")).toEqual(["judge", "market_mapper", "scenario_parser"]);
      expect(await visibleTo(tx, other, "political_constraint")).toEqual(["political_constraint"]);

      // The owner (the report page's connection) still sees everything, and is the owner again
      // after withAgentAccess returns.
      const { rows } = await tx.execute(sql`SELECT current_user AS who`);
      expect(rows[0]?.who).not.toBe("fortuna_agent");
      expect(await tx.$count(schema.handoffDocuments, eq(schema.handoffDocuments.runId, run.runId))).toBe(7);
    });
  });

  test("without a valid token the agent role sees nothing", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      await ownerDoc(tx, run.runId, "scenario_parser");
      const [keyRow] = await tx.select({ key: schema.agentTokenKeys.key }).from(schema.agentTokenKeys);
      const key = keyRow!.key;

      const asAgent = (token: string | null) =>
        tx.transaction(async (agentTx) => {
          // SET LOCAL outlives a released savepoint, so clear the token from the previous case.
          await agentTx.execute(sql`SELECT set_config('fortuna.agent_token', ${token ?? ""}, true)`);
          await agentTx.execute(sql`SET LOCAL ROLE fortuna_agent`);
          const docs = await agentTx.select().from(schema.handoffDocuments);
          await agentTx.execute(sql`RESET ROLE`);
          return docs.length;
        });

      const claims = { runId: run.runId, agentRole: "judge" as const };
      const valid = signAgentToken(Buffer.from(key), claims);
      expect(await asAgent(valid)).toBe(1);
      expect(await asAgent(null)).toBe(0);
      expect(await asAgent(signAgentToken(Buffer.alloc(32, 1), claims))).toBe(0); // forged: wrong key
      expect(await asAgent(signAgentToken(Buffer.from(key), claims, new Date(Date.now() - 2 * AGENT_TOKEN_TTL_SECONDS * 1000)))).toBe(0); // expired
      const [payload, sig] = valid.split(".");
      const tampered = Buffer.from(
        Buffer.from(payload!, "hex").toString("utf8").replace('"judge"', '"market_mapper"'),
        "utf8",
      ).toString("hex");
      expect(await asAgent(`${tampered}.${sig}`)).toBe(0);
      expect(await asAgent("not-a-token")).toBe(0);
    });
  });

  test("withAgentAccess reports a token the database rejects instead of returning nothing", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      await visibleTo(tx, run, "judge"); // caches the signing key
      // A key changed after the app cached it (stands in for any token the database won't accept).
      await tx.execute(sql`UPDATE fortuna_private.agent_token_keys SET key = extensions.gen_random_bytes(32) WHERE id = 1`);
      await expect(visibleTo(tx, run, "judge")).rejects.toThrow(AgentTokenRejectedError);
    });
  });

  test("the agent role can only insert as itself into its run, and can't change, delete or read the key", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      const other = await newRun(tx);
      const docId = await ownerDoc(tx, run.runId, "political_constraint");
      const asPolitical = <T>(fn: (agentTx: Db) => Promise<T>) =>
        withAgentAccess(tx, { runId: run.runId, agentRole: "political_constraint" }, (agentTx) => fn(agentTx as Db));
      const insert = (runId: string, authorRole: AgentRole) => (agentTx: Db) =>
        agentTx.insert(schema.handoffDocuments).values({ id: randomUUID(), runId, authorRole, markdown: "x" });

      // Each failure aborts its savepoint, so the outer transaction carries on.
      await expect(asPolitical(insert(run.runId, "judge"))).rejects.toThrow();
      await expect(asPolitical(insert(other.runId, "political_constraint"))).rejects.toThrow();
      await expect(
        asPolitical((a) => a.update(schema.handoffDocuments).set({ markdown: "edited" }).where(eq(schema.handoffDocuments.id, docId))),
      ).rejects.toThrow();
      await expect(asPolitical((a) => a.delete(schema.handoffDocuments).where(eq(schema.handoffDocuments.id, docId)))).rejects.toThrow();
      await expect(asPolitical((a) => a.select().from(schema.agentTokenKeys))).rejects.toThrow();
      await expect(asPolitical((a) => a.select().from(schema.handoffReadAllowlist))).rejects.toThrow();
      await expect(asPolitical((a) => a.select().from(schema.toolCalls))).rejects.toThrow();
      await expect(asPolitical(insert(run.runId, "political_constraint"))).resolves.toBeDefined();
    });
  });

  test("get_brief hides the scenario text and actor profiles from constraint roles only", async () => {
    await inRollback(async (tx) => {
      const run = await newRun(tx);
      const constraint = (await getBrief(ctxFor(tx, run, "legal_constraint"))).output;
      expect(constraint).toMatchObject({ runId: run.runId, asOf: "2016-07-01", horizon: "2020-12-31", resolutionQuestion: parsed.resolutionQuestion });
      expect(constraint.scenario).toBeUndefined();
      expect(constraint.actors.map((a) => [a.name, a.regimeType, "profile" in a])).toEqual([
        ["EU27", "democratic", false],
        ["UK Government", "democratic", false],
      ]);
      expect(constraint.decisionPoints).toHaveLength(1);
      expect(constraint.decisionPoints[0]).toMatchObject({ label: "Article 50 timing", actors: ["UK Government"] });
      expect(constraint.decisionPoints[0]!.options.map((o) => o.label)).toEqual(["Invoke", "Delay"]);
      expect(constraint.decisionPoints[0]!.options.every((o) => /^[0-9a-f-]{36}$/.test(o.optionId))).toBe(true);

      const judge = (await getBrief(ctxFor(tx, run, "judge"))).output;
      expect(judge.scenario).toBe("Will the UK leave the EU by 2020, and how?");
      expect(judge.actors.find((a) => a.name === "UK Government")?.profile).toBe("Says it will deliver Brexit.");
    });
  });
});
