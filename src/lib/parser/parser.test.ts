import { describe, expect, it } from "vitest";
import * as fx from "../fixtures/brexit.ts";
import { buildCorrection, buildParserBrief, checkAsOf, isContaminated, utcDate } from "./brief.ts";
import type { ParsedScenario } from "./schema.ts";
import { checkParse } from "./validate.ts";

/** The PRD's Brexit parse (Step 1), in the parser's output shape. */
function brexitParse(): ParsedScenario {
  const actorName = new Map(fx.actors.map((a) => [a.id, a.name]));
  return {
    actors: fx.actors.map(({ name, regimeType, profile }) => ({ name, regimeType, profile })),
    decisionPoints: fx.decisionPoints.map((dp) => ({
      label: dp.label,
      actors: dp.actorIds.map((id) => actorName.get(id)!),
      options: dp.options.map((o) => o.label),
    })),
    horizon: fx.scenario.horizon,
    resolutionQuestion: fx.scenario.resolutionQuestion,
    rationale: "Four actors, two decision points.",
  };
}

describe("checkParse", () => {
  it("accepts the PRD's Brexit parse", () => {
    const result = checkParse(brexitParse(), fx.scenario.asOf);
    expect(result).toMatchObject({ ok: true });
  });

  it("reports schema violations with their path", () => {
    const raw = { ...brexitParse(), horizon: "31/12/2020", actors: [] };
    const result = checkParse(raw, fx.scenario.asOf);
    expect(result.ok).toBe(false);
    const problems = result.ok ? [] : result.problems;
    expect(problems.some((p) => p.startsWith("horizon:"))).toBe(true);
    expect(problems.some((p) => p.startsWith("actors:"))).toBe(true);
  });

  it("rejects an unknown or repeated actor, a repeated option, and a horizon before the as-of date", () => {
    const parse = brexitParse();
    const raw: ParsedScenario = {
      ...parse,
      actors: [...parse.actors, { ...parse.actors[0]!, name: "uk government " }],
      decisionPoints: [
        { label: "Timing", actors: ["Scotland", "EU27", "eu27"], options: ["Invoke", "invoke", "Delay"] },
      ],
      horizon: "2016-07-01",
    };
    const result = checkParse(raw, "2016-07-01");
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.problems).toEqual([
      'Actor "uk government" is listed more than once.',
      'Decision point 1 ("Timing") names "Scotland", which is not in the actors list.',
      'Decision point 1 ("Timing") names actor "eu27" more than once.',
      'Decision point 1 ("Timing") lists option "invoke" more than once.',
      "Horizon 2016-07-01 must be after the as-of date 2016-07-01.",
    ]);
  });
});

describe("as-of rules", () => {
  const now = new Date("2026-11-27T15:00:00Z");

  it("uses the UTC date", () => {
    expect(utcDate(new Date("2026-11-27T23:30:00-08:00"))).toBe("2026-11-28");
  });

  it("refuses a future as-of date", () => {
    expect(checkAsOf("2026-11-28", now)).toMatch(/in the future/);
    expect(checkAsOf("2026-11-27", now)).toBeNull();
    expect(checkAsOf("2016-07-01", now)).toBeNull();
  });

  it("marks past as-of dates contaminated and today's live", () => {
    expect(isContaminated("2016-07-01", now)).toBe(true);
    expect(isContaminated("2026-11-26", now)).toBe(true);
    expect(isContaminated("2026-11-27", now)).toBe(false);
  });
});

describe("parser messages", () => {
  it("puts the as-of date and the scenario in the brief", () => {
    const brief = buildParserBrief({ scenario: `  ${fx.scenario.text}\n`, asOf: fx.scenario.asOf });
    expect(brief).toContain("As-of date: 2016-07-01");
    expect(brief).toContain(`Scenario:\n${fx.scenario.text}\n`);
  });

  it("lists every problem in the correction", () => {
    expect(buildCorrection(["a", "b"])).toBe(
      "Your breakdown has these problems:\n- a\n- b\n\nReturn the full corrected breakdown.",
    );
  });
});
