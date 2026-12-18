"use client";
import { useState } from "react";
import { Legend, RevenueChart } from "@/components/app/charts";
import { Avatar, PageHeader, Panel, PanelHeader, Segmented, Skeleton, Table, Td, Th } from "@/components/ui";
import { useDashboardQuery, useRevenueQuery } from "@/lib/endpoints";
import { compactMoney, money, STATUS_LABEL } from "@/lib/format";

export default function Reports() {
  const [months, setMonths] = useState<"6" | "12">("12");
  const [view, setView] = useState<"chart" | "table">("chart");
  const { data: series } = useRevenueQuery(Number(months));
  const { data: dash } = useDashboardQuery();
  const total = series?.reduce((s, r) => s + r.revenue, 0) ?? 0;
  const invoiced = series?.reduce((s, r) => s + r.invoiced, 0) ?? 0;
  const jobs = series?.reduce((s, r) => s + r.jobsCompleted, 0) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="Revenue, jobs and team performance." actions={<Segmented value={months} onChange={setMonths} options={[{ value: "6", label: "6 months" }, { value: "12", label: "12 months" }]} />} />
      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4 [&>*]:bg-panel">
        {[["Collected", compactMoney(total)], ["Invoiced", compactMoney(invoiced)], ["Collection rate", invoiced ? `${Math.round((total / invoiced) * 100)}%` : "—"], ["Jobs completed", String(jobs)]].map(([l, v]) => (
          <div key={l} className="px-5 py-4"><p className="text-[13px] text-muted">{l}</p><p className="font-wide tnum mt-1 text-xl font-semibold">{v}</p></div>
        ))}
      </Panel>
      <Panel>
        <PanelHeader title="Revenue by month" action={<div className="flex items-center gap-4"><Legend /><Segmented value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} /></div>} />
        {view === "chart" ? <div className="px-3 pb-3 pt-4">{series ? <RevenueChart data={series} height={300} /> : <Skeleton className="h-72" />}</div> : (
          <Table>
            <thead><tr><Th>Month</Th><Th className="text-right">Collected</Th><Th className="text-right">Invoiced</Th><Th className="text-right">Jobs completed</Th></tr></thead>
            <tbody>{series?.map((r) => <tr key={r.month}><Td>{r.label} {r.month.slice(0, 4)}</Td><Td className="tnum text-right">{money(r.revenue)}</Td><Td className="tnum text-right">{money(r.invoiced)}</Td><Td className="tnum text-right">{r.jobsCompleted}</Td></tr>)}</tbody>
          </Table>
        )}
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Technician performance" description="Last 30 days" />
          <Table>
            <thead><tr><Th>Technician</Th><Th className="text-right">Jobs</Th><Th className="text-right">Hours</Th><Th className="text-right">Billed</Th><Th className="text-right">Billed / hour</Th></tr></thead>
            <tbody>{dash?.technicians.map((t) => (
              <tr key={t.membershipId}>
                <Td><span className="flex items-center gap-2"><Avatar name={t.name} color={t.color} size={24} />{t.name}</span></Td>
                <Td className="tnum text-right">{t.completed}</Td><Td className="tnum text-right">{t.hours.toFixed(1)}</Td>
                <Td className="tnum text-right">{money(t.revenue)}</Td><Td className="tnum text-right">{t.hours ? money(t.revenue / t.hours) : "—"}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </Panel>
        <Panel>
          <PanelHeader title="Jobs by status" description="All time" />
          <Table>
            <thead><tr><Th>Status</Th><Th className="text-right">Jobs</Th></tr></thead>
            <tbody>{dash?.jobsByStatus.map((s) => <tr key={s.status}><Td>{STATUS_LABEL[s.status]}</Td><Td className="tnum text-right">{s.count}</Td></tr>)}</tbody>
          </Table>
        </Panel>
      </div>
    </div>
  );
}
