import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_MODELS, MODEL_SLOTS } from "@/lib/ai/models";

const actions = vi.hoisted(() => ({
  saveModelSettingsAction: vi.fn(),
  createPresetAction: vi.fn(),
  updatePresetAction: vi.fn(),
  deletePresetAction: vi.fn(),
}));
vi.mock("@/app/settings/actions", () => actions);
const { ModelSettingsForm } = await import("./model-settings-form");

const preset = {
  id: "8d4c7c8e-3d3a-4a43-9a3b-1c1e0f4d2a11",
  name: "Astra analysis",
  models: { ...DEFAULT_MODELS, actor: "openai/gpt-6.2-astra" },
  updatedAt: "2026-12-01T00:00:00.000Z",
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

function renderForm() {
  render(
    <ModelSettingsForm initial={{ ...DEFAULT_MODELS }} updatedAt={null} presets={[preset]} tableMissing={false} catalog={null} />,
  );
}

test("shows one field per model slot with its default", () => {
  renderForm();
  for (const slot of MODEL_SLOTS) {
    expect((document.getElementById(slot) as HTMLInputElement).value).toBe(DEFAULT_MODELS[slot]);
  }
  expect(screen.getByText("Live settings: defaults (never saved)")).toBeDefined();
});

test("picking a preset fills the form without saving it", () => {
  renderForm();
  fireEvent.change(screen.getByLabelText("Your preset"), { target: { value: preset.id } });
  expect((document.getElementById("actor") as HTMLInputElement).value).toBe("openai/gpt-6.2-astra");
  expect(screen.getByText(/Not live yet/)).toBeDefined();
  expect(actions.saveModelSettingsAction).not.toHaveBeenCalled();
});

test("blocks a save that breaks the judge vendor rule, without calling the server", async () => {
  renderForm();
  fireEvent.change(document.getElementById("legal_constraint")!, { target: { value: "anthropic/claude-opus-5.5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  expect(await screen.findByText(/judge must use a different vendor/)).toBeDefined();
  expect(actions.saveModelSettingsAction).not.toHaveBeenCalled();
});

test("saves valid settings and shows server field errors", async () => {
  actions.saveModelSettingsAction.mockResolvedValueOnce({
    success: false,
    error: "Fix the highlighted models.",
    fieldErrors: { actor: ["openai/gpt-9 is not an AI Gateway language model"] },
  });
  renderForm();
  fireEvent.change(document.getElementById("actor")!, { target: { value: "openai/gpt-9" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  expect(await screen.findByText("openai/gpt-9 is not an AI Gateway language model")).toBeDefined();

  actions.saveModelSettingsAction.mockResolvedValueOnce({ success: true, data: { updatedAt: "2026-12-01T19:30:00.000Z" } });
  fireEvent.change(document.getElementById("actor")!, { target: { value: "openai/gpt-6.2-astra" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  await waitFor(() => expect(screen.getByText(/Runs started from now on/)).toBeDefined());
  expect(actions.saveModelSettingsAction).toHaveBeenLastCalledWith({ ...DEFAULT_MODELS, actor: "openai/gpt-6.2-astra" });
  expect(screen.getByText("Live settings saved 2026-12-01 19:30 UTC")).toBeDefined();
});
