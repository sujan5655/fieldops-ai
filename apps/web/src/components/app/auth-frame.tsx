import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";

const SAMPLE = [
  { time: "09:00", who: "Ramesh T.", job: "Split AC not cooling", place: "Baneshwor", state: "Done", tone: "bg-pine" },
  { time: "11:30", who: "Dipesh G.", job: "Geyser not heating", place: "Pulchowk", state: "On site", tone: "bg-amber" },
  { time: "13:00", who: "Anil M.", job: "DB board upgrade", place: "Maharajgunj", state: "En route", tone: "bg-[#8f82c4]" },
  { time: "15:30", who: "Kiran B.", job: "Cold room service", place: "Kalanki", state: "Booked", tone: "bg-[#6f9fd0]" },
];

export function AuthFrame({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_520px]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="w-fit"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-12">
          <h1 className="font-wide text-[28px] font-semibold leading-tight">{title}</h1>
          {subtitle ? <p className="mt-2 text-[15px] text-muted">{subtitle}</p> : null}
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-8 text-sm text-muted">{footer}</div> : null}
        </div>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:flex lg:flex-col lg:justify-end lg:p-12">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "44px 44px" }} aria-hidden />
        <div className="relative">
          <p className="text-[13px] text-white/50">Today · Himalayan Cooling &amp; Electric</p>
          <ul className="mt-4 space-y-2">
            {SAMPLE.map((s) => (
              <li key={s.time} className="flex items-center gap-4 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3">
                <span className="tnum w-12 text-sm text-white/60">{s.time}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{s.job}</span>
                  <span className="block text-xs text-white/50">{s.who} · {s.place}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-white/80"><span className={`size-2 rounded-full ${s.tone}`} />{s.state}</span>
              </li>
            ))}
          </ul>
          <p className="font-wide mt-10 max-w-sm text-[22px] font-semibold leading-snug">Every request, technician and rupee — on one board.</p>
        </div>
      </aside>
    </div>
  );
}
