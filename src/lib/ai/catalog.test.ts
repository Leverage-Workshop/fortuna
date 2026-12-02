import { describe, expect, it } from "vitest";
import { catalogErrors } from "./catalog";
import { DEFAULT_MODELS } from "./models";

describe("catalogErrors", () => {
  const catalog = { ok: true as const, languageModels: [...new Set(Object.values(DEFAULT_MODELS))] };

  it("passes models the Gateway lists", () => {
    expect(catalogErrors(DEFAULT_MODELS, catalog)).toEqual({});
  });

  it("flags each slot whose model the Gateway doesn't list", () => {
    const models = { ...DEFAULT_MODELS, actor: "openai/gpt-9", judge: "anthropic/claude-nope" };
    expect(catalogErrors(models, catalog)).toEqual({
      actor: ["openai/gpt-9 is not an AI Gateway language model"],
      judge: ["anthropic/claude-nope is not an AI Gateway language model"],
    });
  });

  it("checks nothing when the catalog was unreachable", () => {
    expect(catalogErrors({ ...DEFAULT_MODELS, actor: "openai/gpt-9" }, { ok: false })).toEqual({});
  });
});
