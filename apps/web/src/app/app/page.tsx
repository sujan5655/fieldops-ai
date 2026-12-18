"use client";
import { ArrowDownRight, ArrowUpRight, Clock3, MapPin, Navigation, Phone, Star } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { AvailabilityBadge, CategoryTag, PriorityMark, StatusBadge } from "@/components/app/badges";
import { HBars, Legend, RevenueChart } from "@/components/app/charts";
import { InsightsPanel } from "@/components/app/insights";
import { DayTimeline } from "@/components/app/timeline";
import { Avatar, ButtonLink, Empty, ErrorState, Panel, PanelHeader, Segmented, Skeleton, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useDashboardQuery, useSetAvailabilityMutation, useTechnicianQuery, useWorkOrdersQuery } from "@/lib/endpoints";
import { ago, CATEGORY_LABEL, compactMoney, money, relDay, time } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Availability } from "@/lib/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Overview() {
  const { role } = useSession();
  return role === "TECHNICIAN" ? <MyDay /> : <OwnerDashboard />;
}

// ─────────────────────────────────────────────────────────────
function Kpi({ label, value, foot, trend, href }: { label: string; value: string; foot?: React.ReactNode; trend?: number | null; href?: string }) {
  const body = (
    <div className="flex h-full flex-col px-5 py-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="font-wide tnum mt-1.5 text-[26px] font-semibold leading-none">{value}</p>
      <div className="mt-2 flex items-center gap-2 text-[12px] text-muted">
        {trend != null && Number.isFinite(trend) ? (
          <span className={cn("inline-flex items-center font-medium", trend >= 0 ? "text-pine" : "text-rust")}>
            {trend >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(trend).toFixed(0)}%
          </span>
        ) : null}
        {foot}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block transition-colors hover:bg-paper/70">{body}</Link> : body;
}

function OwnerDashboard() {
  const { user, org } = useSession();
  const { data, isLoading, error, refetch } = useDashboardQuery(undefined, { pollingInterval: 60000 });

  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  const k = data?.kpis;
  // Compare month-to-date with the same point last month, not the whole of last month.
  const trend = k && k.revenueLastMonthToDate ? ((k.revenueThisMonth - k.revenueLastMonthToDate) / k.revenueLastMonthToDate) * 100 : null;
  const today = new Date();

  const techRows = (data?.technicians ?? []).map((t) => ({ id: t.membershipId, name: t.name, color: t.color, sub: <AvailabilityBadge value={t.availability} /> }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · {org?.name}</p>
          <h1 className="font-wide mt-1 text-[28px] font-semibold leading-tight">{greeting()}, {user?.firstName}</h1>
        </div>
        <div className="flex gap-2">
          <ButtonLink href="/app/requests" variant="secondary">Review requests{k?.newRequests ? <span className="ml-1.5 rounded-full bg-amber px-1.5 text-[11px] font-bold text-ink">{k.newRequests}</span> : null}</ButtonLink>
          <ButtonLink href="/app/schedule" variant="ink">Open dispatch board</ButtonLink>
        </div>
      </div>

      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4 [&>*]:bg-panel">
        {isLoading || !k ? Array.from({ length: 4 }, (_, i) => <div key={i} className="px-5 py-4"><Skeleton className="h-3 w-24" /><Skeleton className="mt-3 h-7 w-32" /></div>) : (
          <>
            <Kpi label="Collected this month" value={compactMoney(k.revenueThisMonth)} trend={trend} foot="vs same day last month" href="/app/payments" />
            <Kpi label="Outstanding" value={compactMoney(k.outstanding)} foot={k.overdueCount ? <span className="text-rust">{compactMoney(k.overdueAmount)} overdue · {k.overdueCount} invoices</span> : "Nothing overdue"} href="/app/invoices?status=OPEN" />
            <Kpi label="Open jobs" value={String(k.openWorkOrders)} foot={`${k.jobsToday} on today's board · ${k.completed30} done in 30 days`} href="/app/work-orders" />
            <Kpi label="Customer rating" value={k.avgRating ? `${k.avgRating.toFixed(1)} / 5` : "—"} foot={`${k.avgCompletionHours} h avg time on job`} />
          </>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel className="overflow-hidden">
          <PanelHeader
            title="Today's board"
            description={k ? `${k.jobsToday} jobs across ${techRows.length} technicians` : undefined}
            action={<Link href="/app/schedule" className="text-[13px] font-medium text-pine hover:underline">Full board</Link>}
          />
          {isLoading ? <div className="p-5"><Skeleton className="h-64" /></div> : (
            <div className="px-5 py-2">
              <DayTimeline day={today} technicians={techRows} jobs={data?.today ?? []} compact rowHeight={50} />
            </div>
          )}
        </Panel>
        <InsightsPanel limit={5} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Revenue" description="Payments collected vs invoices issued, last 6 months" action={<Legend />} />
          <div className="px-3 pb-3 pt-4">{data ? <RevenueChart data={data.revenueSeries} /> : <Skeleton className="m-2 h-56" />}</div>
        </Panel>
        <Panel>
          <PanelHeader title="Jobs by service" description="Work orders created in the last 90 days" />
          <div className="p-5">
            {data ? <HBars rows={data.jobsByCategory.map((c) => ({ key: c.category, label: CATEGORY_LABEL[c.category], value: c.count }))} /> : <Skeleton className="h-40" />}
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="overflow-hidden">
          <PanelHeader title="Technicians" description="Last 30 days" action={<Link href="/app/technicians" className="text-[13px] font-medium text-pine hover:underline">All technicians</Link>} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-5 py-2.5 font-medium">Technician</th>
                  <th className="px-3 py-2.5 text-right font-medium">Jobs done</th>
                  <th className="px-3 py-2.5 text-right font-medium">Open</th>
                  <th className="px-3 py-2.5 text-right font-medium">Hours</th>
                  <th className="px-3 py-2.5 text-right font-medium">Billed</th>
                  <th className="px-5 py-2.5 text-right font-medium">Rating</th>
                </tr>
              </thead>
              <tbody>
                {data?.technicians.map((t) => (
                  <tr key={t.membershipId} className="border-t border-line">
                    <td className="px-5 py-2.5">
                      <Link href={`/app/technicians/${t.membershipId}`} className="flex items-center gap-2.5 hover:underline">
                        <Avatar name={t.name} color={t.color} size={26} /> <span className="font-medium">{t.name}</span>
                      </Link>
                    </td>
                    <td className="tnum px-3 text-right">{t.completed}</td>
                    <td className="tnum px-3 text-right text-muted">{t.open}</td>
                    <td className="tnum px-3 text-right text-muted">{t.hours.toFixed(1)}</td>
                    <td className="tnum px-3 text-right">{money(t.revenue)}</td>
                    <td className="tnum px-5 text-right">{t.rating ? <span className="inline-flex items-center gap-1">{t.rating.toFixed(1)}<Star className="size-3 fill-amber text-amber" /></span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Recent activity" />
          <ol className="max-h-[360px] space-y-0 overflow-y-auto px-5 py-2 scrollbar-thin">
            {data?.recentActivity.map((a) => (
              <li key={a.id} className="relative border-l border-line py-2.5 pl-4">
                <span className="absolute -left-[4.5px] top-4 size-2 rounded-full border-2 border-panel bg-line-strong" aria-hidden />
                <p className="text-[13px] leading-snug">{a.message}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">{a.actor} · {ago(a.createdAt)}</p>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
function MyDay() {
  const { user, membership } = useSession();
  const [setAvailability, { isLoading: saving }] = useSetAvailabilityMutation();
  const membershipId = membership?.id;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 86400000);
  const { data, isLoading } = useWorkOrdersQuery({ mine: 1, from: start.toISOString(), to: end.toISOString(), sort: "schedule", pageSize: 50 }, { pollingInterval: 60000 });
  const { data: me } = useTechnicianQuery(membershipId ?? "", { skip: !membershipId });

  const jobs = (data?.items ?? []).filter((j) => j.status !== "CANCELLED");
  const todayJobs = jobs.filter((j) => j.scheduledStart && new Date(j.scheduledStart).toDateString() === new Date().toDateString());
  const tomorrow = jobs.filter((j) => !todayJobs.includes(j));
  const next = todayJobs.find((j) => !["COMPLETED", "APPROVED"].includes(j.status));
  const availability = (me?.technicianProfile?.availability ?? "AVAILABLE") as Availability;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm text-muted">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="font-wide mt-1 text-[28px] font-semibold">{greeting()}, {user?.firstName}</h1>
        <p className="mt-1 text-sm text-muted">{todayJobs.length} jobs today · {todayJobs.filter((j) => ["COMPLETED", "APPROVED"].includes(j.status)).length} done</p>
      </div>

      <Panel className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <p className="text-sm font-medium">Your status</p>
        <Segmented<Availability>
          value={availability}
          onChange={async (v) => {
            if (!membershipId || saving) return;
            try { await setAvailability({ membershipId, availability: v }).unwrap(); toast.success("Status updated"); } catch (e) { toast.error(errorMessage(e)); }
          }}
          options={[{ value: "AVAILABLE", label: "Available" }, { value: "ON_JOB", label: "On a job" }, { value: "OFF_DUTY", label: "Off duty" }]}
        />
      </Panel>

      {isLoading ? <Skeleton className="h-48" /> : null}

      {next ? (
        <div className="overflow-hidden rounded-xl bg-ink text-white shadow-[var(--shadow-pop)]">
          <div className="flex items-center justify-between bg-amber px-5 py-2 text-[13px] font-semibold text-ink">
            <span>{next.status === "IN_PROGRESS" ? "In progress now" : "Next job"}</span>
            <span className="tnum">{time(next.scheduledStart)}</span>
          </div>
          <div className="px-5 py-5">
            <div className="flex items-center gap-3 text-white/60"><span className="text-[13px]">{next.number}</span><PriorityMark priority={next.priority} className="!text-white/75" /></div>
            <Link href={`/app/work-orders/${next.id}`} className="font-wide mt-1.5 block text-[22px] font-semibold leading-snug hover:underline">{next.title}</Link>
            <p className="mt-1 text-white/70">{next.customer.name}</p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-white/80">
              <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{next.address}</span>
              {next.customer.phone ? <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{next.customer.phone}</span> : null}
            </div>
            <div className="mt-5 flex gap-2">
              <Link href={`/app/work-orders/${next.id}`} className="inline-flex h-10 items-center rounded-lg bg-white px-4 text-sm font-medium text-ink hover:bg-paper">Open job</Link>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(next.address)}`}
                target="_blank" rel="noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/20 px-4 text-sm font-medium hover:bg-white/10"
              >
                <Navigation className="size-4" /> Directions
              </a>
            </div>
          </div>
        </div>
      ) : !isLoading ? (
        <Panel><Empty icon={<Clock3 className="size-5" />} title="No more jobs today">Your dispatcher will add new jobs here as they come in.</Empty></Panel>
      ) : null}

      <JobList title="Today" jobs={todayJobs.filter((j) => j !== next)} />
      <JobList title="Tomorrow" jobs={tomorrow} />
    </div>
  );
}

function JobList({ title, jobs }: { title: string; jobs: import("@/lib/types").WorkOrderListItem[] }) {
  if (!jobs.length) return null;
  return (
    <Panel>
      <PanelHeader title={title} />
      <ul className="divide-y divide-line">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/app/work-orders/${j.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-paper/60">
              <span className="tnum w-16 shrink-0 text-sm font-medium">{time(j.scheduledStart)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{j.title}</span>
                <span className="block truncate text-[13px] text-muted">{j.customer.name} · {j.address}</span>
              </span>
              <span className="hidden sm:block"><CategoryTag category={j.category} /></span>
              <StatusBadge status={j.status} />
            </Link>
          </li>
        ))}
      </ul>
      <p className="sr-only">{relDay(jobs[0]?.scheduledStart)}</p>
    </Panel>
  );
}

