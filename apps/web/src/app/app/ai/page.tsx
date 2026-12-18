"use client";
import { ArrowUp, CalendarClock, Phone, Repeat, Sparkles } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiMark, CategoryTag } from "@/components/app/badges";
import { InsightsPanel } from "@/components/app/insights";
import { Badge, Button, ButtonLink, Empty, PageHeader, Panel, Segmented, Skeleton, Table, Td, Th, Textarea, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAnalystMutation, useMaintenanceQuery, useSettingsQuery } from "@/lib/endpoints";
import { d } from "@/lib/format";

type Msg = { role: "user" | "assistant"; content: string; highlights?: { label: string; value: string }[]; source?: string };
const SUGGESTIONS = [
  "How is revenue trending this month?",
  "Who is my best technician this month?",
  "How much money is overdue and who owes it?",
  "Which service line brings the most revenue?",
  "Which parts should I reorder?",
  "Who are my top customers?",
];

export default function AiPage() {
  const params = useSearchParams();
  const [tab, setTab] = useState<"analyst" | "maintenance">(params.get("tab") === "maintenance" ? "maintenance" : "analyst");
  const { data: settings } = useSettingsQuery();
  return (
    <div>
      <PageHeader
        title="AI assistant"
        description={settings ? (settings.ai.enabled ? `Answers are grounded in your live data · model ${settings.ai.engine}` : "Running on the built-in rules engine. Add an LLM key in the API's .env for free-form answers.") : undefined}
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: "analyst", label: "Business analyst" }, { value: "maintenance", label: "Maintenance opportunities" }]} />}
      />
      {tab === "analyst" ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Analyst />
          <InsightsPanel limit={10} />
        </div>
      ) : <Maintenance />}
    </div>
  );
}

function Analyst() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [ask, { isLoading }] = useAnalystMutation();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages, isLoading]);

  async function send(q: string) {
    const question = q.trim();
    if (!question || isLoading) return;
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: question }]);
    setInput("");
    try {
      const r = await ask({ question, history }).unwrap();
      setMessages((m) => [...m, { role: "assistant", content: r.answer, highlights: r.highlights, source: r.source }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: errorMessage(e, "I couldn't reach your data just now. Try again in a moment.") }]);
    }
  }

  return (
    <Panel className="flex min-h-[560px] flex-col overflow-hidden">
      <div className="flex-1 space-y-5 overflow-y-auto p-5 scrollbar-thin">
        {messages.length === 0 ? (
          <div className="py-8">
            <div className="grid size-11 place-items-center rounded-full bg-amber-soft"><Sparkles className="size-5 text-amber-deep" /></div>
            <h2 className="font-wide mt-4 text-xl font-semibold">Ask about your business</h2>
            <p className="mt-1 max-w-md text-sm text-muted">Revenue, jobs, technicians, customers, receivables and stock — answered from today&apos;s numbers.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-line-strong px-3.5 py-1.5 text-[13px] text-ink-3 hover:border-pine hover:bg-pine-soft/40 hover:text-ink">{s}</button>)}
            </div>
          </div>
        ) : null}
        {messages.map((m, i) => (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            {m.role === "user" ? (
              <p className="max-w-[80%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[14px] text-white">{m.content}</p>
            ) : (
              <div className="pop-in max-w-[88%]">
                <div className="mb-1.5"><AiMark source={m.source} /></div>
                <p className="whitespace-pre-line text-[14.5px] leading-relaxed">{m.content}</p>
                {m.highlights?.length ? (
                  <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                    {m.highlights.map((h) => <div key={h.label} className="rounded-lg border border-line px-3 py-2"><dt className="truncate text-[12px] text-muted">{h.label}</dt><dd className="tnum text-[14px] font-semibold">{h.value}</dd></div>)}
                  </dl>
                ) : null}
              </div>
            )}
          </div>
        ))}
        {isLoading ? <div className="flex items-center gap-2 text-sm text-muted"><span className="live-dot size-2 rounded-full bg-amber" />Looking at your numbers…</div> : null}
        <div ref={end} />
      </div>
      <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-panel p-1.5 focus-within:border-pine focus-within:ring-3 focus-within:ring-pine/15">
          <Textarea
            rows={1} value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. Which technician brought in the most revenue last month?"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
            className="min-h-10 resize-none border-0 focus:ring-0" aria-label="Question"
          />
          <Button size="sm" className="size-9 shrink-0 rounded-lg p-0" disabled={!input.trim()} loading={isLoading} aria-label="Ask"><ArrowUp className="size-4" /></Button>
        </div>
      </form>
    </Panel>
  );
}

function Maintenance() {
  const { data, isLoading } = useMaintenanceQuery();
  return (
    <Panel>
      <div className="border-b border-line px-5 py-4 text-[13.5px] text-ink-3">
        Built from your service history: customers due for preventive service based on typical intervals (AC every 6 months, generators quarterly), and sites with repeat breakdowns worth a replacement quote.
      </div>
      <Table>
        <thead><tr><Th>Customer</Th><Th>Service</Th><Th>Signal</Th><Th>Last visit</Th><Th>Recommendation</Th><Th /></tr></thead>
        <tbody>
          {isLoading ? <tr><Td colSpan={6}><Skeleton className="h-40" /></Td></tr> : null}
          {data?.map((m) => (
            <tr key={`${m.customerId}-${m.category}`}>
              <Td><Link href={`/app/customers/${m.customerId}`} className="font-medium hover:underline">{m.customerName}</Link><p className="text-xs text-muted">{m.visits} past visit{m.visits > 1 ? "s" : ""}</p></Td>
              <Td><CategoryTag category={m.category} /></Td>
              <Td>{m.kind === "recurring" ? <Badge tone="rust"><Repeat className="size-3" />Repeat fault</Badge> : m.dueInDays < 0 ? <Badge tone="amber"><CalendarClock className="size-3" />{-m.dueInDays} d overdue</Badge> : <Badge tone="sky"><CalendarClock className="size-3" />Due in {m.dueInDays} d</Badge>}</Td>
              <Td className="whitespace-nowrap text-[13px] text-muted">{d(m.lastServiceAt)}</Td>
              <Td className="max-w-sm text-[13px]">{m.recommendation}</Td>
              <Td className="whitespace-nowrap text-right">
                <a href={`tel:${m.phone.replace(/\s/g, "")}`} className="mr-2 inline-grid size-8 place-items-center rounded-md text-muted hover:bg-paper hover:text-ink" aria-label={`Call ${m.customerName}`}><Phone className="size-4" /></a>
                <ButtonLink size="sm" href={`/app/quotes/new?customerId=${m.customerId}`}>Quote</ButtonLink>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {data && !data.length ? <Empty title="No opportunities right now">They&apos;ll appear as your service history builds up.</Empty> : null}
    </Panel>
  );
}
