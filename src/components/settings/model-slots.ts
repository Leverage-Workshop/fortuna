import type { ModelSlot } from "@/lib/ai/models";

// How the settings form groups and names the model slots, following the PRD's tiers.
export const SLOT_GROUPS: readonly { title: string; hint: string; slots: readonly ModelSlot[] }[] = [
  {
    title: "Orchestration",
    hint: "Routes each run to the role subagents. A cheap model is enough.",
    slots: ["orchestrator"],
  },
  {
    title: "Parsing and market mapping",
    hint: "Structured extraction: a cheap model (PRD).",
    slots: ["scenario_parser", "market_mapper"],
  },
  {
    title: "Analysis",
    hint: "Actors, the four constraint lenses and consensus: a stronger model (PRD).",
    slots: ["actor", "political_constraint", "economic_constraint", "geopolitical_constraint", "legal_constraint", "consensus"],
  },
  {
    title: "Judge",
    hint: "A stronger model, on a different vendor from all four constraint agents (PRD).",
    slots: ["judge"],
  },
];

export const SLOT_LABELS: Record<ModelSlot, string> = {
  orchestrator: "Orchestrator",
  scenario_parser: "Scenario parser",
  market_mapper: "Market mapper",
  actor: "Actor",
  political_constraint: "Political constraint",
  economic_constraint: "Economic constraint",
  geopolitical_constraint: "Geopolitical constraint",
  legal_constraint: "Legal constraint",
  consensus: "Consensus",
  judge: "Judge",
};
