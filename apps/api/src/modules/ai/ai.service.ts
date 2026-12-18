import type { Priority, ServiceCategory } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { haversineKm } from "../../lib/geo";
import { notFound } from "../../lib/http";
import { round2, type LineInput } from "../../lib/money";
import { businessSnapshot } from "../analytics/analytics.service";
import {
  CATEGORY_CHECKLIST, CATEGORY_KEYWORDS, CATEGORY_LABEL, CATEGORY_SKILLS, DURATION_HOURS,
  HIGH_SIGNALS, LOW_SIGNALS, MAINTENANCE_INTERVAL_DAYS, RATE_CARD, URGENT_SIGNALS,
} from "./ai.knowledge";
import { llmEnabled, llmLabel, llmText, withLlmJson, type AiSource } from "./llm";

const DAY = 24 * 60 * 60 * 1000;
const CATEGORIES = Object.keys(CATEGORY_KEYWORDS) as ServiceCategory[];
const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const WEAK_KEYWORDS = new Set(["cooling", "not cooling", "heater", "noise", "light", "fan", "switch", "meter", "heater", "machine", "plant", "service", "check", "repair", "install", "maintenance", "inspection", "block", "wire", "power cut"]);

const npr = (n: number) => `NPR ${Math.round(n).toLocaleString("en-IN")}`;

function matches(text: string, word: string) {
  // Short tokens like "ac" or "tv" need word boundaries; phrases can be substrings.
  if (word.length <= 3) return new RegExp(`(^|[^a-z])${word.replace(/[/]/g, "\\/")}([^a-z]|$)`).test(text);
  return text.includes(word);
}

// ─────────────────────────────────────────────────────────────
// 1. AI Service Assistant — classify incoming requests
// ─────────────────────────────────────────────────────────────

export interface RequestAnalysis {
  category: ServiceCategory;
  categoryLabel: string;
  priority: Priority;
  confidence: number;
  summary: string;
  suggestedSkills: string[];
  estimatedHours: number;
  checklist: string[];
  signals: string[];
  questionsForCustomer: string[];
  safetyNotes: string[];
  source?: AiSource;
  model?: string;
  analyzedAt?: string;
}

export function classifyByRules(title: string, description: string): RequestAnalysis {
  const text = ` ${title} ${description} `.toLowerCase();
  const scores = CATEGORIES.map((category) => {
    const hits = CATEGORY_KEYWORDS[category].filter((k) => matches(text, k));
    // Generic words ("light", "fan", "service") are weak evidence; equipment nouns are strong.
    const score = hits.reduce((sum, k) => sum + (WEAK_KEYWORDS.has(k) ? 0.4 : 1), 0);
    return { category, hits, score: score * (category === "GENERAL" ? 0.4 : 1) };
  }).sort((a, b) => b.score - a.score);

  const best = scores[0].score > 0 ? scores[0] : { category: "GENERAL" as ServiceCategory, hits: [], score: 0 };
  const runnerUp = scores[1]?.score ?? 0;

  const urgent = URGENT_SIGNALS.filter((s) => text.includes(s));
  const high = HIGH_SIGNALS.filter((s) => text.includes(s));
  const low = LOW_SIGNALS.filter((s) => text.includes(s));
  const priority: Priority = urgent.length ? "URGENT" : high.length ? "HIGH" : low.length ? "LOW" : "MEDIUM";

  const confidence = best.score === 0 ? 0.35 : Math.min(0.96, 0.55 + (best.score - runnerUp) * 0.12 + best.score * 0.04);
  const firstSentence = description.split(/(?<=[.!?])\s/)[0]?.trim() || title;

  const questions: Record<ServiceCategory, string[]> = {
    HVAC: ["What is the AC brand, capacity (ton) and age?", "Is any error code showing on the indoor unit?"],
    ELECTRICAL: ["Is power off in the whole building or one circuit?", "Does the MCB trip again after resetting?"],
    PLUMBING: ["Is the main water valve accessible?", "Is the leak continuous or only when the tap is used?"],
    APPLIANCE: ["What is the appliance brand and model number?", "Is it still under manufacturer warranty?"],
    EQUIPMENT: ["Is the equipment currently stopped or running degraded?", "When was the last preventive service?"],
    GENERAL: ["Can you share a photo of the problem area?", "What time windows suit you for a visit?"],
  };

  const safety: string[] = [];
  if (urgent.some((s) => ["spark", "smoke", "burning", "fire", "shock", "exposed wire", "electrocut"].includes(s))) {
    safety.push("Advise customer to switch off the main supply and keep clear until the technician arrives.");
  }
  if (urgent.includes("gas smell")) safety.push("Ask customer to ventilate the area and avoid switches or flames.");
  if (urgent.some((s) => ["flood", "flooding", "burst"].includes(s))) safety.push("Ask customer to close the main water valve.");

  return {
    category: best.category,
    categoryLabel: CATEGORY_LABEL[best.category],
    priority,
    confidence: round2(confidence),
    summary: `${CATEGORY_LABEL[best.category]}: ${firstSentence.length > 160 ? `${firstSentence.slice(0, 157)}…` : firstSentence}`,
    suggestedSkills: CATEGORY_SKILLS[best.category],
    estimatedHours: DURATION_HOURS[best.category] + (priority === "URGENT" ? 0.5 : 0),
    checklist: CATEGORY_CHECKLIST[best.category],
    signals: [...new Set([...best.hits, ...urgent, ...high])].slice(0, 8),
    questionsForCustomer: questions[best.category],
    safetyNotes: safety,
  };
}

export async function analyzeRequest(input: { title: string; description: string }): Promise<RequestAnalysis> {
  const { data, source } = await withLlmJson<RequestAnalysis>(
    `You triage field-service requests for a company in Nepal doing HVAC, electrical, plumbing, appliance and equipment work.
Return JSON with keys: category (one of ${CATEGORIES.join(", ")}), priority (LOW|MEDIUM|HIGH|URGENT),
confidence (0-1), summary (one sentence for a dispatcher), suggestedSkills (string[]), estimatedHours (number),
checklist (5-7 short technician steps), signals (key phrases), questionsForCustomer (max 3), safetyNotes (string[], empty if none).`,
    `Title: ${input.title}\nDescription: ${input.description}`,
    () => classifyByRules(input.title, input.description),
    (llm, base) => {
      const l = llm as Partial<RequestAnalysis>;
      const category = CATEGORIES.includes(l.category as ServiceCategory) ? (l.category as ServiceCategory) : base.category;
      return {
        ...base,
        ...l,
        category,
        categoryLabel: CATEGORY_LABEL[category],
        priority: PRIORITIES.includes(l.priority as Priority) ? (l.priority as Priority) : base.priority,
        confidence: typeof l.confidence === "number" ? round2(Math.min(1, Math.max(0, l.confidence))) : base.confidence,
      };
    },
  );
  return { ...data, source, model: llmLabel(), analyzedAt: new Date().toISOString() };
}

// ─────────────────────────────────────────────────────────────
// 2. Smart Job Assignment
// ─────────────────────────────────────────────────────────────

export async function recommendTechnicians(
  organizationId: string,
  input: { category: ServiceCategory; scheduledStart?: Date | null; latitude?: number | null; longitude?: number | null; excludeWorkOrderId?: string },
) {
  const day = input.scheduledStart ?? new Date();
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const dayEnd = new Date(dayStart.getTime() + DAY);
  const since90 = new Date(Date.now() - 90 * DAY);

  const techs = await prisma.membership.findMany({
    where: { organizationId, role: "TECHNICIAN", isActive: true },
    include: {
      user: { select: { firstName: true, lastName: true } },
      technicianProfile: true,
      assignedWorkOrders: {
        where: {
          id: input.excludeWorkOrderId ? { not: input.excludeWorkOrderId } : undefined,
          OR: [
            { scheduledStart: { gte: dayStart, lt: dayEnd }, status: { notIn: ["CANCELLED"] } },
            { completedAt: { gte: since90 } },
          ],
        },
        select: { scheduledStart: true, scheduledEnd: true, completedAt: true, category: true, customerRating: true, status: true },
      },
    },
  });

  const results = techs.map((t) => {
    const p = t.technicianProfile;
    const reasons: string[] = [];
    let score = 0;

    const skills = p?.skills ?? [];
    if (skills.includes(input.category)) { score += 35; reasons.push(`Skilled in ${CATEGORY_LABEL[input.category].toLowerCase()}`); }
    else if (skills.includes("GENERAL")) { score += 12; reasons.push("General maintenance skills"); }
    else reasons.push("No matching skill on profile");

    const availability = p?.availability ?? "AVAILABLE";
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const futureDay = dayStart.getTime() > today.getTime();
    // Being on a job right now only matters for same-day dispatch; leave matters always.
    const unavailable = availability === "ON_LEAVE" || (availability === "OFF_DUTY" && !futureDay);
    if (availability === "AVAILABLE" || (futureDay && availability !== "ON_LEAVE")) { score += 20; reasons.push(futureDay ? "Working that day" : "Available now"); }
    else if (availability === "ON_JOB") { score += 10; reasons.push("Currently on another job"); }
    else reasons.push(availability === "ON_LEAVE" ? "On leave" : "Off duty today");

    const jobsThatDay = t.assignedWorkOrders.filter((w) => w.scheduledStart && w.scheduledStart >= dayStart && w.scheduledStart < dayEnd);
    score += Math.max(0, 20 - jobsThatDay.length * 5);
    reasons.push(jobsThatDay.length ? `${jobsThatDay.length} job${jobsThatDay.length > 1 ? "s" : ""} already that day` : "Free calendar that day");

    let conflict = false;
    if (input.scheduledStart) {
      const start = input.scheduledStart.getTime();
      conflict = jobsThatDay.some((w) => {
        const s = w.scheduledStart!.getTime();
        const e = w.scheduledEnd?.getTime() ?? s + 2 * 3600000;
        return start >= s && start < e;
      });
      if (conflict) { score -= 25; reasons.push("Overlaps an existing booking"); }
    }

    let distanceKm: number | null = null;
    if (p?.baseLatitude != null && p.baseLongitude != null && input.latitude != null && input.longitude != null) {
      distanceKm = round2(haversineKm(p.baseLatitude, p.baseLongitude, input.latitude, input.longitude));
      score += Math.round(20 * Math.max(0, 1 - distanceKm / 15));
      reasons.push(`${distanceKm.toFixed(1)} km from base`);
    } else {
      score += 8;
    }

    const experience = t.assignedWorkOrders.filter((w) => w.completedAt && w.category === input.category).length;
    score += Math.min(10, experience * 2);
    if (experience) reasons.push(`${experience} similar job${experience > 1 ? "s" : ""} in 90 days`);

    const ratings = t.assignedWorkOrders.map((w) => w.customerRating).filter((r): r is number => r != null);
    const rating = ratings.length ? round2(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null;
    if (rating && rating >= 4.5) { score += 5; reasons.push(`Rated ${rating.toFixed(1)}★ by customers`); }

    if (unavailable) score = Math.min(score, 15);

    return {
      membershipId: t.id,
      name: `${t.user.firstName} ${t.user.lastName}`,
      color: p?.color ?? "#1E6B52",
      skills,
      availability,
      jobsThatDay: jobsThatDay.length,
      distanceKm,
      rating,
      conflict,
      score: Math.max(0, Math.min(100, Math.round(score))),
      reasons,
    };
  });

  return results.sort((a, b) => b.score - a.score);
}

// ─────────────────────────────────────────────────────────────
// 3. AI Work Order Assistant — instructions & summaries
// ─────────────────────────────────────────────────────────────

async function loadWorkOrder(organizationId: string, workOrderId: string) {
  const wo = await prisma.workOrder.findFirst({
    where: { id: workOrderId, organizationId },
    include: {
      customer: true,
      checklist: { orderBy: { position: "asc" } },
      notes: { orderBy: { createdAt: "asc" } },
      timeEntries: true,
      materials: { include: { inventoryItem: { select: { name: true, unit: true } } } },
      serviceRequest: { select: { aiAnalysis: true, description: true } },
      technician: { include: { user: { select: { firstName: true } } } },
    },
  });
  if (!wo) throw notFound("Work order");
  return wo;
}

export async function generateInstructions(organizationId: string, workOrderId: string) {
  const wo = await loadWorkOrder(organizationId, workOrderId);
  const history = await prisma.workOrder.findMany({
    where: { organizationId, customerId: wo.customerId, id: { not: wo.id }, completedAt: { not: null } },
    orderBy: { completedAt: "desc" },
    take: 3,
    select: { number: true, title: true, completedAt: true, resolution: true, category: true },
  });

  const rules = () => {
    const lines: string[] = [];
    lines.push(`Job: ${wo.title} (${CATEGORY_LABEL[wo.category]}, ${wo.priority.toLowerCase()} priority)`);
    lines.push(`Site: ${wo.customer.name}, ${wo.address}. Contact ${wo.customer.phone} before arriving.`);
    lines.push("");
    lines.push(`Reported problem: ${wo.description}`);
    if (wo.customer.notes) lines.push(`Customer notes: ${wo.customer.notes}`);
    if (history.length) {
      lines.push("");
      lines.push("Previous visits:");
      for (const h of history) {
        lines.push(`• ${h.number} on ${h.completedAt!.toISOString().slice(0, 10)}: ${h.title}${h.resolution ? ` — ${h.resolution}` : ""}`);
      }
    }
    lines.push("");
    lines.push("Bring: standard toolkit, multimeter, PPE" + (wo.category === "HVAC" ? ", gauge manifold and R32 cylinder" : wo.category === "PLUMBING" ? ", pipe wrench and sealant" : "") + ".");
    lines.push("Take before and after photos, log your hours and every part used, then mark the job complete for customer sign-off.");
    return { instructions: lines.join("\n"), checklist: CATEGORY_CHECKLIST[wo.category] };
  };

  const { data, source } = await withLlmJson(
    "You are a senior field-service coordinator writing a clear, practical brief for a technician in Nepal. Keep it under 180 words. Return JSON with keys instructions (string, plain text with line breaks) and checklist (5-7 short steps).",
    JSON.stringify({
      title: wo.title, category: wo.category, priority: wo.priority, description: wo.description,
      customer: { name: wo.customer.name, address: wo.address, phone: wo.customer.phone, notes: wo.customer.notes },
      previousVisits: history,
    }),
    rules,
  );

  await prisma.workOrder.update({ where: { id: wo.id }, data: { instructions: data.instructions } });

  if (wo.checklist.length === 0 && Array.isArray(data.checklist)) {
    await prisma.checklistItem.createMany({
      data: data.checklist.slice(0, 10).map((label: string, position: number) => ({ workOrderId: wo.id, label: String(label), position })),
    });
  }
  return { ...data, source };
}

export async function summarizeWorkOrder(organizationId: string, workOrderId: string) {
  const wo = await loadWorkOrder(organizationId, workOrderId);
  const minutes = wo.timeEntries.reduce((s, t) => s + (t.minutes ?? 0), 0);
  const done = wo.checklist.filter((c) => c.isDone).map((c) => c.label);

  const rules = () => {
    const parts: string[] = [];
    parts.push(`${wo.technician ? wo.technician.user.firstName : "Our technician"} attended ${wo.customer.name} for "${wo.title}".`);
    if (done.length) parts.push(`Completed: ${done.slice(0, 4).join("; ").toLowerCase()}.`);
    if (wo.materials.length) parts.push(`Parts used: ${wo.materials.map((m) => `${Number(m.quantity)} ${m.inventoryItem.unit} ${m.inventoryItem.name}`).join(", ")}.`);
    if (wo.resolution) parts.push(`Outcome: ${wo.resolution}`);
    if (minutes >= 6) parts.push(`Time on site: ${(minutes / 60).toFixed(1)} h.`);
    const lastNote = wo.notes.filter((n) => !n.isInternal).at(-1);
    if (lastNote) parts.push(`Technician note: ${lastNote.body}`);
    return { summary: parts.join(" ") };
  };

  const { data, source } = await withLlmJson(
    "Write a short, friendly job completion summary (3-4 sentences) for the customer and the invoice. Return JSON {\"summary\": string}.",
    JSON.stringify({
      title: wo.title, description: wo.description, resolution: wo.resolution,
      checklistDone: done, materials: wo.materials.map((m) => ({ name: m.inventoryItem.name, qty: Number(m.quantity) })),
      hours: round2(minutes / 60), publicNotes: wo.notes.filter((n) => !n.isInternal).map((n) => n.body),
    }),
    rules,
  );

  await prisma.workOrder.update({ where: { id: wo.id }, data: { aiSummary: data.summary } });
  return { ...data, source };
}

// ─────────────────────────────────────────────────────────────
// 4. AI Quotation Assistant
// ─────────────────────────────────────────────────────────────

export async function estimateQuote(
  organizationId: string,
  input: { category: ServiceCategory; description: string; priority?: Priority; hourlyRate?: number },
) {
  const since = new Date(Date.now() - 365 * DAY);
  const history = await prisma.invoiceItem.findMany({
    where: {
      invoice: { organizationId, status: { notIn: ["VOID", "DRAFT"] }, issueDate: { gte: since }, workOrder: { category: input.category } },
    },
    select: { kind: true, description: true, quantity: true, unitPrice: true, invoiceId: true },
  });

  const invoiceCount = new Set(history.map((h) => h.invoiceId)).size;
  const rate = input.hourlyRate ?? 900;
  const lines: LineInput[] = [];
  let basis: string;

  if (invoiceCount >= 3) {
    const labour = history.filter((h) => h.kind === "LABOR");
    const avgHours = labour.length ? labour.reduce((s, l) => s + Number(l.quantity), 0) / labour.length : RATE_CARD[input.category].labourHours;
    const avgRate = labour.length ? labour.reduce((s, l) => s + Number(l.unitPrice), 0) / labour.length : rate;
    const service = history.filter((h) => h.kind === "SERVICE");
    const avgVisit = service.length ? service.reduce((s, l) => s + Number(l.unitPrice), 0) / service.length : RATE_CARD[input.category].visit;

    lines.push({ kind: "SERVICE", description: "Site visit & diagnosis", quantity: 1, unitPrice: Math.round(avgVisit / 50) * 50 });
    lines.push({ kind: "LABOR", description: "Technician labour", quantity: round2(Math.max(1, Math.round(avgHours * 2) / 2)), unitPrice: Math.round(avgRate / 50) * 50 });

    const parts = new Map<string, { count: number; total: number }>();
    for (const h of history.filter((x) => x.kind === "PART")) {
      const e = parts.get(h.description) ?? { count: 0, total: 0 };
      e.count += 1; e.total += Number(h.unitPrice);
      parts.set(h.description, e);
    }
    const text = input.description.toLowerCase();
    const ranked = [...parts.entries()]
      .map(([description, e]) => ({ description, freq: e.count / invoiceCount, price: e.total / e.count, mentioned: description.toLowerCase().split(/\W+/).some((w) => w.length > 3 && text.includes(w)) }))
      .filter((p) => p.mentioned || p.freq >= 0.3)
      .sort((a, b) => Number(b.mentioned) - Number(a.mentioned) || b.freq - a.freq)
      .slice(0, 3);
    for (const p of ranked) lines.push({ kind: "PART", description: p.description, quantity: 1, unitPrice: Math.round(p.price) });
    basis = `Based on ${invoiceCount} ${CATEGORY_LABEL[input.category].toLowerCase()} invoices from the last 12 months.`;
  } else {
    const card = RATE_CARD[input.category];
    lines.push({ kind: "SERVICE", description: "Site visit & diagnosis", quantity: 1, unitPrice: card.visit });
    lines.push({ kind: "LABOR", description: "Technician labour", quantity: card.labourHours, unitPrice: rate });
    for (const part of card.parts) lines.push({ kind: "PART", description: part.description, quantity: 1, unitPrice: part.price });
    basis = "Based on the standard rate card (not enough job history yet).";
  }

  if (input.priority === "URGENT") lines.push({ kind: "SERVICE", description: "Emergency call-out surcharge", quantity: 1, unitPrice: 750 });

  const total = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const low = round2(total * 0.85), high = round2(total * 1.2);

  let note = `${basis} Expected range before VAT: ${npr(low)} – ${npr(high)}. Final parts depend on on-site diagnosis.`;
  let source: AiSource = "rules";
  if (llmEnabled()) {
    try {
      note = (await llmText(
        "You help a Nepali field-service company explain a quotation to a customer in 2 sentences. Plain text only.",
        JSON.stringify({ description: input.description, lines, basis, range: [low, high] }),
        200,
      )).trim();
      source = "llm";
    } catch { /* keep rules note */ }
  }

  return { lines, range: { low, high }, basis, notes: note, source };
}

// ─────────────────────────────────────────────────────────────
// 5. AI Business Analyst
// ─────────────────────────────────────────────────────────────

type Snapshot = Awaited<ReturnType<typeof businessSnapshot>>;

function answerByRules(question: string, s: Snapshot) {
  const q = question.toLowerCase();
  const k = s.kpis;
  const highlights: { label: string; value: string }[] = [];
  let answer: string;

  if (/(technician|tech|staff|who.*(best|top)|perform)/.test(q)) {
    const top = s.technicians.slice(0, 3);
    answer = top.length
      ? `${top[0].name} leads the last 30 days with ${top[0].completed} completed jobs and ${npr(top[0].revenue)} billed${top[0].rating ? ` (avg rating ${top[0].rating}★)` : ""}.` +
        (top[1] ? ` ${top[1].name} follows with ${top[1].completed} jobs.` : "") +
        ` ${(() => { const busy = s.technicians.filter((t) => t.open >= 8).map((t) => t.name.split(" ")[0]); return busy.length ? `${busy.join(", ")} ${busy.length > 1 ? "are" : "is"} carrying 8+ open jobs, so consider rebalancing.` : "Workload is evenly spread across the team."; })()}`
      : "No technicians have completed jobs in the last 30 days.";
    top.forEach((t) => highlights.push({ label: t.name, value: `${t.completed} jobs · ${npr(t.revenue)}` }));
  } else if (/(overdue|outstanding|owe|unpaid|receivable|collect)/.test(q)) {
    answer = `You have ${npr(k.outstanding)} outstanding across open invoices, of which ${npr(k.overdueAmount)} is overdue on ${k.overdueCount} invoice${k.overdueCount === 1 ? "" : "s"}. Prioritise follow-up on the overdue ones and share Khalti or eSewa payment links to speed up collection.`;
    highlights.push({ label: "Outstanding", value: npr(k.outstanding) }, { label: "Overdue", value: npr(k.overdueAmount) });
  } else if (/(customer|client)/.test(q)) {
    const c = s.topCustomers;
    answer = c.length
      ? `Your top customer over the last 90 days is ${c[0].name} with ${npr(c[0].revenue)} invoiced. The top ${c.length} customers together account for ${npr(c.reduce((a, b) => a + b.revenue, 0))}.`
      : "No invoiced customers in the last 90 days yet.";
    c.forEach((x) => highlights.push({ label: x.name, value: npr(x.revenue) }));
  } else if (/(stock|inventory|part|material)/.test(q)) {
    answer = s.lowStockItems.length
      ? `${s.lowStockItems.length} item${s.lowStockItems.length > 1 ? "s are" : " is"} at or below reorder level: ${s.lowStockItems.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(", ")}. Reorder these before the next week's jobs.`
      : "All inventory items are above their reorder levels.";
    s.lowStockItems.forEach((i) => highlights.push({ label: i.name, value: `${i.quantity} ${i.unit}` }));
  } else if (/(category|service|which.*(profitable|best)|demand)/.test(q)) {
    const c = s.categoryPerformance90d;
    answer = c.length
      ? `${CATEGORY_LABEL[c[0].category as ServiceCategory] ?? c[0].category} is your strongest line over 90 days with ${npr(c[0].revenue)} from ${c[0].jobs} jobs.` +
        (c.at(-1) && c.length > 1 ? ` ${CATEGORY_LABEL[c.at(-1)!.category as ServiceCategory] ?? c.at(-1)!.category} is the smallest at ${npr(c.at(-1)!.revenue)}.` : "")
      : "Not enough job history to compare service categories yet.";
    c.forEach((x) => highlights.push({ label: CATEGORY_LABEL[x.category as ServiceCategory] ?? x.category, value: `${x.jobs} jobs · ${npr(x.revenue)}` }));
  } else if (/(job|work order|completion|backlog|open)/.test(q)) {
    answer = `There are ${k.openWorkOrders} open work orders and ${k.jobsToday} scheduled today. ${k.completed30} jobs were completed in the last 30 days, with an average time on job of ${k.avgCompletionHours} h and request-to-completion turnaround of ${k.avgTurnaroundHours} h.`;
    highlights.push({ label: "Open", value: String(k.openWorkOrders) }, { label: "Completed (30d)", value: String(k.completed30) });
  } else {
    const change = k.revenueLastMonth ? ((k.revenueThisMonth - k.revenueLastMonth) / k.revenueLastMonth) * 100 : 0;
    const best = [...s.revenueSeries].sort((a, b) => b.revenue - a.revenue)[0];
    answer = `Collected revenue this month is ${npr(k.revenueThisMonth)} versus ${npr(k.revenueLastMonth)} last month (${change >= 0 ? "+" : ""}${change.toFixed(1)}%). Your best month in the last six was ${best?.label} at ${npr(best?.revenue ?? 0)}. ${npr(k.outstanding)} is still outstanding on open invoices.`;
    highlights.push({ label: "This month", value: npr(k.revenueThisMonth) }, { label: "Last month", value: npr(k.revenueLastMonth) });
  }
  return { answer, highlights };
}

export async function askAnalyst(organizationId: string, question: string, history: { role: "user" | "assistant"; content: string }[] = []) {
  const snapshot = await businessSnapshot(organizationId);
  const rules = answerByRules(question, snapshot);
  if (!llmEnabled()) return { ...rules, source: "rules" as AiSource, model: "rules" };

  try {
    const convo = history.slice(-6).map((m) => `${m.role === "user" ? "Owner" : "Analyst"}: ${m.content}`).join("\n");
    const text = await llmText(
      "You are the business analyst inside FieldOps AI, a field-service platform used by a company in Nepal. Answer using ONLY the metrics JSON provided. Amounts are NPR. Be specific with numbers, 2-5 sentences, and end with one practical recommendation when useful. If the data cannot answer the question, say what is missing.",
      `Metrics:\n${JSON.stringify(snapshot)}\n\n${convo ? `Conversation so far:\n${convo}\n\n` : ""}Question: ${question}`,
      600,
    );
    return { answer: text.trim(), highlights: rules.highlights, source: "llm" as AiSource, model: llmLabel() };
  } catch (error) {
    console.warn("[ai] analyst LLM failed:", (error as Error).message);
    return { ...rules, source: "rules" as AiSource, model: "rules" };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. Predictive maintenance & operational insights
// ─────────────────────────────────────────────────────────────

export async function predictiveMaintenance(organizationId: string) {
  const completed = await prisma.workOrder.findMany({
    where: { organizationId, completedAt: { not: null }, status: { in: ["COMPLETED", "APPROVED"] } },
    select: { customerId: true, category: true, completedAt: true, customer: { select: { id: true, name: true, phone: true, type: true } } },
    orderBy: { completedAt: "desc" },
  });
  const openByCustomer = await prisma.workOrder.findMany({
    where: { organizationId, status: { in: ["PENDING", "SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD"] } },
    select: { customerId: true, category: true },
  });
  const open = new Set(openByCustomer.map((o) => `${o.customerId}:${o.category}`));

  const groups = new Map<string, typeof completed>();
  for (const w of completed) {
    if (w.category === "GENERAL") continue;
    const key = `${w.customerId}:${w.category}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(w);
  }

  const now = Date.now();
  const out: {
    customerId: string; customerName: string; phone: string; category: ServiceCategory; kind: "due" | "recurring";
    lastServiceAt: Date; dueInDays: number; visits: number; confidence: number; recommendation: string;
  }[] = [];

  for (const [key, jobs] of groups) {
    if (open.has(key)) continue;
    const last = jobs[0];
    const interval = MAINTENANCE_INTERVAL_DAYS[last.category];
    const since = Math.floor((now - last.completedAt!.getTime()) / DAY);
    const recent = jobs.filter((j) => now - j.completedAt!.getTime() < 90 * DAY).length;
    const veryRecent = jobs.filter((j) => now - j.completedAt!.getTime() < 45 * DAY).length;

    if (recent >= 3 || veryRecent >= 2) {
      out.push({
        customerId: last.customerId, customerName: last.customer.name, phone: last.customer.phone, category: last.category, kind: "recurring",
        lastServiceAt: last.completedAt!, dueInDays: 0, visits: jobs.length, confidence: Math.min(0.95, 0.6 + recent * 0.1),
        recommendation: `${recent} ${CATEGORY_LABEL[last.category].toLowerCase()} call-outs in 90 days. Offer a full inspection or replacement quote instead of another repair.`,
      });
    } else if (since >= interval * 0.85) {
      const dueIn = interval - since;
      out.push({
        customerId: last.customerId, customerName: last.customer.name, phone: last.customer.phone, category: last.category, kind: "due",
        lastServiceAt: last.completedAt!, dueInDays: dueIn, visits: jobs.length,
        confidence: round2(Math.min(0.9, 0.5 + jobs.length * 0.08 + (last.customer.type === "COMMERCIAL" ? 0.1 : 0))),
        recommendation: dueIn < 0
          ? `Preventive ${CATEGORY_LABEL[last.category].toLowerCase()} service is ${-dueIn} days overdue. Call to book a maintenance visit.`
          : `Preventive ${CATEGORY_LABEL[last.category].toLowerCase()} service due in ${dueIn} days. Offer a slot now.`,
      });
    }
  }
  return out.sort((a, b) => (a.kind === b.kind ? a.dueInDays - b.dueInDays : a.kind === "recurring" ? -1 : 1)).slice(0, 40);
}

export interface Insight {
  id: string;
  severity: "critical" | "warning" | "opportunity" | "info";
  title: string;
  detail: string;
  action?: { label: string; href: string };
}

export async function operationalInsights(organizationId: string) {
  const s = await businessSnapshot(organizationId);
  const k = s.kpis;
  const insights: Insight[] = [];
  const now = Date.now();

  const [unassignedUrgent, staleRequests, recent30, prior30, maintenance] = await Promise.all([
    prisma.workOrder.count({ where: { organizationId, technicianId: null, priority: { in: ["HIGH", "URGENT"] }, status: { in: ["PENDING", "SCHEDULED"] } } }),
    prisma.serviceRequest.count({ where: { organizationId, status: "NEW", createdAt: { lt: new Date(now - 2 * 3600000) } } }),
    prisma.workOrder.groupBy({ by: ["category"], where: { organizationId, createdAt: { gte: new Date(now - 30 * DAY) } }, _count: true }),
    prisma.workOrder.groupBy({ by: ["category"], where: { organizationId, createdAt: { gte: new Date(now - 60 * DAY), lt: new Date(now - 30 * DAY) } }, _count: true }),
    predictiveMaintenance(organizationId),
  ]);

  if (unassignedUrgent) insights.push({ id: "unassigned-urgent", severity: "critical", title: `${unassignedUrgent} high-priority job${unassignedUrgent > 1 ? "s have" : " has"} no technician`, detail: "Use smart assignment to dispatch the best available technician before the customer chases.", action: { label: "Open work orders", href: "/app/work-orders?unassigned=1" } });
  if (staleRequests) insights.push({ id: "stale-requests", severity: "warning", title: `${staleRequests} service request${staleRequests > 1 ? "s" : ""} waiting over 2 hours`, detail: "Fast first response is the strongest driver of conversion for repair jobs.", action: { label: "Review requests", href: "/app/requests" } });
  if (k.overdueCount) insights.push({ id: "overdue", severity: "warning", title: `NPR ${Math.round(k.overdueAmount).toLocaleString("en-IN")} overdue on ${k.overdueCount} invoice${k.overdueCount > 1 ? "s" : ""}`, detail: "Send customers a payment link — Khalti and eSewa payments settle the same day.", action: { label: "View invoices", href: "/app/invoices?status=OVERDUE" } });
  if (k.lowStock) insights.push({ id: "low-stock", severity: "warning", title: `${k.lowStock} inventory item${k.lowStock > 1 ? "s" : ""} below reorder level`, detail: s.lowStockItems.slice(0, 3).map((i) => i.name).join(", ") + (k.lowStock > 3 ? " and more." : "."), action: { label: "Open inventory", href: "/app/inventory?low=1" } });

  const avgOpen = s.technicians.reduce((a, t) => a + t.open, 0) / Math.max(1, s.technicians.length);
  const overloaded = s.technicians.filter((t) => t.open >= Math.max(6, avgOpen * 1.4));
  const idle = s.technicians.filter((t) => t.open <= avgOpen * 0.6 && t.availability === "AVAILABLE");
  if (overloaded.length) insights.push({ id: "overload", severity: "info", title: `${overloaded.map((t) => t.name.split(" ")[0]).join(", ")} ${overloaded.length > 1 ? "are" : "is"} carrying a heavy load`, detail: idle.length ? `${idle.map((t) => t.name.split(" ")[0]).join(", ")} ${idle.length > 1 ? "have" : "has"} capacity. Rebalancing would shorten wait times.` : "Consider scheduling overtime or pausing low-priority work.", action: { label: "Open schedule", href: "/app/schedule" } });

  const prior = new Map(prior30.map((p) => [p.category, p._count]));
  const surge = recent30
    .map((r) => ({ category: r.category, now: r._count, before: prior.get(r.category) ?? 0 }))
    .filter((r) => r.now >= 8 && r.before > 0 && r.now / r.before >= 1.4)
    .sort((a, b) => b.now / b.before - a.now / a.before)[0];
  if (surge) {
    insights.push({ id: `surge-${surge.category}`, severity: "opportunity", title: `${CATEGORY_LABEL[surge.category]} demand up ${Math.round((surge.now / surge.before - 1) * 100)}%`, detail: `${surge.now} jobs in the last 30 days vs ${surge.before} the month before. Stock up on common parts and consider a seasonal service package.` });
  }

  if (k.revenueLastMonth > 0) {
    const day = new Date().getDate();
    const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    const projected = (k.revenueThisMonth / day) * daysInMonth;
    const delta = ((projected - k.revenueLastMonth) / k.revenueLastMonth) * 100;
    insights.push({ id: "pace", severity: delta >= -10 ? "info" : "warning", title: `On pace for NPR ${Math.round(projected).toLocaleString("en-IN")} this month`, detail: `${delta >= 0 ? "Up" : "Down"} ${Math.abs(delta).toFixed(0)}% against last month's collections at the current rate.` });
  }

  const due = maintenance.filter((m) => m.kind === "due" && m.dueInDays <= 14);
  const recurring = maintenance.filter((m) => m.kind === "recurring");
  if (due.length) insights.push({ id: "maintenance-due", severity: "opportunity", title: `${due.length} customer${due.length > 1 ? "s are" : " is"} due for preventive maintenance`, detail: `Booking these proactively could add roughly NPR ${(due.length * 2500).toLocaleString("en-IN")} in recurring work.`, action: { label: "See opportunities", href: "/app/ai?tab=maintenance" } });
  if (recurring.length) insights.push({ id: "recurring", severity: "opportunity", title: `${recurring.length} site${recurring.length > 1 ? "s" : ""} with repeat breakdowns`, detail: `${recurring.slice(0, 2).map((r) => r.customerName).join(" and ")} called more than once in 90 days — good candidates for a replacement quote.`, action: { label: "See opportunities", href: "/app/ai?tab=maintenance" } });

  const order = { critical: 0, warning: 1, opportunity: 2, info: 3 };
  return { insights: insights.sort((a, b) => order[a.severity] - order[b.severity]), generatedAt: new Date().toISOString(), engine: llmLabel() };
}

export const aiStatus = () => ({ enabled: llmEnabled(), engine: llmLabel() });
