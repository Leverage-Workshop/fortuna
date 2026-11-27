import { describe, expect, it } from "vitest";
import { agentRole } from "../db/schema/enums.ts";
import { ORCHESTRATOR_MODEL, ROLE_MODELS, modelVendor } from "./models.ts";

const constraintRoles = [
  "political_constraint",
  "economic_constraint",
  "geopolitical_constraint",
  "legal_constraint",
] as const;

describe("ROLE_MODELS", () => {
  it("assigns a Gateway model to every agent role", () => {
    expect(Object.keys(ROLE_MODELS).sort()).toEqual([...agentRole.enumValues].sort());
    for (const id of [...Object.values(ROLE_MODELS), ORCHESTRATOR_MODEL]) {
      expect(id).toMatch(/^[a-z0-9-]+\/[a-z0-9.-]+$/);
    }
  });

  it("puts the judge on a different vendor from every constraint agent", () => {
    const judgeVendor = modelVendor(ROLE_MODELS.judge);
    for (const role of constraintRoles) {
      expect(modelVendor(ROLE_MODELS[role])).not.toBe(judgeVendor);
    }
  });
});

describe("modelVendor", () => {
  it("returns the provider prefix", () => {
    expect(modelVendor("anthropic/claude-haiku-5.5")).toBe("anthropic");
  });

  it("rejects an ID without a provider", () => {
    expect(() => modelVendor("claude")).toThrow(/Not a Gateway model ID/);
  });
});
