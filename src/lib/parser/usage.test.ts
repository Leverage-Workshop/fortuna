import { describe, expect, it } from "vitest";
import { usageTarget } from "./usage.ts";

const runId = "4f9c2a7e-1b3d-4e5f-8a6b-7c8d9e0f1a2b";
const usage = { inputTokens: 1200, outputTokens: 340, costUsd: 0.0003 };
const okOutput = {
  ok: true,
  runId,
  scenarioId: "5e8d1b6f-2c4a-4d3e-9b7a-6c5d4e3f2a1b",
  reportPath: `/runs/${runId}`,
  contaminated: false,
  actors: ["A (democratic)"],
  decisionPoints: [{ label: "X", options: ["a", "b"] }],
  horizon: "2027-01-01",
  resolutionQuestion: "Q",
};

describe("usageTarget", () => {
  it("maps a parse_scenario call to the parser's usage on its run", () => {
    expect(usageTarget({ name: "parse_scenario", output: okOutput, usage })).toEqual({
      runId,
      agentRole: "scenario_parser",
      usage,
    });
  });

  it("prefers the usage passed in over the call's", () => {
    const recorded = { inputTokens: 1, outputTokens: 2 };
    expect(usageTarget({ name: "parse_scenario", output: okOutput, usage }, recorded)).toMatchObject({
      usage: { inputTokens: 1, outputTokens: 2, costUsd: undefined },
    });
  });

  it("records a failed parse that created a run", () => {
    const output = { ok: false, runId, error: "no valid breakdown" };
    expect(usageTarget({ name: "parse_scenario", output, usage })).toMatchObject({ runId });
  });

  it("ignores other tools, calls without a run, and calls without usage", () => {
    expect(usageTarget(undefined)).toBeNull();
    expect(usageTarget({ name: "other_tool", output: okOutput, usage })).toBeNull();
    expect(usageTarget({ name: "parse_scenario", output: { ok: false, error: "future date" }, usage })).toBeNull();
    expect(usageTarget({ name: "parse_scenario", output: undefined, usage })).toBeNull();
    expect(usageTarget({ name: "parse_scenario", output: okOutput })).toBeNull();
  });
});
