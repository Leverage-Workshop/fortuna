import { describe, expect, it, vi } from "vitest";
import { DEFAULT_MODELS } from "@/lib/ai/models";

vi.mock("@/app/settings/actions", () => ({}));
const { presetStatus } = await import("./use-model-presets");

const preset = { id: "p1", name: "Fast", models: { ...DEFAULT_MODELS }, updatedAt: "2026-12-01T00:00:00.000Z" };
const other = { ...DEFAULT_MODELS, actor: "openai/gpt-6.2-astra" };

describe("presetStatus", () => {
  it("is null with no preset selected", () => {
    expect(presetStatus(null, DEFAULT_MODELS, DEFAULT_MODELS)).toBeNull();
  });

  it("is active when form, preset and live agree", () => {
    expect(presetStatus(preset, DEFAULT_MODELS, DEFAULT_MODELS)).toBe("active");
  });

  it("is not-applied when the form matches the preset but live differs", () => {
    expect(presetStatus(preset, DEFAULT_MODELS, other)).toBe("not-applied");
  });

  it("is edited when the form moved off the preset", () => {
    expect(presetStatus(preset, other, DEFAULT_MODELS)).toBe("edited");
  });
});
