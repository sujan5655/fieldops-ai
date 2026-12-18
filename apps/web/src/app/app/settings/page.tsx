"use client";
import { Copy, ExternalLink, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Field, Input, PageHeader, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useSettingsQuery, useUpdateSettingsMutation } from "@/lib/endpoints";
import { can, METHOD_LABEL, ROLE_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function Settings() {
  const { role, user } = useSession();
  const { data, isLoading } = useSettingsQuery();
  const [save, { isLoading: saving }] = useUpdateSettingsMutation();
  const [form, setForm] = useState({ name: "", email: "", phone: "", address: "", city: "", taxRate: "13" });
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => { if (data) setForm({ name: data.name, email: data.email ?? "", phone: data.phone ?? "", address: data.address ?? "", city: data.city ?? "", taxRate: String(Number(data.taxRate)) }); }, [data]);
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const portal = `${origin}/request/${data.slug}`;
  const editable = can.manage(role);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Settings" description={`Signed in as ${user?.email} · ${role ? ROLE_LABEL[role] : ""}`} />
      <Panel>
        <PanelHeader title="Company profile" description="Shown on quotations, invoices and the customer portal." />
        <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault();
          try { await save({ name: form.name, email: form.email || null, phone: form.phone || null, address: form.address || null, city: form.city || null, taxRate: Number(form.taxRate) }).unwrap(); toast.success("Settings saved"); } catch (er) { toast.error(errorMessage(er)); }
        }}>
          <fieldset disabled={!editable} className="contents">
            <Field label="Company name" htmlFor="sn" className="sm:col-span-2"><Input id="sn" value={form.name} onChange={set("name")} /></Field>
            <Field label="Email" htmlFor="se"><Input id="se" type="email" value={form.email} onChange={set("email")} /></Field>
            <Field label="Phone" htmlFor="sp"><Input id="sp" value={form.phone} onChange={set("phone")} /></Field>
            <Field label="Address" htmlFor="sa"><Input id="sa" value={form.address} onChange={set("address")} /></Field>
            <Field label="City" htmlFor="sc"><Input id="sc" value={form.city} onChange={set("city")} /></Field>
            <Field label="VAT rate (%)" htmlFor="st" hint="Nepal standard VAT is 13%. Applies to new quotes and invoices."><Input id="st" type="number" min={0} max={50} step="0.01" value={form.taxRate} onChange={set("taxRate")} /></Field>
            <Field label="Currency" htmlFor="cur"><Input id="cur" value={data.currency} disabled /></Field>
          </fieldset>
          {editable ? <div className="sm:col-span-2"><Button loading={saving}>Save changes</Button></div> : null}
        </form>
      </Panel>

      <Panel>
        <PanelHeader title="Customer request form" description="Share on your website, Google profile, Facebook page or WhatsApp status. Requests land in Service requests." />
        <div className="flex flex-wrap items-center gap-2 p-5">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-paper px-3 py-2.5 text-[13px]">{portal}</code>
          <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard.writeText(portal); toast.success("Link copied"); }}>Copy</Button>
          <a href={portal} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong px-4 text-sm font-medium hover:bg-paper"><ExternalLink className="size-4" />Open</a>
        </div>
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel>
          <PanelHeader title="Online payments" description="Configured in the API's environment." />
          <ul className="divide-y divide-line">
            {(["KHALTI", "ESEWA", "STRIPE"] as const).map((g) => {
              const mode = data.gateways.find((x) => x.gateway === g)?.mode ?? "off";
              return <li key={g} className="flex items-center justify-between px-5 py-3 text-sm"><span>{METHOD_LABEL[g]}</span><Badge tone={mode === "live" ? "pine" : mode === "sandbox" ? "sky" : mode === "demo" ? "amber" : "neutral"}>{mode === "off" ? "not configured" : mode}</Badge></li>;
            })}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="AI engine" />
          <div className="space-y-2 p-5 text-sm">
            <p className="flex items-center gap-2"><Sparkles className="size-4 text-amber-deep" />{data.ai.enabled ? <>Language model: <span className="font-medium">{data.ai.engine}</span></> : "Built-in rules engine"}</p>
            <p className="text-[13px] text-muted">{data.ai.enabled ? "Triage, briefs, summaries, estimates and the analyst use the model, with the rules engine as a fallback." : "Every AI feature works offline with deterministic rules. Set ANTHROPIC_API_KEY (or OPENAI_API_KEY with AI_PROVIDER=openai) on the API to enable free-form answers."}</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
