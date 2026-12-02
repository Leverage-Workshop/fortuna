// Which agent roles' handoff documents each role may read (PRD "Agent architecture" and "How eve
// enforces this"). The read tool filters on this list in code, and migration 0004_agent_access
// seeds the same pairs into `fortuna_private.handoff_read_allowlist` for the row-level security
// policy; a DB integration test checks the two match. A change here needs a new migration.
//
// Every role may read its own role's documents. Beyond that, from the PRD's "Sees / Does not see"
// columns:
// - constraint agents read no other role: not actor rhetoric, media framing (consensus), each
//   other's first pass, or parser dossiers, which could carry the actor profiles and scenario
//   wording that get_brief withholds from them (they get the parse through get_brief instead);
// - the consensus agent sees no other agent's output;
// - actors see the parser's output, but no constraint scores;
// - the judge sees everything except market data;
// - the market mapper sees the judge's output.
import type { AgentRole } from "../ai/models.ts";

export const HANDOFF_READ_ALLOWLIST: Readonly<Record<AgentRole, readonly AgentRole[]>> = Object.freeze({
  scenario_parser: ["scenario_parser"],
  actor: ["scenario_parser", "actor"],
  political_constraint: ["political_constraint"],
  economic_constraint: ["economic_constraint"],
  geopolitical_constraint: ["geopolitical_constraint"],
  legal_constraint: ["legal_constraint"],
  consensus: ["consensus"],
  judge: [
    "scenario_parser",
    "actor",
    "political_constraint",
    "economic_constraint",
    "geopolitical_constraint",
    "legal_constraint",
    "consensus",
    "judge",
  ],
  market_mapper: ["scenario_parser", "judge", "market_mapper"],
});

/** Whether `reader` may read a handoff document written by `author`. */
export function canRead(reader: AgentRole, author: AgentRole): boolean {
  return HANDOFF_READ_ALLOWLIST[reader].includes(author);
}
