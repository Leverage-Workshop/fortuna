import { describe, expect, it } from "vitest";
import { agentRole } from "../db/schema/enums.ts";
import {
  CONSTRAINT_ROLES,
  DEFAULT_MODELS,
  MODEL_SLOTS,
  mergeModels,
  modelAssignmentSchema,
  modelsEqual,
  modelVendor,
} from "./models.ts";

describe("model slots", () => {
  it("are the orchestrator plus exactly the agent_role enum", () => {
    expect(MODEL_SLOTS.filter((s) => s !== "orchestrator").sort()).toEqual([...agentRole.enumValues].sort());
  });
});

describe("DEFAULT_MODELS", () => {
  it("assigns a valid Gateway model to every slot and passes the PRD rules", () => {
    expect(Object.keys(DEFAULT_MODELS).sort()).toEqual([...MODEL_SLOTS].sort());
    expect(modelAssignmentSchema.safeParse(DEFAULT_MODELS).success).toBe(true);
  });

  it("uses the OpenAI GPT-6.x line everywhere except the judge", () => {
    for (const slot of MODEL_SLOTS.filter((s) => s !== "judge")) {
      expect(DEFAULT_MODELS[slot]).toMatch(/^openai\/gpt-6/);
    }
    expect(modelVendor(DEFAULT_MODELS.judge)).not.toBe("openai");
  });

  it("is frozen", () => {
    expect(Object.isFrozen(DEFAULT_MODELS)).toBe(true);
  });
});

describe("modelAssignmentSchema", () => {
  it("trims IDs", () => {
    const parsed = modelAssignmentSchema.parse({ ...DEFAULT_MODELS, actor: "  openai/gpt-6.2-astra " });
    expect(parsed.actor).toBe("openai/gpt-6.2-astra");
  });

  it("rejects an ID without a provider, and a missing slot", () => {
    const bad = modelAssignmentSchema.safeParse({ ...DEFAULT_MODELS, consensus: "gpt-6.2-sol" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(["consensus"]);

    const missing = Object.fromEntries(Object.entries(DEFAULT_MODELS).filter(([slot]) => slot !== "actor"));
    expect(modelAssignmentSchema.safeParse(missing).success).toBe(false);
  });

  it("rejects unknown slots", () => {
    expect(modelAssignmentSchema.safeParse({ ...DEFAULT_MODELS, extra: "openai/gpt-6-sol" }).success).toBe(false);
  });

  it("rejects a judge on the same vendor as any constraint agent", () => {
    for (const role of CONSTRAINT_ROLES) {
      const result = modelAssignmentSchema.safeParse({
        ...DEFAULT_MODELS,
        [role]: "anthropic/claude-opus-5.5",
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["judge"]);
    }
  });

  it("allows the judge to share a vendor with non-constraint roles", () => {
    const result = modelAssignmentSchema.safeParse({ ...DEFAULT_MODELS, actor: "anthropic/claude-opus-5.5" });
    expect(result.success).toBe(true);
  });
});

describe("mergeModels", () => {
  it("returns the defaults for nothing stored", () => {
    expect(mergeModels(null)).toEqual(DEFAULT_MODELS);
    expect(mergeModels([])).toEqual(DEFAULT_MODELS);
  });

  it("keeps valid stored slots, drops unknown keys and invalid values", () => {
    const merged = mergeModels({ actor: "openai/gpt-6.2-astra", judge: 42, retired_role: "x/y", consensus: "nope" });
    expect(merged).toEqual({ ...DEFAULT_MODELS, actor: "openai/gpt-6.2-astra" });
  });

  it("returns a new object", () => {
    expect(mergeModels(null)).not.toBe(DEFAULT_MODELS);
  });
});

describe("modelsEqual", () => {
  it("compares every slot", () => {
    expect(modelsEqual(DEFAULT_MODELS, { ...DEFAULT_MODELS })).toBe(true);
    expect(modelsEqual(DEFAULT_MODELS, { ...DEFAULT_MODELS, market_mapper: "openai/gpt-6-luna" })).toBe(false);
  });
});

describe("modelVendor", () => {
  it("returns the provider prefix", () => {
    expect(modelVendor("openai/gpt-6.2-sol")).toBe("openai");
  });

  it("rejects an ID without a provider", () => {
    expect(() => modelVendor("gpt")).toThrow(/Not a Gateway model ID/);
  });
});
