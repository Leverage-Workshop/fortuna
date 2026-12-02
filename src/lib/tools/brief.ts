// get_brief (PRD "Tools and data sources": all roles): the scenario, actors and options of the
// caller's run, shaped by what its role may see (PRD "Agent architecture"). Constraint agents get
// options, the actor list and the as-of date, but not the scenario's wording or the actor
// profiles, which carry rhetoric and framing they must ignore. IDs are included so later outputs
// (scores per option) can refer to rows exactly.
import "server-only";
import { asc, eq } from "drizzle-orm";
import * as schema from "../db/schema/index.ts";
import { CONSTRAINT_ROLES, type AgentRole } from "../ai/models.ts";
import type { ToolResult, ToolRunContext } from "./runtime.ts";

export type BriefActor = { actorId: string; name: string; regimeType: string; profile?: string | null };

export type Brief = {
  runId: string;
  asOf: string;
  horizon: string | null;
  resolutionQuestion: string | null;
  /** Omitted for constraint roles. */
  scenario?: string;
  actors: BriefActor[];
  decisionPoints: {
    decisionPointId: string;
    position: number;
    label: string;
    actors: string[];
    options: { optionId: string; position: number; label: string }[];
  }[];
};

const isConstraintRole = (role: AgentRole) => (CONSTRAINT_ROLES as readonly AgentRole[]).includes(role);

export async function getBrief(ctx: ToolRunContext): Promise<ToolResult<Brief>> {
  const { db } = ctx;
  const [scenario] = await db.select().from(schema.scenarios).where(eq(schema.scenarios.id, ctx.scenarioId));
  if (!scenario) throw new Error(`Scenario ${ctx.scenarioId} not found.`);

  // Sequential: `db` may be a single connection or a transaction.
  const actors = await db
    .select()
    .from(schema.actors)
    .where(eq(schema.actors.scenarioId, scenario.id))
    .orderBy(asc(schema.actors.name));
  const points = await db
    .select()
    .from(schema.decisionPoints)
    .where(eq(schema.decisionPoints.scenarioId, scenario.id))
    .orderBy(asc(schema.decisionPoints.position));
  const options = await db
    .select({
      id: schema.options.id,
      decisionPointId: schema.options.decisionPointId,
      label: schema.options.label,
      position: schema.options.position,
    })
    .from(schema.options)
    .innerJoin(schema.decisionPoints, eq(schema.options.decisionPointId, schema.decisionPoints.id))
    .where(eq(schema.decisionPoints.scenarioId, scenario.id))
    .orderBy(asc(schema.options.position));

  const constraint = isConstraintRole(ctx.role);
  const actorName = new Map(actors.map((a) => [a.id, a.name]));
  const brief: Brief = {
    runId: ctx.runId,
    asOf: scenario.asOf,
    horizon: scenario.horizon,
    resolutionQuestion: scenario.resolutionQuestion,
    ...(constraint ? {} : { scenario: scenario.text }),
    actors: actors.map((a) => ({
      actorId: a.id,
      name: a.name,
      regimeType: a.regimeType,
      ...(constraint ? {} : { profile: a.profile }),
    })),
    decisionPoints: points.map((dp) => ({
      decisionPointId: dp.id,
      position: dp.position,
      label: dp.label,
      actors: dp.actorIds.map((id) => actorName.get(id) ?? id),
      options: options
        .filter((o) => o.decisionPointId === dp.id)
        .map((o) => ({ optionId: o.id, position: o.position, label: o.label })),
    })),
  };
  const optionCount = brief.decisionPoints.reduce((n, dp) => n + dp.options.length, 0);
  return {
    output: brief,
    summary: `Brief for ${ctx.role}: ${actors.length} actors, ${points.length} decision points, ${optionCount} options`,
  };
}
