import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/app/logo";

const ROWS = [
  { name: "Ramesh T.", color: "#1E6B52", jobs: [{ s: 1, w: 2, t: "Split AC not cooling", c: "Baneshwor", st: "done" }, { s: 5.5, w: 1.5, t: "MCB keeps tripping", c: "Koteshwor", st: "live" }, { s: 8, w: 2, t: "Inverter battery", c: "Tinkune", st: "booked" }] },
  { name: "Dipesh G.", color: "#2F6FB0", jobs: [{ s: 1.5, w: 1.5, t: "Geyser not heating", c: "Pulchowk", st: "done" }, { s: 3.5, w: 2, t: "Pump not lifting water", c: "Sanepa", st: "live" }, { s: 7, w: 1.5, t: "Kitchen sink leak", c: "Jawalakhel", st: "booked" }] },
  { name: "Anil M.", color: "#B4572E", jobs: [{ s: 0.5, w: 3, t: "DG set quarterly service", c: "Maharajgunj", st: "done" }, { s: 6, w: 3, t: "DB board upgrade", c: "Lazimpat", st: "route" }] },
  { name: "Kiran B.", color: "#C18A1B", jobs: [{ s: 2, w: 2, t: "Cold room at 9°C", c: "Kalanki", st: "live" }, { s: 6.5, w: 2, t: "Fridge not cooling", c: "Kalimati", st: "booked" }] },
] as const;

const tone = {
  done: "bg-[#f4f6f5] text-[#5b6e6c] border-l-[#1e6b52]",
  live: "bg-[#fdf3dc] border-l-[#f2b33d] outline outline-1 outline-[#f2b33d]/70",
  route: "bg-white border-l-[#6b5ca5]",
  booked: "bg-white border-l-[#2f6fb0]",
} as const;

const FLOW = [
  ["Customer asks", "A web form, a phone call or a WhatsApp message becomes a service request with photos."],
  ["AI triages", "Service type, urgency, safety notes and a checklist, drafted in seconds."],
  ["You dispatch", "Smart assignment ranks technicians by skill, distance, workload and rating. Drag to book."],
  ["Work gets done", "Technicians start the timer, tick the checklist, log parts and snap before/after photos."],
  ["Customer approves", "A tracking link shows progress and lets the customer sign off and rate the visit."],
  ["You get paid", "The invoice builds itself from time and parts. Customers pay by Khalti, eSewa or card."],
];

export default function Landing() {
  return (
    <div className="bg-paper">
      <header className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-5 md:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className="hidden h-9 items-center rounded-lg px-3 text-sm font-medium text-ink-3 hover:text-ink sm:inline-flex">Sign in</Link>
          <Link href="/register" className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-ink-2">Start free</Link>
        </nav>
      </header>

      <section className="mx-auto max-w-[1240px] px-5 pb-16 pt-12 md:px-8 md:pt-20">
        <div className="max-w-3xl">
          <h1 className="font-wide text-[40px] font-semibold leading-[1.02] tracking-tight md:text-[64px]">Run every job from first call to paid invoice.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-3">FieldOps AI replaces the phone calls, WhatsApp threads, spreadsheets and paper job cards your service business runs on today — with one board your whole team works from.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-lg bg-pine px-6 text-[15px] font-medium text-white hover:bg-pine-dark">Create your workspace <ArrowRight className="size-4" /></Link>
            <Link href="/login" className="inline-flex h-12 items-center rounded-lg border border-line-strong bg-panel px-6 text-[15px] font-medium hover:bg-white">Explore the demo company</Link>
          </div>
        </div>

        {/* The board: the product's core idea, shown rather than described. */}
        <div className="mt-14 overflow-hidden rounded-2xl border border-line bg-panel shadow-[var(--shadow-pop)]">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <p className="text-sm font-semibold">Thursday · Himalayan Cooling &amp; Electric</p>
            <p className="flex items-center gap-2 text-[12px] text-muted"><span className="live-dot size-2 rounded-full bg-amber" />3 jobs on site now</p>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[860px] px-5 py-3">
              <div className="relative ml-[140px] h-6 text-[11px] text-faint">
                {["9a", "10a", "11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p"].map((h, i) => <span key={h} className="tnum absolute -translate-x-1/2" style={{ left: `${((i + 1) / 11) * 100}%` }}>{h}</span>)}
              </div>
              {ROWS.map((r, ri) => (
                <div key={r.name} className="flex border-t border-line">
                  <div className="flex w-[140px] shrink-0 items-center gap-2.5 py-3">
                    <span className="grid size-7 place-items-center rounded-full text-[11px] font-semibold text-white" style={{ background: r.color }}>{r.name.split(" ").map((x) => x[0]).join("")}</span>
                    <span className="text-[13px] font-medium">{r.name}</span>
                  </div>
                  <div className="relative h-[58px] flex-1">
                    <span className="hatch absolute inset-y-0" style={{ left: `${(5 / 11) * 100}%`, width: `${100 / 11}%` }} />
                    {r.jobs.map((j, ji) => (
                      <div
                        key={j.t}
                        className={`board-pop absolute inset-y-2 overflow-hidden rounded-md border border-[#dce3e1] border-l-[3px] px-2.5 py-1 ${tone[j.st]}`}
                        style={{ left: `${(j.s / 11) * 100}%`, width: `calc(${(j.w / 11) * 100}% - 4px)`, animationDelay: `${180 + ri * 90 + ji * 140}ms` }}
                      >
                        <p className="truncate text-[12px] font-medium leading-tight">{j.t}</p>
                        <p className="truncate text-[11px] leading-tight text-muted">{j.c}</p>
                      </div>
                    ))}
                    {ri === 0 ? <span className="absolute -top-[30px] bottom-[-178px] z-10 w-0.5 bg-rust" style={{ left: `${(6.4 / 11) * 100}%` }}><span className="absolute -left-[3px] top-0 size-2 rounded-full bg-rust" /></span> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-panel">
        <div className="mx-auto grid max-w-[1240px] gap-12 px-5 py-20 md:px-8 lg:grid-cols-[360px_1fr]">
          <div>
            <h2 className="font-wide text-[30px] font-semibold leading-tight">One workflow, start to finish.</h2>
            <p className="mt-4 text-ink-3">Each step hands off to the next automatically, so nothing waits in someone&apos;s inbox.</p>
          </div>
          <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {FLOW.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="font-wide tnum text-[15px] font-semibold text-pine">{String(i + 1).padStart(2, "0")}</span>
                <div><p className="font-semibold">{t}</p><p className="mt-1 text-[14.5px] leading-relaxed text-ink-3">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 py-20 md:px-8 lg:grid-cols-2">
        <div>
          <h2 className="font-wide text-[30px] font-semibold leading-tight">AI that does the paperwork, not the talking.</h2>
          <p className="mt-4 max-w-lg text-ink-3">The assistant sits inside the workflow: it reads every incoming request, picks the right technician, writes the job brief, drafts the quote and tells you which invoices to chase.</p>
          <ul className="mt-6 space-y-3 text-[15px]">
            {["Triage with safety warnings for sparks, gas smells and flooding", "Technician ranking you can see the reasons for", "Quotes priced from your own invoice history", "Preventive-maintenance reminders from service history", "Ask questions like “who owes us the most?” in plain language"].map((x) => (
              <li key={x} className="flex gap-3"><Check className="mt-0.5 size-5 shrink-0 text-pine" />{x}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-panel p-6 shadow-[var(--shadow-card)]">
          <p className="text-[12px] text-muted">New request · WhatsApp · 4 min ago</p>
          <p className="mt-1 font-semibold">“Sparks from main switch, burning smell. Small kids at home.”</p>
          <div className="mt-4 rounded-xl border border-amber/50 bg-amber-soft/50 p-4 text-[14px]">
            <p className="text-[12px] font-semibold text-amber-deep">AI triage · 96% confident</p>
            <p className="mt-1.5">Electrical · <span className="font-semibold text-rust">Urgent</span> · about 2 hours on site</p>
            <p className="mt-2 text-rust">Advise customer to switch off the main supply and keep clear until the technician arrives.</p>
            <p className="mt-3 text-[13px] text-ink-3">Best match: <span className="font-medium text-ink">Anil Magar</span> — licensed electrician, 2.1 km away, free at 3 pm.</p>
          </div>
        </div>
      </section>

      <section className="bg-ink text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-8 px-5 py-16 md:px-8">
          <div className="max-w-xl">
            <h2 className="font-wide text-[30px] font-semibold leading-tight">Built for service businesses in Nepal.</h2>
            <p className="mt-3 text-white/70">Rupee formatting, 13% VAT on every invoice, and payments through Khalti, eSewa or card — settled straight into your account.</p>
          </div>
          <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-lg bg-amber px-6 text-[15px] font-semibold text-ink hover:brightness-95">Start free <ArrowRight className="size-4" /></Link>
        </div>
      </section>
      <footer className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-[13px] text-muted md:px-8">
        <Logo />
        <p>© {new Date().getFullYear()} FieldOps AI · Kathmandu</p>
      </footer>
    </div>
  );
}
