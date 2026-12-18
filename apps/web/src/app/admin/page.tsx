"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/app/logo";
import { Badge, Button, ButtonLink, PageHeader, Panel, Select, Skeleton, Spinner, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAdminOrgsQuery, useAdminOverviewQuery, useAdminUpdateOrgMutation } from "@/lib/endpoints";
import { compactMoney, d } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function Admin() {
  const { status, user, signOut } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "anonymous") router.replace("/login?next=/admin");
    else if (status === "authenticated" && !user?.isSuperAdmin) router.replace("/app");
  }, [status, user, router]);
  const ok = status === "authenticated" && user?.isSuperAdmin;
  const { data: o } = useAdminOverviewQuery(undefined, { skip: !ok });
  const { data: orgs, isLoading } = useAdminOrgsQuery(undefined, { skip: !ok });
  const [update] = useAdminUpdateOrgMutation();
  if (!ok) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-ink"><div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5"><Logo light /><div className="flex items-center gap-2"><Badge tone="amber">Platform admin</Badge>{user.memberships.length ? <ButtonLink href="/app" size="sm" variant="ghost" className="text-white/80 hover:bg-white/10">Open workspace</ButtonLink> : null}<Button size="sm" variant="ghost" className="text-white/80 hover:bg-white/10" onClick={async () => { await signOut(); router.replace("/login"); }}>Sign out</Button></div></div></header>
      <main className="mx-auto max-w-6xl px-5 py-8">
        <PageHeader title="Platform overview" description="All tenants on this FieldOps AI deployment." />
        <Panel className="mb-6 grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-5 [&>*]:bg-panel">
          {[["Companies", o?.organizations], ["New (30d)", o?.newOrganizations30d], ["Users", o?.users], ["Jobs (30d)", o?.workOrders30d], ["Payments (30d)", o ? compactMoney(o.gmv30d) : undefined]].map(([l, v]) => (
            <div key={String(l)} className="px-5 py-4"><p className="text-[13px] text-muted">{l}</p><p className="font-wide tnum mt-1 text-xl font-semibold">{v ?? "—"}</p></div>
          ))}
        </Panel>
        <Panel>
          <Table>
            <thead><tr><Th>Company</Th><Th>Owner</Th><Th className="text-right">Users</Th><Th className="text-right">Customers</Th><Th className="text-right">Jobs</Th><Th>Plan</Th><Th>Created</Th><Th>Status</Th></tr></thead>
            <tbody>
              {isLoading ? <tr><Td colSpan={8}><Skeleton className="h-24" /></Td></tr> : null}
              {orgs?.map((org) => (
                <tr key={org.id}>
                  <Td><p className="font-medium">{org.name}</p><p className="text-xs text-muted">/{org.slug}{org.city ? ` · ${org.city}` : ""}</p></Td>
                  <Td className="text-[13px]">{org.owner ? <>{org.owner.firstName} {org.owner.lastName}<p className="text-xs text-muted">{org.owner.email}</p></> : "—"}</Td>
                  <Td className="tnum text-right">{org._count.members}</Td><Td className="tnum text-right">{org._count.customers}</Td><Td className="tnum text-right">{org._count.workOrders}</Td>
                  <Td><Select value={org.plan} className="h-8 w-32 text-[13px]" aria-label="Plan" onChange={(e) => update({ id: org.id, plan: e.target.value }).unwrap().then(() => toast.success("Plan updated")).catch((er) => toast.error(errorMessage(er)))}><option value="starter">Starter</option><option value="growth">Growth</option><option value="enterprise">Enterprise</option></Select></Td>
                  <Td className="text-[13px] text-muted">{d(org.createdAt)}</Td>
                  <Td><Button size="sm" variant={org.isActive ? "secondary" : "primary"} onClick={() => { if (!org.isActive || confirm(`Suspend ${org.name}? Its users lose access until reactivated.`)) void update({ id: org.id, isActive: !org.isActive }).unwrap().then(() => toast.success(org.isActive ? "Suspended" : "Reactivated")); }}>{org.isActive ? "Suspend" : "Reactivate"}</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      </main>
    </div>
  );
}
