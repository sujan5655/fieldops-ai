"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { Avatar, cn } from "@/components/ui";
import { STATUS_LABEL, time } from "@/lib/format";
import type { WorkOrderListItem } from "@/lib/types";
import { statusColor } from "./badges";

export interface TimelineTech { id: string; name: string; color: string; sub?: React.ReactNode }

const START_HOUR = 8;
const END_HOUR = 19;
const SPAN = END_HOUR - START_HOUR;

function pct(date: Date, day: Date) {
  const base = new Date(day); base.setHours(START_HOUR, 0, 0, 0);
  return ((date.getTime() - base.getTime()) / 3600000 / SPAN) * 100;
}

/**
 * Technician × hour dispatch timeline. Jobs render as blocks coloured by status;
 * when `onDrop` is set, backlog cards (or existing blocks) can be dragged onto a row to (re)assign.
 */
export function DayTimeline({
  day, technicians, jobs, onDrop, compact, rowHeight = 56,
}: {
  day: Date; technicians: TimelineTech[]; jobs: WorkOrderListItem[];
  onDrop?: (jobId: string, techId: string, start: Date) => void; compact?: boolean; rowHeight?: number;
}) {
  const [now, setNow] = useState<Date | null>(null);
  const [hover, setHover] = useState<{ tech: string; slot: number } | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);

  const byTech = useMemo(() => {
    const m = new Map<string, WorkOrderListItem[]>();
    for (const j of jobs) if (j.technician && j.scheduledStart) (m.get(j.technician.id) ?? m.set(j.technician.id, []).get(j.technician.id)!).push(j);
    return m;
  }, [jobs]);

  const sameDay = now && now.toDateString() === day.toDateString();
  const nowPct = now ? pct(now, day) : -1;
  const hours = Array.from({ length: SPAN + 1 }, (_, i) => START_HOUR + i);
  const label = compact ? "w-[120px]" : "w-[180px]";

  const slotFromEvent = (e: DragEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(0.999, Math.max(0, (e.clientX - rect.left) / rect.width));
    return Math.floor(ratio * SPAN * 2) / 2; // half-hour slots
  };

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <div className={compact ? "min-w-[620px]" : "min-w-[760px]"}>
        {/* Hour ruler */}
        <div className="flex border-b border-line">
          <div className={cn("shrink-0", label)} />
          <div className="relative h-7 flex-1">
            {hours.map((h, i) => (
              <span key={h} className="tnum absolute top-1.5 -translate-x-1/2 text-[11px] text-faint" style={{ left: `${(i / SPAN) * 100}%` }}>
                {i === 0 || i === SPAN ? "" : h > 12 ? `${h - 12}p` : h === 12 ? "12p" : `${h}a`}
              </span>
            ))}
          </div>
        </div>

        {technicians.map((t) => {
          const rows = (byTech.get(t.id) ?? []).sort((a, b) => +new Date(a.scheduledStart!) - +new Date(b.scheduledStart!));
          // Overlapping bookings are stacked into lanes so none is hidden.
          const laneEnds: number[] = [];
          const lanes = new Map<string, number>();
          for (const j of rows) {
            const s0 = +new Date(j.scheduledStart!);
            const e0 = j.scheduledEnd ? +new Date(j.scheduledEnd) : s0 + 2 * 3600000;
            let lane = laneEnds.findIndex((end) => end <= s0);
            if (lane === -1) { lane = laneEnds.length; laneEnds.push(e0); } else laneEnds[lane] = e0;
            lanes.set(j.id, lane);
          }
          const laneCount = Math.max(1, laneEnds.length);
          const inner = rowHeight - 12;
          return (
            <div key={t.id} className="flex border-b border-line last:border-b-0">
              <div className={cn("flex shrink-0 items-center gap-2.5 py-2 pr-3", label)}>
                <Avatar name={t.name} color={t.color} size={compact ? 26 : 30} />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{t.name}</p>
                  {t.sub ? <div className="truncate text-[11px] text-muted">{t.sub}</div> : null}
                </div>
              </div>
              <div
                className={cn("relative flex-1", onDrop && "transition-colors")}
                style={{ height: rowHeight }}
                onDragOver={onDrop ? (e) => { e.preventDefault(); setHover({ tech: t.id, slot: slotFromEvent(e) }); } : undefined}
                onDragLeave={onDrop ? () => setHover(null) : undefined}
                onDrop={onDrop ? (e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/job");
                  const slot = slotFromEvent(e);
                  setHover(null);
                  if (!id) return;
                  const start = new Date(day); start.setHours(START_HOUR, 0, 0, 0);
                  onDrop(id, t.id, new Date(start.getTime() + slot * 3600000));
                } : undefined}
              >
                {/* Hour grid */}
                {hours.slice(1, -1).map((h, i) => (
                  <span key={h} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${((i + 1) / SPAN) * 100}%` }} aria-hidden />
                ))}
                {/* Lunch hour, softly hatched */}
                <span className="hatch absolute inset-y-0" style={{ left: `${((13 - START_HOUR) / SPAN) * 100}%`, width: `${100 / SPAN}%` }} aria-hidden />

                {hover?.tech === t.id ? (
                  <span className="absolute inset-y-1.5 rounded-md border-2 border-dashed border-pine bg-pine-soft/60" style={{ left: `${(hover.slot / SPAN) * 100}%`, width: `${(2 / SPAN) * 100}%` }} aria-hidden />
                ) : null}

                {rows.map((j) => {
                  const s = new Date(j.scheduledStart!);
                  const e = j.scheduledEnd ? new Date(j.scheduledEnd) : new Date(s.getTime() + 2 * 3600000);
                  const left = Math.max(0, pct(s, day));
                  const width = Math.max(4, Math.min(100, pct(e, day)) - left);
                  const live = j.status === "IN_PROGRESS";
                  const done = j.status === "COMPLETED" || j.status === "APPROVED";
                  return (
                    <Link
                      key={j.id}
                      href={`/app/work-orders/${j.id}`}
                      draggable={Boolean(onDrop) && !done}
                      onDragStart={(ev) => { ev.dataTransfer.setData("text/job", j.id); ev.dataTransfer.effectAllowed = "move"; }}
                      title={`${j.number} · ${j.title} · ${j.customer.name} · ${time(s)}–${time(e)} · ${STATUS_LABEL[j.status]}`}
                      className={cn(
                        "group absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-md border-l-[3px] px-2 text-left shadow-[var(--shadow-card)] transition-transform hover:z-10 hover:-translate-y-px",
                        live ? "bg-amber-soft" : done ? "bg-paper" : "bg-panel",
                      )}
                      style={{ left: `${left}%`, width: `calc(${width}% - 3px)`, top: 6 + (lanes.get(j.id)! * inner) / laneCount + (lanes.get(j.id)! ? 1 : 0), height: inner / laneCount - (laneCount > 1 ? 1 : 0), borderLeftColor: statusColor(j.status), outline: live ? "1px solid rgb(242 179 61 / 0.7)" : "1px solid var(--color-line)" }}
                    >
                      <span className={cn("truncate text-[12px] font-medium leading-tight", done && "text-muted")}>{j.title}</span>
                      {rowHeight / laneCount >= 52 ? <span className="truncate text-[11px] leading-tight text-muted">{j.customer.name}</span> : null}
                    </Link>
                  );
                })}

                {sameDay && nowPct >= 0 && nowPct <= 100 ? (
                  <span className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-rust" style={{ left: `${nowPct}%` }} aria-hidden>
                    <span className="absolute -left-[3px] -top-0.5 size-2 rounded-full bg-rust" />
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
