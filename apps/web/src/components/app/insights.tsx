"use client";
import { AlertOctagon, AlertTriangle, ArrowUpRight, Lightbulb, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import { Panel, Skeleton, cn } from "@/components/ui";
import { useInsightsQuery } from "@/lib/endpoints";
import type { Insight } from "@/lib/types";

const META: Record<Insight["severity"], { icon: typeof Lightbulb; cls: string; label: string }> = {
  critical: { icon: AlertOctagon, cls: "text-rust", label: "Needs action" },
  warning: { icon: AlertTriangle, cls: "text-amber-deep", label: "Watch" },
  opportunity: { icon: TrendingUp, cls: "text-pine", label: "Opportunity" },
  info: { icon: Lightbulb, cls: "text-sky", label: "Note" },
};

export function InsightsPanel({ limit = 6, className }: { limit?: number; className?: string }) {
  const { data, isLoading } = useInsightsQuery(undefined, { pollingInterval: 120000 });
  return (
    <Panel className={cn("flex flex-col overflow-hidden", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-line bg-amber-soft/50 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-amber-deep" aria-hidden />
          <h2 className="text-[15px] font-semibold">What needs attention</h2>
        </div>
        <Link href="/app/ai" className="text-[12px] font-medium text-amber-deep hover:underline">Ask the analyst</Link>
      </header>
      <ul className="flex-1 divide-y divide-line">
        {isLoading ? Array.from({ length: 4 }, (_, i) => <li key={i} className="px-5 py-4"><Skeleton className="h-4 w-3/4" /><Skeleton className="mt-2 h-3 w-1/2" /></li>) : null}
        {data?.insights.slice(0, limit).map((i) => {
          const m = META[i.severity];
          return (
            <li key={i.id} className="group px-5 py-3.5">
              <div className="flex gap-3">
                <m.icon className={cn("mt-0.5 size-4 shrink-0", m.cls)} aria-label={m.label} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium leading-snug">{i.title}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{i.detail}</p>
                  {i.action ? (
                    <Link href={i.action.href} className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-pine hover:underline">
                      {i.action.label}<ArrowUpRight className="size-3.5" />
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
        {data && data.insights.length === 0 ? <li className="px-5 py-8 text-center text-sm text-muted">All clear. Nothing needs attention right now.</li> : null}
      </ul>
    </Panel>
  );
}
