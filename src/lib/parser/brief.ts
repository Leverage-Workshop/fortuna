// What the scenario parser sees (PRD "Agent architecture": user scenario and as-of date, nothing
// hidden), plus the as-of rules applied in code before any model runs.

export type ScenarioInput = { scenario: string; asOf: string };

/** The UTC calendar date of `now`, as YYYY-MM-DD. */
export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Checks the as-of date against the run's clock. A future as-of date is refused: the tools'
 * cutoff can't be later than now.
 */
export function checkAsOf(asOf: string, now: Date): string | null {
  return asOf > utcDate(now) ? `As-of date ${asOf} is in the future; use today (${utcDate(now)}) or earlier.` : null;
}

/**
 * A scenario is contaminated when its as-of date is before the run date: the models may already
 * know what happened, so its forecasts are never scored (PRD "Risks": hindsight contamination).
 */
export function isContaminated(asOf: string, now: Date): boolean {
  return asOf < utcDate(now);
}

/** The first message to the parser subagent. */
export function buildParserBrief({ scenario, asOf }: ScenarioInput): string {
  return [
    `As-of date: ${asOf}`,
    "",
    "Scenario:",
    scenario.trim(),
    "",
    `Break this scenario into actors, decision points and options, a horizon and a resolution question. Use only what was known on ${asOf}.`,
  ].join("\n");
}

/** The follow-up message when a parse fails the cross-field checks. */
export function buildCorrection(problems: readonly string[]): string {
  return [
    "Your breakdown has these problems:",
    ...problems.map((p) => `- ${p}`),
    "",
    "Return the full corrected breakdown.",
  ].join("\n");
}
