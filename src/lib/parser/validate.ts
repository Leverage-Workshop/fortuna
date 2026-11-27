// Cross-field checks on a parse that the output schema can't express. Pure, so the parse
// workflow can run it in its deterministic body.
import { parsedScenarioSchema, type ParsedScenario } from "./schema.ts";

export type ParseCheck = { ok: true; parsed: ParsedScenario } | { ok: false; problems: string[] };

const normalize = (s: string) => s.trim().toLowerCase();

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const v of values) {
    const key = normalize(v);
    if (seen.has(key)) dupes.add(v);
    seen.add(key);
  }
  return [...dupes];
}

/**
 * Validates raw parser output against the schema, then checks that actor names are unique,
 * every decision point names known actors, options are unique within their decision point,
 * and the horizon falls after the as-of date.
 */
export function checkParse(raw: unknown, asOf: string): ParseCheck {
  const result = parsedScenarioSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      problems: result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }
  const parsed = result.data;
  const problems: string[] = [];

  for (const dupe of duplicates(parsed.actors.map((a) => a.name))) {
    problems.push(`Actor "${dupe}" is listed more than once.`);
  }

  const actorNames = new Set(parsed.actors.map((a) => normalize(a.name)));
  parsed.decisionPoints.forEach((dp, i) => {
    const where = `Decision point ${i + 1} ("${dp.label}")`;
    for (const actor of dp.actors) {
      if (!actorNames.has(normalize(actor))) {
        problems.push(`${where} names "${actor}", which is not in the actors list.`);
      }
    }
    for (const dupe of duplicates(dp.actors)) {
      problems.push(`${where} names actor "${dupe}" more than once.`);
    }
    for (const dupe of duplicates(dp.options)) {
      problems.push(`${where} lists option "${dupe}" more than once.`);
    }
  });

  // ISO dates compare correctly as strings.
  if (parsed.horizon <= asOf) {
    problems.push(`Horizon ${parsed.horizon} must be after the as-of date ${asOf}.`);
  }

  return problems.length > 0 ? { ok: false, problems } : { ok: true, parsed };
}
