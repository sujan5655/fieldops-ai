"use client";
import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AiMark } from "@/components/app/badges";
import { CustomerPicker } from "@/components/app/pickers";
import { Button, Field, Input, PageHeader, Panel, Select, Textarea } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useClassifyMutation, useCreateWorkOrderMutation, useTechniciansQuery } from "@/lib/endpoints";
import { CATEGORIES, CATEGORY_LABEL, fullName } from "@/lib/format";
import type { Category, Customer, Priority, RequestAnalysis } from "@/lib/types";

export default function NewWorkOrder() {
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState({ title: "", description: "", category: "GENERAL" as Category, priority: "MEDIUM" as Priority, scheduledStart: "", estimatedHours: "", technicianId: "", address: "" });
  const [analysis, setAnalysis] = useState<RequestAnalysis | null>(null);
  const [classify, { isLoading: thinking }] = useClassifyMutation();
  const [create, { isLoading }] = useCreateWorkOrderMutation();
  const { data: techs } = useTechniciansQuery();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function triage() {
    if (form.title.length < 2 || form.description.length < 3) return toast.error("Add a title and a short description first");
    try {
      const a = await classify({ title: form.title, description: form.description }).unwrap();
      setAnalysis(a);
      setForm((f) => ({ ...f, category: a.category, priority: a.priority, estimatedHours: String(a.estimatedHours) }));
    } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="New job" back={{ href: "/app/work-orders", label: "Work orders" }} description="For calls and walk-ins. Web requests arrive in Service requests." />
      <form
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!customer) return toast.error("Choose a customer");
          try {
            const wo = await create({
              customerId: customer.id, title: form.title, description: form.description, category: form.category, priority: form.priority,
              address: form.address || null,
              scheduledStart: form.scheduledStart ? new Date(form.scheduledStart).toISOString() : null,
              estimatedHours: form.estimatedHours ? Number(form.estimatedHours) : null,
              technicianId: form.technicianId || null,
              checklist: analysis?.checklist,
            }).unwrap();
            toast.success(`${wo.number} created`);
            router.push(`/app/work-orders/${wo.id}`);
          } catch (err) { toast.error(errorMessage(err)); }
        }}
      >
        <div className="space-y-6">
          <Panel className="space-y-4 p-5">
            <Field label="Customer"><CustomerPicker value={customer} onChange={(c) => { setCustomer(c); setForm((f) => ({ ...f, address: c?.address ?? "" })); }} /></Field>
            {customer ? <Field label="Job address" htmlFor="addr" hint="Defaults to the customer's address."><Input id="addr" value={form.address} onChange={set("address")} /></Field> : null}
          </Panel>
          <Panel className="space-y-4 p-5">
            <Field label="What's the problem?" htmlFor="title"><Input id="title" value={form.title} onChange={set("title")} placeholder="e.g. Split AC not cooling" required minLength={3} /></Field>
            <Field label="Details" htmlFor="desc"><Textarea id="desc" rows={5} value={form.description} onChange={set("description")} placeholder="What the customer reported, appliance make/model, access notes…" required minLength={3} /></Field>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-amber-soft/60 px-4 py-3">
              <p className="text-[13px] text-ink-3">Let AI suggest the service type, priority, duration and checklist.</p>
              <Button type="button" variant="amber" size="sm" loading={thinking} icon={<Sparkles className="size-4" />} onClick={triage}>Triage</Button>
            </div>
            {analysis ? (
              <div className="pop-in rounded-lg border border-amber/50 p-4 text-[13px]">
                <div className="mb-2 flex items-center gap-2"><AiMark source={analysis.source} /><span className="text-muted">{Math.round(analysis.confidence * 100)}% confident</span></div>
                <p className="font-medium">{analysis.summary}</p>
                {analysis.safetyNotes.length ? <p className="mt-2 text-rust">{analysis.safetyNotes.join(" ")}</p> : null}
                <p className="mt-2 text-muted">Checklist of {analysis.checklist.length} steps will be added to the job.</p>
              </div>
            ) : null}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel className="space-y-4 p-5">
            <Field label="Service" htmlFor="cat"><Select id="cat" value={form.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select></Field>
            <Field label="Priority" htmlFor="pri"><Select id="pri" value={form.priority} onChange={set("priority")}><option value="LOW">Low</option><option value="MEDIUM">Normal</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></Select></Field>
            <Field label="Estimated hours" htmlFor="hrs"><Input id="hrs" type="number" min={0.25} step={0.25} value={form.estimatedHours} onChange={set("estimatedHours")} /></Field>
          </Panel>
          <Panel className="space-y-4 p-5">
            <Field label="Visit time (optional)" htmlFor="when"><Input id="when" type="datetime-local" value={form.scheduledStart} onChange={set("scheduledStart")} /></Field>
            <Field label="Technician (optional)" htmlFor="tech" hint="You can also use smart assignment on the job page.">
              <Select id="tech" value={form.technicianId} onChange={set("technicianId")}>
                <option value="">Assign later</option>
                {techs?.map((t) => <option key={t.membershipId} value={t.membershipId}>{fullName(t.user)}</option>)}
              </Select>
            </Field>
          </Panel>
          <Button type="submit" size="lg" className="w-full" loading={isLoading}>Create job</Button>
        </div>
      </form>
    </div>
  );
}
