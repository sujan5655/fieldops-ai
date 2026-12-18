"use client";
import { MapPin, Star, UserPlus, Wrench } from "lucide-react";
import Link from "next/link";
import { AvailabilityBadge, CATEGORY_ICON } from "@/components/app/badges";
import { Avatar, ButtonLink, Empty, ErrorState, PageHeader, Panel, Skeleton } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useTechniciansQuery } from "@/lib/endpoints";
import { CATEGORY_LABEL, fullName, money, num } from "@/lib/format";

export default function Technicians() {
  const { data, isLoading, error, refetch } = useTechniciansQuery();
  return (
    <div>
      <PageHeader title="Technicians" description="Skills, availability and performance over the last 30 days." actions={<ButtonLink href="/app/team" variant="secondary" icon={<UserPlus className="size-4" />}>Invite technician</ButtonLink>} />
      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {isLoading ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52" />) : null}
        {data?.map((t) => {
          const name = fullName(t.user);
          const s = t.stats;
          return (
            <Link key={t.membershipId} href={`/app/technicians/${t.membershipId}`} className="group">
              <Panel className="h-full p-5 transition-shadow group-hover:shadow-[var(--shadow-pop)]">
                <div className="flex items-start gap-3">
                  <Avatar name={name} color={t.profile?.color} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold group-hover:underline">{name}</p>
                    <p className="flex items-center gap-1 text-[13px] text-muted"><MapPin className="size-3.5" />{t.profile?.serviceArea ?? "No base set"}</p>
                  </div>
                  <AvailabilityBadge value={t.profile?.availability ?? "AVAILABLE"} />
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {t.profile?.skills.length ? t.profile.skills.map((sk) => { const I = CATEGORY_ICON[sk]; return <span key={sk} className="inline-flex items-center gap-1 rounded-md bg-paper px-2 py-1 text-[12px] text-ink-3"><I className="size-3" />{CATEGORY_LABEL[sk]}</span>; }) : <span className="text-[13px] text-faint">No skills on profile</span>}
                </div>
                <dl className="mt-5 grid grid-cols-4 gap-2 border-t border-line pt-4 text-center">
                  <div><dt className="text-[11px] text-muted">Done</dt><dd className="font-wide tnum mt-0.5 font-semibold">{s?.completed ?? 0}</dd></div>
                  <div><dt className="text-[11px] text-muted">Open</dt><dd className="font-wide tnum mt-0.5 font-semibold">{s?.open ?? 0}</dd></div>
                  <div><dt className="text-[11px] text-muted">Hours</dt><dd className="font-wide tnum mt-0.5 font-semibold">{s ? Math.round(s.hours) : 0}</dd></div>
                  <div><dt className="text-[11px] text-muted">Rating</dt><dd className="font-wide tnum mt-0.5 inline-flex items-center gap-0.5 font-semibold">{s?.rating ? <>{s.rating.toFixed(1)}<Star className="size-3 fill-amber text-amber" /></> : "—"}</dd></div>
                </dl>
                <p className="mt-3 text-[12px] text-muted">{money(s?.revenue ?? 0)} billed · {money(num(t.profile?.hourlyRate ?? 0))}/h</p>
              </Panel>
            </Link>
          );
        })}
      </div>
      {data && data.length === 0 ? <Panel><Empty icon={<Wrench className="size-5" />} title="No technicians yet" action={<ButtonLink href="/app/team" variant="primary">Invite your first technician</ButtonLink>}>Invite people with the Technician role and they&apos;ll appear here.</Empty></Panel> : null}
    </div>
  );
}
