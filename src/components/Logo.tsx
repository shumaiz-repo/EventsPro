import { cn } from "./ui";

/** The EventsPro mark: an E with a gold dot. Matches the generated app icons. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-10 shrink-0", className)} aria-hidden>
      <rect width="40" height="40" rx="10" fill="var(--color-brand-700)" />
      <path d="M12 10h14v4.4H17v3.4h8v4.3h-8v3.5h9V30H12z" fill="#fff" />
      <circle cx="30" cy="27.8" r="2.4" fill="var(--color-gold-500)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-lg font-bold tracking-tight", className)}>
      <LogoMark className="size-9" />
      EventsPro
    </span>
  );
}
