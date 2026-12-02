// DESIGN.md §6.1. One primary per view; every button is at least 44px tall; disabled is 40% opacity
// with no hover. The global :focus-visible rule draws the focus ring.
const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 font-mono text-[12px] leading-none font-semibold tracking-[0.12em] uppercase transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40";

const VARIANTS = {
  primary: "rounded-feature bg-mint px-6 py-3 text-black hover:bg-ink",
  secondary: "rounded-feature bg-surface px-6 py-3 text-ink-soft hover:ring-1 hover:ring-ink",
  outline: "rounded-pill-lg border border-mint px-5 py-3 text-mint hover:bg-mint hover:text-black",
  destructive: "rounded-pill-lg border border-pink px-5 py-3 text-pink hover:bg-pink hover:text-black",
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

export function Button({
  variant = "secondary",
  className = "",
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={`${BASE} ${VARIANTS[variant]} ${className}`} {...props} />;
}
