"use client";
import { addDays, format, isToday } from "date-fns";
import { ChevronLeft, ChevronRight, GripVertical, Inbox, MapPin } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AvailabilityBadge, CategoryTag, PriorityMark, statusColor } from "@/components/app/badges";
import { DayTimeline } from "@/components/app/timeline";
import { Button, Empty, Input, PageHeader, Panel, PanelHeader, Skeleton, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAssignWorkOrderMutation, useBoardQuery } from "@/lib/endpoints";
import { can, fullName, STATUS_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { WOStatus } from "@/lib/types";

export default function Schedule() {
  const { role } = useSession();
  const [day, setDay] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const from = day.toISOString();
  const to = addDays(day, 1).toISOString();
  const { data, isLoading, isFetching } = useBoardQuery({ from, to }, { pollingInterval: 30000 });
  const [assign] = useAssignWorkOrderMutation();
  const canDispatch = can.dispatch(role);

  const technicians = useMemo(() => (data?.technicians ?? []).map((t) => {
    const count = data?.jobs.filter((j) => j.technician?.id === t.id).length ?? 0;
    return {
      id: t.id, name: fullName(t.user), color: t.technicianProfile?.color ?? "#1E6B52",
      sub: <span className="flex items-center gap-1.5">{t.technicianProfile ? <AvailabilityBadge value={t.technicianProfile.availability} /> : null}<span className="tnum">{count} jobs</span></span>,
    };
  }), [data]);

  const onDrop = async (jobId: string, techId: string, start: Date) => {
    const tech = technicians.find((t) => t.id === techId);
    try {
      await assign({ id: jobId, technicianId: techId, scheduledStart: start.toISOString() }).unwrap();
      toast.success(`Booked with ${tech?.name} at ${format(start, "h:mm a")}`);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const legend: WOStatus[] = ["SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD", "COMPLETED"];

  return (
    <div>
      <PageHeader
        title="Dispatch board"
        description={canDispatch ? "Drag unscheduled jobs onto a technician's row to book them. Drag a booked job to move it." : "Your bookings for the day."}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDay((d) => addDays(d, -1))} aria-label="Previous day"><ChevronLeft className="size-4" /></Button>
            <Button variant={isToday(day) ? "ink" : "secondary"} size="sm" onClick={() => { const d = new Date(); d.setHours(0, 0, 0, 0); setDay(d); }}>Today</Button>
            <Button variant="secondary" size="sm" onClick={() => setDay((d) => addDays(d, 1))} aria-label="Next day"><ChevronRight className="size-4" /></Button>
            <Input type="date" className="h-8 w-40 text-[13px]" value={format(day, "yyyy-MM-dd")} onChange={(e) => { if (e.target.value) { const d = new Date(`${e.target.value}T00:00:00`); setDay(d); } }} aria-label="Pick a day" />
          </div>
        }
      />

      <div className={cn("grid gap-6", canDispatch && "xl:grid-cols-[minmax(0,1fr)_300px]")}>
        <Panel className={cn("overflow-hidden", isFetching && !isLoading && "opacity-80")}>
          <PanelHeader
            title={format(day, "EEEE, d MMMM")}
            description={data ? `${data.jobs.length} booked jobs` : undefined}
            action={
              <div className="hidden flex-wrap gap-3 text-[12px] text-ink-3 md:flex">
                {legend.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="h-3 w-1 rounded-sm" style={{ background: statusColor(s) }} />{STATUS_LABEL[s]}</span>)}
              </div>
            }
          />
          <div className="px-5 py-2">
            {isLoading ? <Skeleton className="h-80" /> : technicians.length ? (
              <DayTimeline day={day} technicians={technicians} jobs={data?.jobs ?? []} onDrop={canDispatch ? onDrop : undefined} rowHeight={64} />
            ) : <Empty title="No technicians yet">Invite technicians from the Team page to start dispatching.</Empty>}
          </div>
        </Panel>

        {canDispatch ? (
          <Panel className="flex max-h-[calc(100dvh-180px)] flex-col overflow-hidden xl:sticky xl:top-20">
            <PanelHeader title="Waiting to be booked" description={data ? `${data.backlog.length} jobs` : undefined} />
            <ul className="flex-1 space-y-2 overflow-y-auto p-3 scrollbar-thin">
              {data?.backlog.map((j) => (
                <li
                  key={j.id}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData("text/job", j.id); e.dataTransfer.effectAllowed = "move"; }}
                  className="group cursor-grab rounded-lg border border-line bg-panel p-3 shadow-[var(--shadow-card)] active:cursor-grabbing hover:border-line-strong"
                >
                  <div className="flex items-start gap-2">
                    <GripVertical className="mt-0.5 size-4 shrink-0 text-faint group-hover:text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2"><span className="text-[11px] text-muted">{j.number}</span><PriorityMark priority={j.priority} withLabel={false} /></div>
                      <Link href={`/app/work-orders/${j.id}`} className="mt-0.5 block truncate text-[13.5px] font-medium hover:underline">{j.title}</Link>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted"><MapPin className="size-3 shrink-0" />{j.customer.name}</p>
                      <div className="mt-1.5"><CategoryTag category={j.category} className="text-[12px]" /></div>
                    </div>
                  </div>
                </li>
              ))}
              {data && data.backlog.length === 0 ? <Empty className="py-10" icon={<Inbox className="size-5" />} title="Everything is booked" /> : null}
            </ul>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
