import "server-only";
import { gateway } from "ai";
import { MODEL_SLOTS, type ModelAssignment, type ModelSlot } from "./models";

export type GatewayCatalog = { ok: true; languageModels: string[] } | { ok: false };

/** The AI Gateway's language model IDs, sorted; `ok: false` when the Gateway can't be reached. */
export async function fetchGatewayCatalog(): Promise<GatewayCatalog> {
  try {
    const { models } = await gateway.getAvailableModels();
    const ids = models.filter((m) => (m.modelType ?? "language") === "language").map((m) => m.id);
    return { ok: true, languageModels: [...new Set(ids)].sort() };
  } catch (error) {
    console.error("Failed to load the AI Gateway catalog:", error instanceof Error ? error.name : error);
    return { ok: false };
  }
}

/**
 * Field errors for slots whose model the Gateway doesn't list. eve resolves context windows from
 * the catalog, so an unlisted model would fail the run. With no catalog, IDs are checked for
 * format only.
 */
export function catalogErrors(
  models: ModelAssignment,
  catalog: GatewayCatalog,
): Partial<Record<ModelSlot, string[]>> {
  if (!catalog.ok) return {};
  const known = new Set(catalog.languageModels);
  return Object.fromEntries(
    MODEL_SLOTS.filter((slot) => !known.has(models[slot])).map((slot) => [
      slot,
      [`${models[slot]} is not an AI Gateway language model`],
    ]),
  );
}
