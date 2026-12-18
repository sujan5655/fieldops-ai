"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compactMoney, money } from "@/lib/format";

/** Validated categorical pair (light surface): collected, invoiced. */
export const SERIES = { collected: "#178A5B", invoiced: "#3A6FC4" } as const;

type Row = { label: string; revenue: number; invoiced: number; jobsCompleted?: number };

function MoneyTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[12px] shadow-[var(--shadow-pop)]">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-ink-3">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          {p.name}<span className="tnum ml-auto pl-4 font-medium text-ink">{money(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex items-center gap-4 text-[12px] text-ink-3">
      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.collected }} />Collected</span>
      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.invoiced }} />Invoiced</span>
    </div>
  );
}

export function RevenueChart({ data, height = 240 }: { data: Row[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label={`Collected and invoiced revenue by month: ${data.map((d) => `${d.label} ${money(d.revenue)} collected, ${money(d.invoiced)} invoiced`).join("; ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e8edec" />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#c3cfcc" }} tick={{ fill: "#5b6e6c", fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} width={64} tick={{ fill: "#8a9b99", fontSize: 11 }} tickFormatter={(v) => compactMoney(v).replace("Rs ", "")} />
          <Tooltip content={<MoneyTip />} cursor={{ fill: "rgb(16 42 46 / 0.04)" }} />
          <Bar dataKey="revenue" name="Collected" fill={SERIES.collected} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="invoiced" name="Invoiced" fill={SERIES.invoiced} radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series horizontal bars with direct value labels (no legend needed). */
export function HBars({ rows, format = (n: number) => String(n) }: { rows: { label: React.ReactNode; value: number; key: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-[13px]" title={`${format(r.value)}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-2 rounded-r-[4px] bg-ink/[0.05]">
            <span className="block h-2 rounded-r-[4px]" style={{ width: `${(r.value / max) * 100}%`, background: SERIES.collected }} />
          </span>
          <span className="tnum text-right text-ink-3">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
