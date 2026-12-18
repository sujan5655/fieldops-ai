import type { ReactNode } from "react";
import { LogoMark } from "./logo";

export function PortalFrame({ business, phone, children }: { business?: string; phone?: string | null; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-5">
          <span className="flex items-center gap-2.5"><LogoMark size={26} /><span className="font-semibold">{business ?? "FieldOps AI"}</span></span>
          {phone ? <a href={`tel:${phone.replace(/\s/g, "")}`} className="text-sm font-medium text-pine">{phone}</a> : null}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8">{children}</main>
      <footer className="pb-10 text-center text-xs text-faint">Powered by FieldOps AI</footer>
    </div>
  );
}
