import { cn } from "@/lib/cn";

/** Route-line mark: two stops joined by a path, the live stop in high-vis amber. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#102a2e" />
      <path d="M9 23V14.5a4 4 0 0 1 4-4h6.5a4 4 0 0 1 4 4V16" stroke="#e3f0ea" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <circle cx="9" cy="23" r="2.6" fill="#e3f0ea" />
      <circle cx="23.5" cy="20.5" r="3.6" fill="#f2b33d" />
    </svg>
  );
}

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("font-wide text-[17px] font-bold tracking-tight", light ? "text-white" : "text-ink")}>FieldOps<span className="font-medium opacity-60"> AI</span></span>
    </span>
  );
}
