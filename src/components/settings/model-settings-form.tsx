"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { saveModelSettingsAction } from "@/app/settings/actions";
import { Button } from "@/components/ui/button";
import { FieldError, FieldLabel, inputClass } from "@/components/ui/field";
import { LABEL } from "@/components/ui/text";
import { formatTimestamp } from "@/lib/format";
import { DEFAULT_MODELS, modelAssignmentSchema, type ModelAssignment, type ModelSlot } from "@/lib/ai/models";
import type { ModelPreset } from "@/lib/settings/model-settings";
import type { FieldErrors } from "@/lib/settings/shared";
import { SLOT_GROUPS, SLOT_LABELS } from "./model-slots";
import { PresetActions, PresetPicker } from "./preset-controls";
import { presetStatus, useModelPresets } from "./use-model-presets";

type SaveState = { phase: "idle" } | { phase: "saving" } | { phase: "saved" } | { phase: "error"; message: string };

type Props = {
  initial: ModelAssignment;
  updatedAt: string | null;
  presets: ModelPreset[];
  tableMissing: boolean;
  /** AI Gateway language model IDs for autocomplete, or null when the catalog was unreachable. */
  catalog: string[] | null;
};

const CATALOG_LIST_ID = "gateway-models";

export function ModelSettingsForm({ initial, updatedAt, presets: initialPresets, tableMissing, catalog }: Props) {
  const [values, setValues] = useState<ModelAssignment>(initial);
  const [live, setLive] = useState<ModelAssignment>(initial);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(updatedAt);
  const [state, setState] = useState<SaveState>({ phase: "idle" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function setSlot(slot: ModelSlot, value: string) {
    setValues((current) => ({ ...current, [slot]: value }));
    setFieldErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== slot)));
  }

  function load(next: ModelAssignment) {
    setValues({ ...next });
    setFieldErrors({});
    setState({ phase: "idle" });
  }

  /** The form's values, validated as the server will; shows field errors and returns null if not. */
  function readForm(): ModelAssignment | null {
    const parsed = modelAssignmentSchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(z.flattenError(parsed.error).fieldErrors);
      return null;
    }
    return parsed.data;
  }

  const presetsApi = useModelPresets({ initialPresets, live, readForm, onLoad: load, onFieldErrors: setFieldErrors });
  const status = presetStatus(presetsApi.selected, values, live);
  const busy = state.phase === "saving" || presetsApi.busy;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const models = readForm();
    if (!models) {
      setState({ phase: "error", message: "Fix the highlighted models." });
      return;
    }
    setState({ phase: "saving" });
    try {
      const result = await saveModelSettingsAction(models);
      if (!result.success) {
        setFieldErrors(result.fieldErrors ?? {});
        setState({ phase: "error", message: result.error });
        return;
      }
      setLive(models);
      setValues(models);
      setLastUpdatedAt(result.data.updatedAt);
      setState({ phase: "saved" });
    } catch {
      setState({ phase: "error", message: "Network error: is the app server running?" });
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-8" noValidate>
      <PresetPicker
        presets={presetsApi.presets}
        selected={presetsApi.selected}
        status={status}
        disabled={tableMissing}
        onSelect={presetsApi.select}
      />

      {catalog && (
        <datalist id={CATALOG_LIST_ID}>
          {catalog.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
      )}

      {SLOT_GROUPS.map((group) => (
        <fieldset key={group.title} className="flex flex-col gap-4">
          <legend className="mb-4 flex flex-col gap-1">
            <span className="text-[20px] leading-[1.15] font-bold">{group.title}</span>
            <span className="text-[14px] text-ink-muted">{group.hint}</span>
          </legend>
          <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {group.slots.map((slot) => {
              const errors = fieldErrors[slot];
              const errorId = `${slot}-error`;
              return (
                <div key={slot} className="flex flex-col gap-2">
                  <FieldLabel htmlFor={slot}>{SLOT_LABELS[slot]}</FieldLabel>
                  <input
                    id={slot}
                    name={slot}
                    type="text"
                    value={values[slot]}
                    list={catalog ? CATALOG_LIST_ID : undefined}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    placeholder="provider/model"
                    aria-invalid={Boolean(errors)}
                    aria-describedby={errors ? errorId : `${slot}-default`}
                    onChange={(e) => setSlot(slot, e.target.value)}
                    className={inputClass({ invalid: Boolean(errors), mono: true })}
                  />
                  <FieldError id={errorId} messages={errors} />
                  <p id={`${slot}-default`} className="text-[14px] text-ink-muted">
                    Default <span className="font-mono text-[13px]">{DEFAULT_MODELS[slot]}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}

      {tableMissing && (
        <p className="text-[14px] text-pink">
          The model settings tables are not in this database yet: apply migration 0002_model_settings. Until then runs use
          the defaults.
        </p>
      )}
      {!catalog && (
        <p className="text-[14px] text-ink-muted">
          The AI Gateway catalog could not be reached, so model IDs are checked for format only.
        </p>
      )}

      <div className="flex flex-col gap-6 border-t border-hairline pt-8">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={busy || tableMissing}>
            {state.phase === "saving" ? "Saving…" : "Save settings"}
          </Button>
          <Button disabled={busy} onClick={() => load(DEFAULT_MODELS)}>
            Load defaults
          </Button>
          <div role="status" aria-live="polite">
            {state.phase === "saved" && <p className="text-[14px] text-ink-soft">Saved. Runs started from now on use these models.</p>}
            {state.phase === "error" && <p className="text-[14px] text-pink">{state.message}</p>}
          </div>
        </div>
        <PresetActions
          selected={presetsApi.selected}
          busy={busy}
          disabled={tableMissing}
          message={presetsApi.message}
          onSaveAs={presetsApi.saveAs}
          onUpdate={presetsApi.update}
          onDelete={presetsApi.remove}
        />
      </div>

      <p className={`${LABEL} text-ink-muted tabular-nums`}>
        {lastUpdatedAt ? `Live settings saved ${formatTimestamp(new Date(lastUpdatedAt))}` : "Live settings: defaults (never saved)"}
      </p>
    </form>
  );
}
