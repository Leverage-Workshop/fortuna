"use client";

import { useState } from "react";
import { createPresetAction, deletePresetAction, updatePresetAction } from "@/app/settings/actions";
import { modelsEqual, type ModelAssignment } from "@/lib/ai/models";
import type { ActionResult, FieldErrors } from "@/lib/settings/shared";
import type { ModelPreset } from "@/lib/settings/model-settings";

// The signed-in user's presets for the settings form. Presets are snapshots: nothing here changes
// the live settings. Picking one loads the form; the form's Save settings makes it live.

/**
 * How the selected preset relates to the form and the live settings:
 * - active       form = preset = live
 * - not-applied  form = preset, live differs (save settings to make it live)
 * - edited       the form has moved off the preset (update it, or save a new one)
 */
export type PresetStatus = "active" | "not-applied" | "edited";

export function presetStatus(
  selected: ModelPreset | null,
  form: ModelAssignment,
  live: ModelAssignment,
): PresetStatus | null {
  if (!selected) return null;
  if (!modelsEqual(form, selected.models)) return "edited";
  return modelsEqual(live, form) ? "active" : "not-applied";
}

export type PresetMessage = { kind: "ok" | "error"; text: string };

const byName = (a: ModelPreset, b: ModelPreset) => a.name.localeCompare(b.name);

type Options = {
  initialPresets: ModelPreset[];
  live: ModelAssignment;
  /** The form's values, or null when they fail validation (the form then shows why). */
  readForm: () => ModelAssignment | null;
  onLoad: (models: ModelAssignment) => void;
  onFieldErrors: (errors: FieldErrors) => void;
};

export function useModelPresets({ initialPresets, live, readForm, onLoad, onFieldErrors }: Options) {
  const [presets, setPresets] = useState<ModelPreset[]>(initialPresets);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialPresets.find((p) => modelsEqual(p.models, live))?.id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<PresetMessage | null>(null);

  const selected = presets.find((p) => p.id === selectedId) ?? null;

  async function run<T>(call: () => Promise<ActionResult<T>>, onSuccess: (data: T) => string): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    try {
      const result = await call();
      if (!result.success) {
        onFieldErrors(result.fieldErrors ?? {});
        setMessage({ kind: "error", text: result.fieldErrors?.name?.[0] ?? result.error });
        return false;
      }
      setMessage({ kind: "ok", text: onSuccess(result.data) });
      return true;
    } catch {
      setMessage({ kind: "error", text: "Network error: is the app server running?" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function select(id: string | null) {
    setMessage(null);
    setSelectedId(id);
    const preset = presets.find((p) => p.id === id);
    if (preset) onLoad(preset.models);
  }

  async function saveAs(name: string): Promise<boolean> {
    const models = readForm();
    if (!models) return false;
    return run(
      () => createPresetAction({ name, models }),
      (created) => {
        setPresets((current) => [...current, created].sort(byName));
        setSelectedId(created.id);
        return `Saved preset "${created.name}". Save settings to make it live.`;
      },
    );
  }

  async function update(): Promise<void> {
    const models = readForm();
    if (!selected || !models) return;
    await run(
      () => updatePresetAction({ id: selected.id, models }),
      (updated) => {
        setPresets((current) => current.map((p) => (p.id === updated.id ? updated : p)));
        return `Updated preset "${updated.name}".`;
      },
    );
  }

  async function remove(): Promise<void> {
    if (!selected) return;
    const { id, name } = selected;
    await run(
      () => deletePresetAction({ id }),
      () => {
        setPresets((current) => current.filter((p) => p.id !== id));
        setSelectedId(null);
        return `Deleted preset "${name}". The live settings are unchanged.`;
      },
    );
  }

  return { presets, selected, busy, message, select, saveAs, update, remove };
}
