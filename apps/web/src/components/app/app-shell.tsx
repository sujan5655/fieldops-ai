"use client";
import {
  BarChart3, Bell, Boxes, Building2, CalendarRange, ChevronsUpDown, ClipboardList, CreditCard, FileText, Inbox, LayoutDashboard,
  LogOut, Menu, Plus, Receipt, Search, Settings, Sparkles, UserCog, Users, Wrench, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, cn, Spinner } from "@/components/ui";
import { useDashboardQuery } from "@/lib/endpoints";
import { fullName, ROLE_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/types";
import { Logo, LogoMark } from "./logo";

type NavItem = { href: string; label: string; icon: typeof Inbox; roles?: Role[]; badge?: "requests" };
const ALL: Role[] = ["OWNER", "ADMIN", "DISPATCHER", "TECHNICIAN", "ACCOUNTANT"];
const OPS: Role[] = ["OWNER", "ADMIN", "DISPATCHER"];
const FIN: Role[] = ["OWNER", "ADMIN", "ACCOUNTANT"];

const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [
    { href: "/app", label: "Overview", icon: LayoutDashboard, roles: ALL },
    { href: "/app/ai", label: "AI assistant", icon: Sparkles, roles: ["OWNER", "ADMIN", "DISPATCHER", "ACCOUNTANT"] },
  ] },
  { group: "Operations", items: [
    { href: "/app/requests", label: "Service requests", icon: Inbox, roles: OPS, badge: "requests" },
    { href: "/app/work-orders", label: "Work orders", icon: ClipboardList, roles: ["OWNER", "ADMIN", "DISPATCHER", "TECHNICIAN"] },
    { href: "/app/schedule", label: "Dispatch board", icon: CalendarRange, roles: ["OWNER", "ADMIN", "DISPATCHER", "TECHNICIAN"] },
    { href: "/app/customers", label: "Customers", icon: Users, roles: ["OWNER", "ADMIN", "DISPATCHER", "ACCOUNTANT"] },
    { href: "/app/technicians", label: "Technicians", icon: Wrench, roles: OPS },
  ] },
  { group: "Money", items: [
    { href: "/app/quotes", label: "Quotations", icon: FileText, roles: [...FIN, "DISPATCHER"] },
    { href: "/app/invoices", label: "Invoices", icon: Receipt, roles: [...FIN, "DISPATCHER"] },
    { href: "/app/payments", label: "Payments", icon: CreditCard, roles: FIN },
  ] },
  { group: "Stock", items: [{ href: "/app/inventory", label: "Inventory", icon: Boxes, roles: ALL }] },
  { group: "Company", items: [
    { href: "/app/reports", label: "Reports", icon: BarChart3, roles: FIN },
    { href: "/app/team", label: "Team", icon: UserCog, roles: ["OWNER", "ADMIN"] },
    { href: "/app/settings", label: "Settings", icon: Settings, roles: ALL },
  ] },
];

function useGuard() {
  const s = useSession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (s.status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (s.status === "authenticated" && s.user && s.user.memberships.length === 0) router.replace(s.user.isSuperAdmin ? "/admin" : "/onboarding");
  }, [s.status, s.user, router, pathname]);
  return s;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { role } = useSession();
  const { data } = useDashboardQuery(undefined, { skip: !role || !["OWNER", "ADMIN", "DISPATCHER"].includes(role), pollingInterval: 60000 });
  const newRequests = data?.kpis.newRequests ?? 0;

  return (
    <nav className="flex h-full flex-col gap-5 overflow-y-auto px-3 pb-4 scrollbar-thin" aria-label="Main">
      {NAV.map((g) => {
        const items = g.items.filter((i) => !i.roles || (role && i.roles.includes(role)));
        if (!items.length) return null;
        return (
          <div key={g.group || "main"}>
            {g.group ? <p className="px-3 pb-1.5 text-[11px] font-medium text-white/40">{g.group}</p> : null}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
                const label = role === "TECHNICIAN" && item.href === "/app" ? "My day" : role === "TECHNICIAN" && item.href === "/app/work-orders" ? "My jobs" : item.label;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors",
                        active ? "bg-white/[0.09] text-white font-medium" : "text-white/65 hover:bg-white/[0.05] hover:text-white",
                      )}
                    >
                      {active ? <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-amber" aria-hidden /> : null}
                      <item.icon className="size-[17px] shrink-0" aria-hidden />
                      <span className="truncate">{label}</span>
                      {item.badge === "requests" && newRequests > 0 ? (
                        <span className="ml-auto rounded-full bg-amber px-1.5 text-[11px] font-bold text-ink tnum">{newRequests}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function OrgSwitcher() {
  const { user, org, role, switchOrg } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  if (!org) return null;
  return (
    <div ref={ref} className="relative px-3">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-left hover:bg-white/[0.08]" aria-expanded={open}>
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-pine text-[12px] font-bold text-white">{org.name[0]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">{org.name}</span>
          <span className="block text-[11px] text-white/50">{role ? ROLE_LABEL[role] : ""}</span>
        </span>
        <ChevronsUpDown className="size-4 text-white/40" aria-hidden />
      </button>
      {open ? (
        <div className="pop-in absolute left-3 right-3 top-full z-30 mt-1 rounded-lg border border-line bg-panel p-1 shadow-[var(--shadow-pop)]">
          {user?.memberships.map((m) => (
            <button key={m.id} onClick={() => { switchOrg(m.organization.id); setOpen(false); }} className={cn("flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] hover:bg-paper", m.organization.id === org.id && "bg-paper font-medium")}>
              <Building2 className="size-4 text-muted" /> <span className="truncate">{m.organization.name}</span>
              <span className="ml-auto text-[11px] text-muted">{ROLE_LABEL[m.role]}</span>
            </button>
          ))}
          <Link href="/onboarding" className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] text-pine hover:bg-paper"><Plus className="size-4" /> New company</Link>
        </div>
      ) : null}
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user, role, signOut } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const name = user ? fullName(user) : "";
  const canCreate = role && ["OWNER", "ADMIN", "DISPATCHER"].includes(role);

  return (
    <header className="print:hidden sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur md:px-6">
      <button className="-ml-1 rounded-md p-1.5 text-ink-3 hover:bg-ink/5 lg:hidden" onClick={onMenu} aria-label="Open navigation"><Menu className="size-5" /></button>
      <form
        className="relative max-w-md flex-1"
        onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/app/work-orders?search=${encodeURIComponent(q.trim())}`); }}
        role="search"
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search jobs by number, customer or address"
          className="h-9 w-full rounded-lg border border-line bg-panel pl-9 pr-3 text-[13px] placeholder:text-faint focus:border-pine focus:outline-none focus:ring-3 focus:ring-pine/15"
          aria-label="Search work orders"
        />
      </form>
      <div className="ml-auto flex items-center gap-2">
        {canCreate ? (
          <Link href="/app/work-orders/new" className="hidden h-9 items-center gap-1.5 rounded-lg bg-pine px-3 text-[13px] font-medium text-white hover:bg-pine-dark sm:inline-flex">
            <Plus className="size-4" /> New job
          </Link>
        ) : null}
        <Link href="/app/requests" className="rounded-md p-2 text-ink-3 hover:bg-ink/5" aria-label="Service requests"><Bell className="size-[18px]" /></Link>
        <div ref={ref} className="relative">
          <button onClick={() => setMenu((v) => !v)} className="flex items-center gap-2 rounded-full p-0.5 hover:ring-2 hover:ring-line" aria-label="Account menu" aria-expanded={menu}>
            <Avatar name={name || "?"} size={32} color="var(--color-ink-2)" />
          </button>
          {menu ? (
            <div className="pop-in absolute right-0 top-full z-30 mt-2 w-60 rounded-lg border border-line bg-panel p-1 shadow-[var(--shadow-pop)]">
              <div className="border-b border-line px-3 py-2.5">
                <p className="text-sm font-medium">{name}</p>
                <p className="truncate text-xs text-muted">{user?.email}</p>
              </div>
              {user?.isSuperAdmin ? <Link href="/admin" className="block rounded-md px-3 py-2 text-[13px] hover:bg-paper">Platform admin</Link> : null}
              <Link href="/app/settings" className="block rounded-md px-3 py-2 text-[13px] hover:bg-paper">Settings</Link>
              <button onClick={async () => { await signOut(); router.replace("/login"); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[13px] text-rust hover:bg-rust-soft">
                <LogOut className="size-4" /> Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const s = useGuard();
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  useEffect(() => setDrawer(false), [pathname]);

  if (s.status !== "authenticated" || !s.org) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper">
        <div className="flex flex-col items-center gap-3"><LogoMark size={40} /><Spinner /></div>
      </div>
    );
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-ink">
      <div className="flex h-14 items-center px-5"><Link href="/app"><Logo light /></Link></div>
      <div className="pb-4 pt-1"><OrgSwitcher /></div>
      <Sidebar onNavigate={() => setDrawer(false)} />
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-[248px] print:!pl-0">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block print:!hidden">{sidebar}</aside>
      {drawer ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} />
          <div className="pop-in absolute inset-y-0 left-0 w-[264px]">
            {sidebar}
            <button className="absolute right-3 top-3.5 rounded-md p-1 text-white/70 hover:text-white" onClick={() => setDrawer(false)} aria-label="Close navigation"><X className="size-5" /></button>
          </div>
        </div>
      ) : null}
      <Topbar onMenu={() => setDrawer(true)} />
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
        <Suspense fallback={<div className="grid place-items-center py-24"><Spinner /></div>}>{children}</Suspense>
      </main>
    </div>
  );
}
