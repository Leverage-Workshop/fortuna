"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldLabel, inputClass } from "@/components/ui/field";
import { PRESET_NAME_MAX } from "@/lib/settings/shared";
import type { ModelPreset } from "@/lib/settings/model-settings";
import type { PresetMessage, PresetStatus } from "./use-model-presets";

// The picker sits at the top of the form; the actions sit under Save settings. Picking a preset
// only fills the form, and every action here writes the user's presets, never the live settings.

const STATUS_TEXT: Record<PresetStatus, { text: string; className: string }> = {
  active: { text: "Active: new runs use this preset.", className: "text-mint" },
  "not-applied": { text: "Not live yet: Save settings to make new runs use it.", className: "text-yellow" },
  edited: { text: "Edited: update the preset or save a new one.", className: "text-ink-muted" },
};

export function PresetPicker({
  presets,
  selected,
  status,
  disabled,
  onSelect,
}: {
  presets: ModelPreset[];
  selected: ModelPreset | null;
  status: PresetStatus | null;
  disabled: boolean;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-hairline pb-8">
      <FieldLabel htmlFor="model-preset">Your preset</FieldLabel>
      <select
        id="model-preset"
        value={selected?.id ?? ""}
        disabled={disabled}
        onChange={(e) => onSelect(e.target.value === "" ? null : e.target.value)}
        className={`${inputClass()} sm:max-w-md`}
      >
        <option value="">{presets.length === 0 ? "No presets saved yet" : "Custom (no preset)"}</option>
        {presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.name}
          </option>
        ))}
      </select>
      {status && (
        <p role="status" className={`text-[14px] ${STATUS_TEXT[status].className}`}>
          {STATUS_TEXT[status].text}
        </p>
      )}
      <p className="text-[14px] text-ink-muted">Presets are yours alone. Picking one fills the form; nothing goes live until you save settings.</p>
    </div>
  );
}

export function PresetActions({
  selected,
  busy,
  disabled,
  message,
  onSaveAs,
  onUpdate,
  onDelete,
}: {
  selected: ModelPreset | null;
  busy: boolean;
  disabled: boolean;
  message: PresetMessage | null;
  onSaveAs: (name: string) => Promise<boolean>;
  onUpdate: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  async function confirmSaveAs() {
    if (name.trim() === "") return;
    if (await onSaveAs(name.trim())) {
      setNaming(false);
      setName("");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {naming ? (
          <>
            <label htmlFor="preset-name" className="sr-only">
              Preset name
            </label>
            <input
              id="preset-name"
              type="text"
              value={name}
              maxLength={PRESET_NAME_MAX}
              autoFocus
              placeholder="Preset name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void confirmSaveAs();
                }
                if (e.key === "Escape") setNaming(false);
              }}
              className={`${inputClass()} sm:w-64`}
            />
            <Button variant="outline" disabled={busy || name.trim() === ""} onClick={() => void confirmSaveAs()}>
              {busy ? "Saving…" : "Save preset"}
            </Button>
            <Button disabled={busy} onClick={() => (setNaming(false), setName(""))}>
              Cancel
            </Button>
          </>
        ) : (
          <Button variant="outline" disabled={busy || disabled} onClick={() => (setConfirmingDelete(false), setNaming(true))}>
            Save as new preset
          </Button>
        )}

        {selected && !naming && (
          <>
            <Button disabled={busy} onClick={() => void onUpdate()}>
              Update “{selected.name}”
            </Button>
            {confirmingDelete ? (
              <>
                <Button variant="destructive" disabled={busy} onClick={() => (setConfirmingDelete(false), void onDelete())}>
                  Confirm delete
                </Button>
                <Button disabled={busy} onClick={() => setConfirmingDelete(false)}>
                  Keep it
                </Button>
              </>
            ) : (
              <Button variant="destructive" disabled={busy} onClick={() => setConfirmingDelete(true)}>
                Delete preset
              </Button>
            )}
          </>
        )}
      </div>
      {message && (
        <p role="status" className={`text-[14px] ${message.kind === "ok" ? "text-ink-soft" : "text-pink"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
