// The scenario parser's structured output (PRD "Agent architecture": scenario parser). The
// subagent's turn must satisfy this schema; `checkParse` then applies the cross-field rules a
// JSON Schema can't express. Free text lives only in `profile` and `rationale`.
import { z } from "zod";
import { regimeType } from "../db/schema/enums.ts";

const name = z.string().trim().min(1).max(120);
const label = z.string().trim().min(1).max(200);

export const parsedActorSchema = z.object({
  name: name.describe("Short, unique name, e.g. 'UK Government' or 'EU27'."),
  regimeType: z
    .enum(regimeType.enumValues)
    .describe("Selects the political lens checklist: democratic, authoritarian or hybrid."),
  profile: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe("Who the actor is and its situation, using only facts known on the as-of date."),
});

export const parsedDecisionPointSchema = z.object({
  label: label.describe("What is being decided, e.g. 'Article 50 timing'."),
  actors: z
    .array(name)
    .min(1)
    .max(6)
    .describe("Names of the actors who decide, exactly as listed in `actors`. Joint decisions list several."),
  options: z
    .array(label)
    .min(2)
    .max(6)
    .describe("Mutually exclusive options that together cover the plausible outcomes, in a natural order."),
});

export const parsedScenarioSchema = z.object({
  actors: z.array(parsedActorSchema).min(1).max(10),
  decisionPoints: z
    .array(parsedDecisionPointSchema)
    .min(1)
    .max(5)
    .describe("Decision points in the order they are decided."),
  horizon: z.iso.date().describe("YYYY-MM-DD date by which the question resolves; after the as-of date."),
  resolutionQuestion: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe("One yes/no statement, checkable on the horizon date, worded like a prediction-market contract."),
  rationale: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe("One or two sentences on how the scenario was broken down."),
});

export type ParsedScenario = z.infer<typeof parsedScenarioSchema>;
