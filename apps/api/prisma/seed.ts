/**
 * Demo data: a Kathmandu-based HVAC, electrical & plumbing contractor with
 * six months of realistic history. Safe to re-run — it wipes the demo org first.
 *
 *   pnpm --filter @fieldops/api db:seed
 */
import "dotenv/config";
import { randomBytes } from "crypto";
import { hash } from "@node-rs/argon2";
import type { MembershipRole, PaymentMethod, Priority, ServiceCategory, WorkOrderStatus } from "@prisma/client";
import { prisma } from "../src/config/prisma";
import { classifyByRules } from "../src/modules/ai/ai.service";
import { CATEGORY_CHECKLIST } from "../src/modules/ai/ai.knowledge";
import { computeTotals } from "../src/lib/money";

const PASSWORD = "FieldOps@2026";
const SLUG = "himalayan-cooling";
const NPT_OFFSET_MIN = 345;
const DAY = 86400000;

// Deterministic PRNG so every seed produces the same dataset.
let state = 20261217;
const rand = () => { state |= 0; state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const weighted = <T,>(pairs: [T, number][]) => { const total = pairs.reduce((s, p) => s + p[1], 0); let r = rand() * total; for (const [v, w] of pairs) { if ((r -= w) <= 0) return v; } return pairs[0][0]; };

/** A wall-clock time in Kathmandu, `dayOffset` days from today. */
function npt(dayOffset: number, hour: number, minute = 0) {
  const nowNpt = new Date(Date.now() + NPT_OFFSET_MIN * 60000);
  const utc = Date.UTC(nowNpt.getUTCFullYear(), nowNpt.getUTCMonth(), nowNpt.getUTCDate() + dayOffset, hour, minute);
  return new Date(utc - NPT_OFFSET_MIN * 60000);
}

const AREAS = [
  ["Baneshwor", 27.6915, 85.342], ["Thamel", 27.7154, 85.3123], ["Lazimpat", 27.7226, 85.3197], ["Pulchowk", 27.678, 85.3168],
  ["Jawalakhel", 27.6726, 85.3143], ["Koteshwor", 27.6789, 85.3497], ["Bhaktapur", 27.671, 85.4298], ["Kalanki", 27.6934, 85.2814],
  ["Maharajgunj", 27.738, 85.3316], ["Budhanilkantha", 27.765, 85.365], ["Boudha", 27.7215, 85.362], ["Chabahil", 27.7172, 85.3466],
  ["Sanepa", 27.6847, 85.3057], ["Kupondole", 27.687, 85.317], ["Naxal", 27.7128, 85.329], ["Dillibazar", 27.705, 85.327],
  ["Bhaisepati", 27.654, 85.302], ["Imadol", 27.662, 85.34], ["Gwarko", 27.666, 85.332], ["Tokha", 27.755, 85.325],
] as const;

const FIRST = ["Hari", "Sita", "Rajesh", "Anjali", "Bishnu", "Pooja", "Suresh", "Manisha", "Deepak", "Kabita", "Niraj", "Rita", "Binod", "Sarita", "Prakash", "Laxmi", "Gopal", "Asmita", "Ujjwal", "Srijana", "Roshan", "Nisha", "Santosh", "Bimala", "Kamal", "Sabina", "Dinesh", "Sunil", "Gita", "Mohan", "Rabin", "Shanti", "Bikram", "Puja", "Arjun", "Sushma", "Raju", "Kriti", "Narayan", "Muna"];
const LAST = ["Adhikari", "Shrestha", "Maharjan", "Joshi", "K.C.", "Rana", "Pokharel", "Basnet", "Khadka", "Sapkota", "Bajracharya", "Gurung", "Shahi", "Dahal", "Neupane", "Tuladhar", "Karki", "Poudel", "Thapa", "Lama", "Acharya", "Maskey", "Bhattarai", "Rai", "Regmi", "Hamal", "Ghimire", "Pradhan", "Shakya", "Dhakal"];
const RESIDENTIAL = Array.from({ length: 118 }, (_, i) => `${FIRST[(i * 7) % FIRST.length]} ${LAST[(i * 11 + Math.floor(i / FIRST.length)) % LAST.length]}`)
  .filter((v, i, a) => a.indexOf(v) === i);
const COMMERCIAL = [
  ["Annapurna Heights Apartments", "Facilities office"], ["Bagmati Medical Clinic", "Clinic administrator"], ["Everest Bakery Café", "Store manager"],
  ["Thamel Boutique Hotel", "Chief engineer"], ["Lalitpur Data Centre", "Operations lead"], ["Kathmandu Fresh Mart", "Branch manager"],
  ["Sagarmatha Guest House", "Owner"], ["Patan Dental Care", "Practice manager"], ["Nilgiri Restaurant & Bar", "Owner"],
  ["Bodhi Office Park", "Building manager"], ["Machhapuchhre Cold Store", "Plant supervisor"], ["Rara School of Music", "Admin office"],
  ["Gorkha Motors Showroom", "Showroom manager"], ["Phewa Co-working", "Community manager"], ["Himal Pharma Distributors", "Warehouse lead"],
] as const;

const JOBS: Record<ServiceCategory, { title: string; description: string; parts: string[] }[]> = {
  HVAC: [
    { title: "Split AC not cooling", description: "1.5 ton inverter split AC in the bedroom runs but blows warm air. Outdoor unit fan is spinning.", parts: ["HV-R32", "HV-CAP35"] },
    { title: "AC water leaking indoors", description: "Water dripping from the indoor unit onto the wall. Started after the last power cut.", parts: ["HV-DRAIN"] },
    { title: "Annual AC servicing (3 units)", description: "Routine annual service for three wall-mounted ACs in the office. Filters, coils and gas check.", parts: ["CN-COILCLN"] },
    { title: "Heat pump showing E4 error", description: "Heat pump heater shows E4 code and stops after 10 minutes. Office gets very cold in the morning.", parts: ["HV-SENSOR"] },
    { title: "New AC installation", description: "Install 1 ton split AC in the living room, including copper piping and outdoor bracket.", parts: ["HV-PIPE", "HV-BRKT", "EL-WIRE25"] },
  ],
  ELECTRICAL: [
    { title: "MCB keeps tripping", description: "Kitchen circuit MCB trips whenever the induction and geyser run together.", parts: ["EL-MCB32"] },
    { title: "Sparking from socket", description: "Bedroom socket sparked and smells burnt. We switched off the main supply.", parts: ["EL-SOCK", "EL-WIRE25"] },
    { title: "Inverter battery not charging", description: "Home inverter shows battery low even after a full day on mains power.", parts: ["EL-BATT"] },
    { title: "DB board upgrade", description: "Replace old fuse board with a new distribution board and RCCB for the ground floor.", parts: ["EL-DB8", "EL-RCCB", "EL-MCB32"] },
    { title: "Lights flickering on first floor", description: "All lights on the first floor flicker in the evening. Neighbours don't have the issue.", parts: ["EL-WIRE25"] },
  ],
  PLUMBING: [
    { title: "Geyser not heating", description: "Bathroom electric geyser stopped heating water. Indicator light is on.", parts: ["PL-ELEM", "PL-THERM"] },
    { title: "Water pump motor not lifting water", description: "0.5 HP motor runs but water is not reaching the roof tank.", parts: ["PL-SEAL"] },
    { title: "Leaking pipe under kitchen sink", description: "Constant drip from the joint below the kitchen sink. Cabinet base is getting damaged.", parts: ["PL-CPVC", "PL-TEFLON"] },
    { title: "Blocked bathroom drain", description: "Shower drain is blocked and water is overflowing into the bedroom.", parts: [] },
    { title: "Overhead tank overflow", description: "Roof tank keeps overflowing — float valve seems stuck.", parts: ["PL-FLOAT"] },
  ],
  APPLIANCE: [
    { title: "Fridge not cooling", description: "Double-door fridge: freezer is fine but the lower compartment is warm.", parts: ["AP-THERMO"] },
    { title: "Washing machine not spinning", description: "Front-load washer fills and washes but does not spin. Shows UE error.", parts: ["AP-BELT"] },
    { title: "Microwave not heating", description: "Microwave turns on and rotates but food stays cold.", parts: ["AP-MAGFUSE"] },
    { title: "RO water purifier leaking", description: "Water leaking from the bottom of the RO purifier and output is slow.", parts: ["AP-ROFILT"] },
  ],
  EQUIPMENT: [
    { title: "Cold room temperature rising", description: "Cold room is holding 9°C instead of 2°C. Stock at risk.", parts: ["HV-R404", "CN-COILCLN"] },
    { title: "Quarterly generator maintenance", description: "Preventive maintenance on the 62.5 kVA DG set — oil, filters and load test.", parts: ["EQ-OILFIL", "EQ-AIRFIL"] },
    { title: "Server room precision AC alarm", description: "High temperature alarm on the server room precision AC unit.", parts: ["HV-SENSOR"] },
  ],
  GENERAL: [
    { title: "Pre-handover inspection", description: "Full electrical and plumbing inspection of a flat before tenants move in.", parts: [] },
    { title: "Ceiling fan installation", description: "Install three ceiling fans in new rooms.", parts: ["EL-WIRE25"] },
  ],
};

const ITEMS = [
  ["HV-R32", "R32 refrigerant gas (per kg)", "HVAC parts", "kg", 1200, 1900, 14, 5],
  ["HV-R404", "R404A refrigerant gas (per kg)", "HVAC parts", "kg", 1600, 2500, 4, 4],
  ["HV-CAP35", "Run capacitor 35µF", "HVAC parts", "pcs", 450, 950, 18, 6],
  ["HV-DRAIN", "AC drain pipe & fittings set", "HVAC parts", "set", 180, 450, 22, 8],
  ["HV-SENSOR", "Temperature sensor (universal)", "HVAC parts", "pcs", 300, 750, 3, 5],
  ["HV-PIPE", "Copper pipe pair 1/4\" + 1/2\" (per m)", "HVAC parts", "m", 650, 1100, 46, 15],
  ["HV-BRKT", "Outdoor unit wall bracket", "HVAC parts", "pcs", 900, 1600, 7, 3],
  ["EL-MCB32", "MCB 32A single pole", "Electrical", "pcs", 380, 650, 31, 10],
  ["EL-RCCB", "RCCB 40A 30mA 2-pole", "Electrical", "pcs", 2100, 3200, 6, 3],
  ["EL-DB8", "Distribution board 8-way", "Electrical", "pcs", 1900, 2900, 2, 2],
  ["EL-SOCK", "5/15A modular socket", "Electrical", "pcs", 160, 320, 54, 15],
  ["EL-WIRE25", "Copper wire 2.5 sq mm (per m)", "Electrical", "m", 42, 75, 380, 100],
  ["EL-BATT", "Tubular inverter battery 150Ah", "Electrical", "pcs", 16500, 21000, 2, 2],
  ["PL-ELEM", "Geyser heating element 2kW", "Plumbing", "pcs", 650, 1250, 9, 4],
  ["PL-THERM", "Geyser thermostat", "Plumbing", "pcs", 420, 850, 3, 4],
  ["PL-CPVC", "CPVC fittings kit", "Plumbing", "set", 350, 850, 25, 8],
  ["PL-TEFLON", "Teflon tape roll", "Plumbing", "pcs", 25, 60, 140, 40],
  ["PL-SEAL", "Pump mechanical seal", "Plumbing", "pcs", 380, 900, 6, 4],
  ["PL-FLOAT", "Float valve 3/4\"", "Plumbing", "pcs", 420, 800, 11, 4],
  ["AP-THERMO", "Refrigerator thermostat", "Appliance parts", "pcs", 650, 1400, 5, 3],
  ["AP-BELT", "Washing machine drive belt", "Appliance parts", "pcs", 550, 1200, 4, 3],
  ["AP-MAGFUSE", "Microwave HV fuse & diode set", "Appliance parts", "set", 380, 950, 1, 3],
  ["AP-ROFILT", "RO filter replacement set", "Appliance parts", "set", 1400, 2400, 12, 5],
  ["EQ-OILFIL", "Generator oil filter", "Equipment", "pcs", 900, 1500, 8, 4],
  ["EQ-AIRFIL", "Generator air filter", "Equipment", "pcs", 1100, 1800, 3, 4],
  ["CN-COILCLN", "Coil cleaner foam spray", "Consumables", "can", 450, 0, 19, 8],
  ["CN-GLOVE", "Insulated gloves (pair)", "Consumables", "pair", 600, 0, 10, 4],
] as const;

const TECHS = [
  { first: "Ramesh", last: "Tamang", skills: ["HVAC", "ELECTRICAL"], color: "#1E6B52", area: "Baneshwor", rate: 1000, certs: ["NVTC Refrigeration L2"] },
  { first: "Dipesh", last: "Gurung", skills: ["PLUMBING", "GENERAL"], color: "#2F6FB0", area: "Pulchowk", rate: 850, certs: [] },
  { first: "Anil", last: "Magar", skills: ["ELECTRICAL", "EQUIPMENT"], color: "#B4572E", area: "Maharajgunj", rate: 1100, certs: ["NEA Licensed Electrician"] },
  { first: "Sagar", last: "Rai", skills: ["APPLIANCE", "HVAC"], color: "#7A4FA8", area: "Boudha", rate: 900, certs: [] },
  { first: "Kiran", last: "Bhandari", skills: ["HVAC", "APPLIANCE", "EQUIPMENT"], color: "#C18A1B", area: "Kalanki", rate: 1050, certs: ["Daikin Service Partner"] },
  { first: "Nabin", last: "Lama", skills: ["PLUMBING", "ELECTRICAL"], color: "#2E8C8C", area: "Bhaktapur", rate: 850, certs: [] },
] as const;

async function main() {
  console.log("Seeding FieldOps AI demo data…");
  const passwordHash = await hash(PASSWORD);

  // Clean previous demo run.
  const old = await prisma.organization.findUnique({ where: { slug: SLUG } });
  if (old) {
    await prisma.activityLog.deleteMany({ where: { organizationId: old.id } });
    await prisma.payment.deleteMany({ where: { organizationId: old.id } });
    await prisma.invoice.deleteMany({ where: { organizationId: old.id } });
    await prisma.quotation.deleteMany({ where: { organizationId: old.id } });
    await prisma.workOrder.deleteMany({ where: { organizationId: old.id } });
    await prisma.organization.delete({ where: { id: old.id } });
  }
  await prisma.user.deleteMany({ where: { email: { endsWith: "@demo.fieldops.ai" } } });

  const org = await prisma.organization.create({
    data: {
      name: "Himalayan Cooling & Electric", slug: SLUG, email: "service@himalayancooling.com.np", phone: "+977 1-4781234",
      address: "Naya Baneshwor-10, near Everest Hotel", city: "Kathmandu", currency: "NPR", taxRate: 13, plan: "growth",
      createdAt: new Date(Date.now() - 200 * DAY),
    },
  });

  const mkUser = async (first: string, last: string, email: string, role: MembershipRole, phone: string) => {
    const user = await prisma.user.create({ data: { firstName: first, lastName: last, email, phone, passwordHash, emailVerifiedAt: new Date() } });
    const m = await prisma.membership.create({ data: { userId: user.id, organizationId: org.id, role, joinedAt: new Date(Date.now() - between(120, 200) * DAY) } });
    return { user, m };
  };

  const owner = await mkUser("Aarav", "Shrestha", "owner@demo.fieldops.ai", "OWNER", "+977 9801234567");
  await mkUser("Prakriti", "Karki", "admin@demo.fieldops.ai", "ADMIN", "+977 9801234568");
  const dispatcher = await mkUser("Bikash", "Thapa", "dispatch@demo.fieldops.ai", "DISPATCHER", "+977 9801234569");
  const accountant = await mkUser("Sunita", "Maharjan", "accounts@demo.fieldops.ai", "ACCOUNTANT", "+977 9801234570");

  const superAdmin = await prisma.user.upsert({
    where: { email: "superadmin@demo.fieldops.ai" },
    update: {},
    create: { firstName: "Platform", lastName: "Admin", email: "superadmin@demo.fieldops.ai", passwordHash, emailVerifiedAt: new Date(), isSuperAdmin: true },
  });
  void superAdmin;

  const techs = [];
  for (const [i, t] of TECHS.entries()) {
    const email = i === 0 ? "tech@demo.fieldops.ai" : `${t.first.toLowerCase()}@demo.fieldops.ai`;
    const { user, m } = await mkUser(t.first, t.last, email, "TECHNICIAN", `+977 98${between(41000000, 69999999)}`);
    const area = AREAS.find((a) => a[0] === t.area)!;
    await prisma.technicianProfile.create({
      data: { membershipId: m.id, skills: [...t.skills], certifications: [...t.certs], hourlyRate: t.rate, color: t.color, serviceArea: t.area, baseLatitude: area[1], baseLongitude: area[2], availability: "AVAILABLE" },
    });
    techs.push({ ...t, user, m });
  }

  // Inventory
  const items = new Map<string, { id: string; sell: number; unit: string; name: string }>();
  for (const [sku, name, category, unit, cost, sell, qty, reorder] of ITEMS) {
    const item = await prisma.inventoryItem.create({
      data: { organizationId: org.id, sku, name, category, unit, costPrice: cost, sellPrice: sell, quantity: qty, reorderLevel: reorder, location: category === "Consumables" ? "Van stock" : "Baneshwor store, rack " + pick(["A", "B", "C"]), supplier: pick(["Bhat-Bhateni Supplies", "Nepal Electricals Pvt. Ltd.", "Himal Refrigeration Traders", "Kathmandu Hardware House"]) },
    });
    items.set(sku, { id: item.id, sell, unit, name });
    await prisma.inventoryTransaction.create({ data: { organizationId: org.id, itemId: item.id, type: "PURCHASE", quantity: qty + between(5, 20), balanceAfter: qty + between(5, 20), note: "Opening stock", createdAt: new Date(Date.now() - 180 * DAY) } });
  }

  // Customers
  const customers: { id: string; name: string; phone: string; address: string; type: "RESIDENTIAL" | "COMMERCIAL"; email: string | null }[] = [];
  for (const name of RESIDENTIAL) {
    const area = pick(AREAS);
    const c = await prisma.customer.create({
      data: {
        organizationId: org.id, type: "RESIDENTIAL", name, phone: `+977 98${between(41000000, 69999999)}`,
        email: rand() > 0.4 ? `${name.split(" ")[0].toLowerCase()}.${name.split(" ").at(-1)!.toLowerCase().replace(/\W/g, "")}@gmail.com` : null,
        address: `${area[0]}-${between(1, 35)}, House ${between(10, 999)}`, city: area[0] === "Bhaktapur" ? "Bhaktapur" : ["Pulchowk", "Jawalakhel", "Sanepa", "Kupondole", "Bhaisepati", "Imadol", "Gwarko"].includes(area[0]) ? "Lalitpur" : "Kathmandu",
        latitude: area[1] + (rand() - 0.5) * 0.01, longitude: area[2] + (rand() - 0.5) * 0.01,
        notes: rand() > 0.75 ? pick(["Call 30 min before arriving.", "Gate code 4512. Dog in compound.", "Prefers visits after 4 PM.", "Building has no lift — 5th floor."]) : null,
        tags: rand() > 0.7 ? ["repeat"] : [], createdAt: new Date(Date.now() - between(60, 190) * DAY),
      },
    });
    customers.push({ ...c, type: "RESIDENTIAL" });
  }
  for (const [name, contact] of COMMERCIAL) {
    const area = pick(AREAS);
    const c = await prisma.customer.create({
      data: {
        organizationId: org.id, type: "COMMERCIAL", name, companyName: name, phone: `+977 1-${between(4200000, 5999999)}`,
        email: `${name.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 14)}@mail.com.np`,
        address: `${area[0]}, ${pick(["Main Road", "Ring Road", "Marg", "Chowk"])}`, city: "Kathmandu",
        latitude: area[1] + (rand() - 0.5) * 0.008, longitude: area[2] + (rand() - 0.5) * 0.008,
        notes: `Contact: ${contact}. ${pick(["Monthly invoicing preferred.", "PO number required on invoices.", "Access via service entrance.", "AMC customer."])}`,
        tags: rand() > 0.5 ? ["AMC", "priority"] : ["commercial"], createdAt: new Date(Date.now() - between(90, 195) * DAY),
      },
    });
    customers.push({ ...c, type: "COMMERCIAL" });
  }

  let woSeq = 0, invSeq = 0, rcptSeq = 0, srSeq = 0, qSeq = 0;
  const code = () => Array.from(randomBytes(8), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
  const token = () => randomBytes(24).toString("base64url");
  const activity: { createdAt: Date; actorId: string | null; entityType: string; entityId: string; action: string; message: string }[] = [];

  async function makeJob(opts: {
    created: Date; status: WorkOrderStatus; start?: Date | null; techIdx?: number | null; category?: ServiceCategory; priority?: Priority;
    customerIdx?: number; fromPortal?: boolean; invoice?: "paid" | "partial" | "unpaid" | "overdue" | "draft" | "none";
  }) {
    const category = opts.category ?? weighted<ServiceCategory>([["HVAC", 30], ["ELECTRICAL", 25], ["PLUMBING", 22], ["APPLIANCE", 13], ["EQUIPMENT", 6], ["GENERAL", 4]]);
    const job = pick(JOBS[category]);
    const customer = customers[opts.customerIdx ?? (rand() < 0.35 ? RESIDENTIAL.length + Math.floor(rand() * COMMERCIAL.length) : Math.floor(rand() * RESIDENTIAL.length))];
    const analysis = classifyByRules(job.title, job.description);
    const priority = opts.priority ?? (analysis.priority === "URGENT" ? "URGENT" : weighted<Priority>([["LOW", 15], ["MEDIUM", 50], ["HIGH", 30], [analysis.priority, 10]]));
    const tech = opts.techIdx == null ? null : techs[opts.techIdx];
    const hours = analysis.estimatedHours;
    const start = opts.start ?? null;
    const end = start ? new Date(start.getTime() + hours * 3600000) : null;

    let serviceRequestId: string | null = null;
    if (opts.fromPortal ?? rand() > 0.45) {
      const sr = await prisma.serviceRequest.create({
        data: {
          organizationId: org.id, number: `SR-${String(++srSeq).padStart(4, "0")}`, trackingCode: code(), customerId: customer.id,
          contactName: customer.name, contactPhone: customer.phone, contactEmail: customer.email, address: customer.address,
          title: job.title, description: job.description, category, priority, source: weighted([["PORTAL", 45], ["PHONE", 30], ["WHATSAPP", 20], ["EMAIL", 5]]),
          status: "CONVERTED", aiAnalysis: { ...analysis, source: "rules", model: "rules", analyzedAt: opts.created.toISOString() }, createdAt: new Date(opts.created.getTime() - between(20, 180) * 60000),
        },
      });
      serviceRequestId = sr.id;
    }

    const done = ["COMPLETED", "APPROVED"].includes(opts.status);
    const started = done || ["IN_PROGRESS", "ON_HOLD"].includes(opts.status);
    const startedAt = started && start ? new Date(start.getTime() + between(-10, 25) * 60000) : null;
    const minutes = Math.round(hours * 60 * (0.7 + rand() * 0.7));
    const completedAt = done && startedAt ? new Date(startedAt.getTime() + minutes * 60000) : null;

    const wo = await prisma.workOrder.create({
      data: {
        organizationId: org.id, number: `WO-${String(++woSeq).padStart(4, "0")}`, customerId: customer.id, serviceRequestId,
        technicianId: tech?.m.id ?? null, title: job.title, description: job.description, category, priority, status: opts.status,
        address: customer.address, scheduledStart: start, scheduledEnd: end, estimatedHours: hours,
        startedAt, completedAt, approvedAt: opts.status === "APPROVED" && completedAt ? new Date(completedAt.getTime() + between(1, 20) * 3600000) : null,
        approvedByName: opts.status === "APPROVED" ? customer.name.split(" ")[0] : null,
        customerRating: opts.status === "APPROVED" ? weighted([[5, 62], [4, 30], [3, 8]]) : null,
        resolution: done ? pick(["Replaced faulty part and tested for 20 minutes.", "Fault traced and repaired; system running normally.", "Cleaned, re-gassed and verified output temperature.", "Resealed joints and pressure-tested. No further leaks.", "Rewired circuit and load-tested; MCB holding."]) : null,
        aiSummary: done ? `${tech?.first ?? "Our technician"} attended ${customer.name} for "${job.title}". The issue was diagnosed and resolved on site, and the system was tested before handover.` : null,
        createdAt: opts.created,
        checklist: { create: CATEGORY_CHECKLIST[category].map((label, position) => ({ label, position, isDone: done || (started && position < 2), doneAt: done ? completedAt : null })) },
      },
    });
    activity.push({ createdAt: opts.created, actorId: dispatcher.user.id, entityType: "work_order", entityId: wo.id, action: "created", message: `Created ${wo.number} · ${wo.title} for ${customer.name}` });
    if (tech && start) activity.push({ createdAt: new Date(opts.created.getTime() + 15 * 60000), actorId: dispatcher.user.id, entityType: "work_order", entityId: wo.id, action: "assigned", message: `${wo.number} assigned to ${tech.first} ${tech.last}` });

    if (tech && startedAt) {
      await prisma.timeEntry.create({
        data: { workOrderId: wo.id, membershipId: tech.m.id, startedAt, endedAt: completedAt, minutes: completedAt ? minutes : null },
      });
      activity.push({ createdAt: startedAt, actorId: tech.user.id, entityType: "work_order", entityId: wo.id, action: "status.in_progress", message: `${wo.number} started` });
    }

    const lines: { kind: "LABOR" | "PART" | "SERVICE"; description: string; quantity: number; unitPrice: number }[] = [
      { kind: "SERVICE", description: `Service call — ${job.title}`, quantity: 1, unitPrice: category === "EQUIPMENT" ? 1500 : 500 },
    ];
    if (done && tech) {
      for (const sku of job.parts) {
        const it = items.get(sku)!;
        const qty = it.unit === "m" ? between(3, 8) : it.unit === "kg" ? between(1, 2) : 1;
        await prisma.materialUsage.create({ data: { workOrderId: wo.id, inventoryItemId: it.id, quantity: qty, unitPrice: it.sell, createdAt: completedAt! } });
        await prisma.inventoryTransaction.create({ data: { organizationId: org.id, itemId: it.id, type: "USAGE", quantity: -qty, balanceAfter: 0, reference: wo.number, createdById: tech.user.id, createdAt: completedAt! } });
        if (it.sell > 0) lines.push({ kind: "PART", description: it.name, quantity: qty, unitPrice: it.sell });
      }
      lines.splice(1, 0, { kind: "LABOR", description: "Technician labour", quantity: Math.max(0.5, Math.ceil((minutes / 60) * 2) / 2), unitPrice: tech.rate });
      activity.push({ createdAt: completedAt!, actorId: tech.user.id, entityType: "work_order", entityId: wo.id, action: "status.completed", message: `${wo.number} completed` });
      await prisma.workOrderNote.create({ data: { workOrderId: wo.id, authorId: tech.user.id, body: pick(["Customer was present throughout. Explained cause and care tips.", "Old part kept aside for customer.", "Recommend preventive service in 6 months.", "Site was tight — needed ladder from van."]), isInternal: false, createdAt: completedAt! } });
    }

    const ageDays = (Date.now() - opts.created.getTime()) / DAY;
    const invoiceMode = opts.invoice ?? (!done ? "none" : ageDays > 20
      ? weighted<"paid" | "overdue">([["paid", 96], ["overdue", 4]])
      : weighted<"paid" | "partial" | "unpaid" | "overdue" | "draft">([["paid", 72], ["unpaid", 13], ["partial", 5], ["draft", 5], ["overdue", 5]]));
    if (done && invoiceMode !== "none") {
      const totals = computeTotals(lines, 13, 0);
      const issueDate = new Date(completedAt!.getTime() + between(1, 18) * 3600000);
      const dueDate = invoiceMode === "overdue" ? new Date(Math.min(issueDate.getTime() + 14 * DAY, Date.now() - between(2, 20) * DAY)) : new Date(issueDate.getTime() + 14 * DAY);
      const paidAmount = invoiceMode === "paid" ? totals.total : invoiceMode === "partial" ? Math.round(totals.total * 0.5) : 0;
      const status = invoiceMode === "draft" ? "DRAFT" : invoiceMode === "paid" ? "PAID" : invoiceMode === "partial" ? "PARTIALLY_PAID" : dueDate < new Date() ? "OVERDUE" : "ISSUED";
      const inv = await prisma.invoice.create({
        data: {
          organizationId: org.id, number: `INV-${String(++invSeq).padStart(4, "0")}`, publicToken: token(), customerId: customer.id, workOrderId: wo.id,
          status, issueDate, dueDate, subtotal: totals.subtotal, discount: 0, taxRate: 13, taxAmount: totals.taxAmount, total: totals.total, amountPaid: paidAmount,
          notes: wo.aiSummary, createdAt: issueDate, items: { create: totals.lines },
        },
      });
      activity.push({ createdAt: issueDate, actorId: accountant.user.id, entityType: "invoice", entityId: inv.id, action: "issued", message: `Issued invoice ${inv.number} for ${customer.name} · NPR ${totals.total.toLocaleString("en-IN")}` });
      if (paidAmount > 0) {
        const method = weighted<PaymentMethod>([["KHALTI", 30], ["ESEWA", 30], ["CASH", 22], ["BANK_TRANSFER", 15], ["STRIPE", 3]]);
        const paidAt = new Date(Math.min(Date.now() - 3600000, issueDate.getTime() + between(0, 9) * DAY + between(1, 10) * 3600000));
        const p = await prisma.payment.create({
          data: {
            organizationId: org.id, invoiceId: inv.id, amount: paidAmount, method, status: "COMPLETED", paidAt, receiptNumber: `RCPT-${String(++rcptSeq).padStart(4, "0")}`,
            reference: method === "KHALTI" ? `KH${between(10000000, 99999999)}` : method === "ESEWA" ? `000${between(1000, 9999)}X` : method === "BANK_TRANSFER" ? `NIC-${between(100000, 999999)}` : null,
            createdAt: paidAt,
          },
        });
        activity.push({ createdAt: paidAt, actorId: accountant.user.id, entityType: "payment", entityId: p.id, action: "received", message: `Received NPR ${paidAmount.toLocaleString("en-IN")} via ${method.replace("_", " ").toLowerCase()} for ${inv.number}` });
      }
    }
    return wo;
  }

  // ── History: last ~180 days ──
  for (let d = 180; d >= 1; d--) {
    const date = new Date(Date.now() - d * DAY);
    const weekend = date.getDay() === 6; // Saturday is the weekly holiday in Nepal
    const n = weekend ? between(0, 1) : between(1, 3) + (d < 60 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const created = npt(-d - between(0, 2), between(8, 17), between(0, 59));
      const start = npt(-d, pick([9, 10, 11, 12, 14, 15, 16]), pick([0, 30]));
      const status: WorkOrderStatus = rand() < 0.05 ? "CANCELLED" : d > 4 ? weighted([["APPROVED", 72], ["COMPLETED", 28]]) : "COMPLETED";
      await makeJob({ created, status, start, techIdx: between(0, techs.length - 1) });
    }
  }

  // Repeat breakdowns at two sites (fuels predictive insights).
  for (const offset of [70, 38, 9]) await makeJob({ created: npt(-offset - 1, 10), status: offset > 5 ? "APPROVED" : "COMPLETED", start: npt(-offset, 11), techIdx: 4, category: "EQUIPMENT", customerIdx: RESIDENTIAL.length + 10 });
  for (const offset of [64, 21]) await makeJob({ created: npt(-offset - 1, 9), status: "APPROVED", start: npt(-offset, 14), techIdx: 0, category: "HVAC", customerIdx: RESIDENTIAL.length + 3 });

  // ── Today ──
  const todayPlan: [number, number, number, WorkOrderStatus][] = [
    [0, 9, 0, "COMPLETED"], [0, 13, 30, "IN_PROGRESS"], [0, 16, 0, "SCHEDULED"],
    [1, 10, 0, "IN_PROGRESS"], [1, 14, 30, "SCHEDULED"],
    [2, 9, 30, "COMPLETED"], [2, 12, 0, "DISPATCHED"], [2, 15, 30, "SCHEDULED"],
    [3, 11, 0, "IN_PROGRESS"], [3, 15, 0, "SCHEDULED"],
    [4, 10, 30, "ON_HOLD"], [4, 14, 0, "SCHEDULED"],
    [5, 9, 0, "COMPLETED"], [5, 12, 30, "SCHEDULED"],
  ];
  // Anchor live jobs to the current time during working hours so timers look natural.
  const nowNpt = new Date(Date.now() + NPT_OFFSET_MIN * 60000);
  const nowHour = nowNpt.getUTCHours() + nowNpt.getUTCMinutes() / 60;
  const working = nowHour >= 9.5 && nowHour <= 17.5;
  for (const [techIdx, h, m, status] of todayPlan) {
    const tech = TECHS[techIdx];
    const cat = pick(tech.skills) as ServiceCategory;
    const start = working && (status === "IN_PROGRESS" || status === "ON_HOLD")
      ? new Date(Date.now() - between(25, 75) * 60000)
      : npt(0, h, m);
    await makeJob({ created: npt(-between(1, 3), between(9, 17)), status, start, techIdx, category: cat, invoice: status === "COMPLETED" ? "none" : undefined });
  }
  // Running timers for in-progress jobs
  await prisma.technicianProfile.updateMany({ where: { membershipId: { in: [techs[0].m.id, techs[1].m.id, techs[3].m.id] } }, data: { availability: "ON_JOB" } });
  await prisma.technicianProfile.update({ where: { membershipId: techs[5].m.id }, data: { availability: "OFF_DUTY" } });

  // ── Upcoming week ──
  for (let d = 1; d <= 6; d++) {
    for (let i = 0; i < between(3, 6); i++) {
      const techIdx = between(0, techs.length - 1);
      await makeJob({ created: npt(-between(0, 2), between(9, 17)), status: "SCHEDULED", start: npt(d, pick([9, 10, 11, 13, 14, 15, 16]), pick([0, 30])), techIdx, category: pick(TECHS[techIdx].skills) as ServiceCategory });
    }
  }

  // ── Backlog: unassigned ──
  await makeJob({ created: npt(0, 8, 40), status: "PENDING", category: "ELECTRICAL", priority: "URGENT", fromPortal: true });
  await makeJob({ created: npt(-1, 15, 10), status: "PENDING", category: "PLUMBING", priority: "HIGH" });
  await makeJob({ created: npt(-1, 11, 20), status: "PENDING", category: "APPLIANCE", priority: "MEDIUM" });
  await makeJob({ created: npt(-2, 16, 5), status: "PENDING", category: "HVAC", priority: "LOW" });

  // ── Fresh service requests awaiting triage ──
  const fresh = [
    ["Sujata Pradhan", "Geyser leaking from the bottom", "The 25L geyser in the bathroom is leaking water from the bottom and the wall is getting wet. Please come today if possible.", 1],
    ["Everest Bakery Café", "Display fridge not cooling — stock at risk", "Our cake display fridge has stopped cooling since morning. Temperature is 14°C. We need someone urgently, the shop opens at 7.", 0.5],
    ["Ashok Bista", "Sparks from main switch", "There was a spark and burning smell from the main switch board. We have switched off the power. Small kids at home.", 2],
    ["Rekha Sharma", "AC servicing before winter", "Need routine servicing of two split ACs before winter — heat mode should be checked. Any day next week is fine.", 5],
    ["Phewa Co-working", "Inverter not switching during load shedding", "Office inverter does not switch over during power cuts. Laptops lose power. Please check UPS and battery.", 7],
    ["Manoj Ghising", "Water motor makes noise but no water", "The water pump motor is making loud noise but water doesn't go up to the tank.", 26],
  ] as const;
  for (const [name, title, description, hoursAgo] of fresh) {
    const existing = customers.find((c) => c.name === name);
    const area = pick(AREAS);
    const analysis = classifyByRules(title, description);
    const sr = await prisma.serviceRequest.create({
      data: {
        organizationId: org.id, number: `SR-${String(++srSeq).padStart(4, "0")}`, trackingCode: code(), customerId: existing?.id ?? null,
        contactName: name, contactPhone: existing?.phone ?? `+977 98${between(41000000, 69999999)}`, address: existing?.address ?? `${area[0]}-${between(1, 30)}`,
        title, description, category: analysis.category, priority: analysis.priority, source: weighted([["PORTAL", 50], ["WHATSAPP", 30], ["PHONE", 20]]),
        status: hoursAgo > 20 ? "REVIEWED" : "NEW", aiAnalysis: { ...analysis, source: "rules", model: "rules", analyzedAt: new Date(Date.now() - hoursAgo * 3600000).toISOString() },
        createdAt: new Date(Date.now() - hoursAgo * 3600000),
      },
    });
    activity.push({ createdAt: sr.createdAt, actorId: null, entityType: "service_request", entityId: sr.id, action: "created", message: `New ${sr.source.toLowerCase()} request ${sr.number} from ${name}` });
  }

  // ── Quotations ──
  const quoteSpecs: [string, ServiceCategory, "DRAFT" | "SENT" | "APPROVED" | "REJECTED", number][] = [
    ["VRF system maintenance contract (12 months)", "HVAC", "SENT", 3], ["Replace 8-way DB with RCCB protection", "ELECTRICAL", "APPROVED", 6],
    ["Solar water heater installation", "PLUMBING", "SENT", 2], ["Cold room compressor overhaul", "EQUIPMENT", "DRAFT", 1],
    ["Office rewiring — 2nd floor", "ELECTRICAL", "REJECTED", 25], ["Annual AMC — 14 split ACs", "HVAC", "APPROVED", 12],
    ["Kitchen plumbing renovation", "PLUMBING", "SENT", 9], ["Generator AMC (quarterly visits)", "EQUIPMENT", "SENT", 4],
  ];
  for (const [title, cat, status, ago] of quoteSpecs) {
    const customer = customers[RESIDENTIAL.length + between(0, COMMERCIAL.length - 1)];
    const lines = [
      { kind: "SERVICE" as const, description: "Site survey & design", quantity: 1, unitPrice: between(15, 40) * 100 },
      { kind: "LABOR" as const, description: "Installation / service labour", quantity: between(6, 30), unitPrice: 1000 },
      { kind: "PART" as const, description: pick(JOBS[cat]).parts.length ? items.get(pick(JOBS[cat]).parts[0] ?? "EL-WIRE25")?.name ?? "Materials" : "Materials & consumables", quantity: between(2, 10), unitPrice: between(8, 45) * 100 },
    ];
    const totals = computeTotals(lines, 13, status === "APPROVED" ? 2000 : 0);
    const issue = new Date(Date.now() - ago * DAY);
    const q = await prisma.quotation.create({
      data: {
        organizationId: org.id, number: `QT-${String(++qSeq).padStart(4, "0")}`, customerId: customer.id, status, title,
        issueDate: issue, validUntil: new Date(issue.getTime() + 15 * DAY), aiGenerated: rand() > 0.5,
        notes: "Prices include standard 1-year workmanship warranty. Parts carry manufacturer warranty.",
        subtotal: totals.subtotal, discount: totals.discount, taxRate: 13, taxAmount: totals.taxAmount, total: totals.total, createdAt: issue,
        items: { create: totals.lines },
      },
    });
    activity.push({ createdAt: issue, actorId: owner.user.id, entityType: "quotation", entityId: q.id, action: "created", message: `Drafted quotation ${q.number} for ${customer.name}` });
  }

  // Make the stock ledger reconcile with current quantities: opening stock = current − movements since.
  for (const [, it] of items) {
    const txs = await prisma.inventoryTransaction.findMany({ where: { itemId: it.id }, orderBy: { createdAt: "asc" } });
    const current = Number((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: it.id } })).quantity);
    const movements = txs.slice(1).reduce((s, t) => s + Number(t.quantity), 0);
    let balance = current - movements;
    await prisma.inventoryTransaction.update({ where: { id: txs[0].id }, data: { quantity: balance, balanceAfter: balance } });
    for (const t of txs.slice(1)) {
      balance += Number(t.quantity);
      await prisma.inventoryTransaction.update({ where: { id: t.id }, data: { balanceAfter: balance } });
    }
  }

  await prisma.activityLog.createMany({ data: activity.map((a) => ({ ...a, organizationId: org.id })) });
  await prisma.organization.update({ where: { id: org.id }, data: { workOrderSeq: woSeq, invoiceSeq: invSeq, paymentSeq: rcptSeq, requestSeq: srSeq, quoteSeq: qSeq } });

  console.log(`\n✔ Seeded ${org.name}`);
  console.log(`  ${customers.length} customers · ${woSeq} work orders · ${invSeq} invoices · ${rcptSeq} payments · ${srSeq} requests`);
  console.log(`\n  Sign in with any of these (password: ${PASSWORD})`);
  console.log("  owner@demo.fieldops.ai       Owner");
  console.log("  dispatch@demo.fieldops.ai    Dispatcher");
  console.log("  tech@demo.fieldops.ai        Technician (Ramesh)");
  console.log("  accounts@demo.fieldops.ai    Accountant");
  console.log("  superadmin@demo.fieldops.ai  Super admin");
  console.log(`\n  Customer portal: /request/${SLUG}\n`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
