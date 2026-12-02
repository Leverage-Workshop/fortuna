import { LABEL } from "./text";

// DESIGN.md §6.2: canvas field, 1px ink-muted border, 2px radius, mint border on focus, pink border
// and a pink 14px message on error (never color alone).
export function inputClass({ invalid = false, mono = false }: { invalid?: boolean; mono?: boolean } = {}) {
  return [
    "min-h-11 w-full rounded-tag border bg-canvas px-3 py-2 text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-mint",
    mono ? "font-mono text-[14px]" : "text-[16px]",
    invalid ? "border-pink" : "border-ink-muted",
  ].join(" ");
}

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className={`${LABEL} block text-ink-soft`}>
      {children}
    </label>
  );
}

export function FieldError({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages || messages.length === 0) return null;
  return (
    <p id={id} className="text-[14px] leading-[1.5] text-pink">
      {messages[0]}
    </p>
  );
}
