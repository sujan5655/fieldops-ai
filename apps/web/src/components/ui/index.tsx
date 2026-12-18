"use client";
import { Loader2, X } from "lucide-react";
import Link from "next/link";
import { forwardRef, useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { initials } from "@/lib/format";

import { cn } from "@/lib/cn";
export { cn };

// ── Buttons ────────────────────────────────────────────────
type Variant = "primary" | "secondary" | "ghost" | "danger" | "ink" | "amber";
const variants: Record<Variant, string> = {
  primary: "bg-pine text-white hover:bg-pine-dark shadow-[inset_0_-1px_0_rgb(0_0_0/0.15)]",
  secondary: "bg-panel text-ink border border-line-strong hover:bg-paper",
  ghost: "text-ink-3 hover:bg-ink/5",
  danger: "bg-panel text-rust border border-rust/30 hover:bg-rust-soft",
  ink: "bg-ink text-white hover:bg-ink-2",
  amber: "bg-amber text-ink hover:brightness-95 shadow-[inset_0_-1px_0_rgb(0_0_0/0.12)]",
};
const sizes = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-10 px-4 text-sm gap-2", lg: "h-12 px-5 text-[15px] gap-2" };

type ButtonProps = ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof sizes; loading?: boolean; icon?: ReactNode };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-55 disabled:pointer-events-none",
        variants[variant], sizes[size], className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = "secondary", size = "md", icon, className, children }: { href: string; variant?: Variant; size?: keyof typeof sizes; icon?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn("inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors", variants[variant], sizes[size], className)}>
      {icon}
      {children}
    </Link>
  );
}

// ── Form controls ──────────────────────────────────────────
const control = "w-full rounded-lg border border-line-strong bg-panel px-3 text-sm text-ink placeholder:text-faint transition-colors focus:border-pine focus:outline-none focus:ring-3 focus:ring-pine/15 disabled:bg-paper aria-[invalid=true]:border-rust";

export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(control, "h-10", className)} {...p} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(control, "py-2.5 leading-relaxed", className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, ComponentProps<"select">>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={cn(control, "fo-select h-10 appearance-none pr-9", className)} {...p}>{children}</select>;
});

export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-3">{label}</label>
      {children}
      {error ? <p className="text-xs text-rust">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("inline-flex items-center gap-2.5 cursor-pointer select-none", className)}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-[18px] rounded accent-pine cursor-pointer" />
      {label}
    </label>
  );
}

// ── Surfaces ──────────────────────────────────────────────
export function Panel({ className, children, ...p }: ComponentProps<"section">) {
  return <section className={cn("rounded-[var(--radius-card)] border border-line bg-panel shadow-[var(--shadow-card)]", className)} {...p}>{children}</section>;
}

export function PanelHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex items-start justify-between gap-4 border-b border-line px-5 py-3.5", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? <Link href={back.href} className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← {back.label}</Link> : null}
        <h1 className="font-wide text-[26px] leading-tight font-semibold text-ink">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

// ── Feedback ──────────────────────────────────────────────
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-muted", className)} aria-label="Loading" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-ink/[0.06]", className)} />;
}

export function Empty({ icon, title, children, action, className }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon ? <div className="mb-3 grid size-11 place-items-center rounded-full bg-paper text-muted">{icon}</div> : null}
      <p className="font-semibold text-ink">{title}</p>
      {children ? <p className="mt-1 max-w-sm text-sm text-muted">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Panel className="p-8 text-center">
      <p className="font-semibold">Couldn&apos;t load this page</p>
      <p className="mt-1 text-sm text-muted">{message}</p>
      {onRetry ? <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>Try again</Button> : null}
    </Panel>
  );
}

// ── Badges & avatars ──────────────────────────────────────
export type Tone = "neutral" | "pine" | "amber" | "rust" | "sky" | "plum" | "ink";
const tones: Record<Tone, string> = {
  neutral: "bg-ink/[0.06] text-ink-3",
  pine: "bg-pine-soft text-pine-dark",
  amber: "bg-amber-soft text-amber-deep",
  rust: "bg-rust-soft text-rust",
  sky: "bg-sky-soft text-sky",
  plum: "bg-plum-soft text-plum",
  ink: "bg-ink text-white",
};
export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}

export function Avatar({ name, color, size = 32, className }: { name: string; color?: string; size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: color ?? "var(--color-ink-3)" }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

// ── Segmented tabs ────────────────────────────────────────
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div role="tablist" className={cn("inline-flex flex-wrap gap-1 rounded-lg bg-ink/[0.05] p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors",
            value === o.value ? "bg-panel text-ink shadow-[var(--shadow-card)]" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
          {o.count != null ? <span className={cn("tnum text-xs", value === o.value ? "text-muted" : "text-faint")}>{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

// ── Modal ─────────────────────────────────────────────────
export function Modal({ open, onClose, title, description, children, footer, width = 520 }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    setTimeout(() => ref.current?.querySelector<HTMLElement>("input,select,textarea,button:not([data-close])")?.focus(), 30);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus(); };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="pop-in flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-panel shadow-[var(--shadow-pop)] sm:rounded-xl" style={{ maxWidth: width }}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
          </div>
          <button data-close onClick={onClose} className="-m-1 rounded-md p-1 text-muted hover:bg-ink/5 hover:text-ink" aria-label="Close"><X className="size-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 scrollbar-thin">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

// ── Table ─────────────────────────────────────────────────
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full min-w-[640px] border-collapse text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn("border-b border-line bg-paper/60 px-4 py-2.5 text-left text-xs font-medium text-muted first:pl-5 last:pr-5", className)}>{children}</th>;
}
export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn("border-b border-line px-4 py-3 align-middle first:pl-5 last:pr-5", className)}>{children}</td>;
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="flex items-center justify-between px-5 py-3 text-[13px] text-muted">
      <span className="tnum">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}
