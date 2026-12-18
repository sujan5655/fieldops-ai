import type { Priority, ServiceCategory } from "@prisma/client";

/** Domain knowledge used by the rule-based AI engine. */

export const CATEGORY_KEYWORDS: Record<ServiceCategory, string[]> = {
  HVAC: ["ac", "a/c", "air condition", "aircon", "cooling", "not cooling", "compressor", "refrigerant", "gas refill", "thermostat", "split", "inverter", "hvac", "ventilation", "heater", "heat pump", "chiller", "duct", "condenser", "evaporator"],
  ELECTRICAL: ["electric", "wiring", "wire", "socket", "switch", "mcb", "breaker", "trip", "short circuit", "spark", "power cut", "no power", "light", "fan", "inverter battery", "ups", "earthing", "meter", "voltage", "db box", "fuse", "generator"],
  PLUMBING: ["leak", "pipe", "tap", "faucet", "drain", "clog", "block", "toilet", "commode", "water tank", "motor pump", "pump", "geyser", "water heater", "flush", "sewage", "basin", "shower", "valve", "overflow"],
  APPLIANCE: ["fridge", "refrigerator", "washing machine", "washer", "microwave", "oven", "dishwasher", "tv", "television", "chimney", "induction", "purifier", "ro ", "water filter", "dryer", "freezer"],
  EQUIPMENT: ["machine", "equipment", "industrial", "boiler", "elevator", "lift", "escalator", "cold room", "compressor unit", "production", "plant", "dg set", "transformer", "solar panel", "solar"],
  GENERAL: ["install", "maintenance", "service", "check", "inspection", "repair"],
};

export const URGENT_SIGNALS = ["spark", "smoke", "burning", "fire", "shock", "gas smell", "flood", "flooding", "burst", "sewage overflow", "no power", "exposed wire", "electrocut", "hospital", "server room", "cold room"];
export const HIGH_SIGNALS = ["not working", "stopped", "leaking", "leak", "urgent", "asap", "today", "emergency", "tripping", "no water", "not cooling", "noise", "smell", "restaurant", "shop", "office"];
export const LOW_SIGNALS = ["routine", "annual", "yearly", "check-up", "checkup", "quote", "estimate", "when convenient", "next week", "inspection"];

export const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  HVAC: "HVAC / Air conditioning",
  ELECTRICAL: "Electrical",
  PLUMBING: "Plumbing",
  APPLIANCE: "Appliance repair",
  EQUIPMENT: "Equipment maintenance",
  GENERAL: "General service",
};

export const CATEGORY_SKILLS: Record<ServiceCategory, string[]> = {
  HVAC: ["Refrigerant handling", "Split & inverter AC", "Leak detection"],
  ELECTRICAL: ["Residential wiring", "DB & MCB panels", "Earthing tests"],
  PLUMBING: ["Pipe fitting", "Drain clearing", "Pump & tank systems"],
  APPLIANCE: ["Appliance diagnostics", "Compressor & PCB repair"],
  EQUIPMENT: ["Preventive maintenance", "Industrial controls"],
  GENERAL: ["General maintenance"],
};

export const CATEGORY_CHECKLIST: Record<ServiceCategory, string[]> = {
  HVAC: ["Confirm model, capacity and error code", "Clean filters and check airflow", "Measure refrigerant pressure and check for leaks", "Inspect condenser coil and fan motor", "Check supply voltage and capacitor", "Run unit 15 minutes and record outlet temperature"],
  ELECTRICAL: ["Isolate supply and verify dead with tester", "Inspect DB, MCB and RCCB ratings", "Trace fault on affected circuit", "Check earthing and insulation resistance", "Restore supply and load-test circuit", "Label any modified circuits"],
  PLUMBING: ["Shut off water supply to affected area", "Locate source of leak or blockage", "Replace or reseal faulty fitting", "Pressure-test joints", "Clean work area and dispose of debris", "Show customer the repair and run water"],
  APPLIANCE: ["Record make, model and serial number", "Reproduce the reported fault", "Run diagnostic / error code check", "Replace faulty component", "Run full test cycle", "Advise customer on usage and care"],
  EQUIPMENT: ["Review equipment logbook and last service", "Lock-out / tag-out before work", "Inspect belts, bearings and lubrication", "Check control panel and sensors", "Record operating readings", "Update maintenance log"],
  GENERAL: ["Confirm scope with customer on arrival", "Inspect and document the issue", "Complete the work", "Clean up and take after photos", "Get customer sign-off"],
};

/** Default rate card in NPR used when there is no historical data. */
export const RATE_CARD: Record<ServiceCategory, { visit: number; labourHours: number; parts: { description: string; price: number }[] }> = {
  HVAC: { visit: 800, labourHours: 2, parts: [{ description: "Refrigerant gas top-up (R32)", price: 3500 }, { description: "Run capacitor 35µF", price: 950 }] },
  ELECTRICAL: { visit: 600, labourHours: 1.5, parts: [{ description: "MCB 32A single pole", price: 650 }, { description: "Copper wire 2.5 sq mm (per m)", price: 75 }] },
  PLUMBING: { visit: 500, labourHours: 1.5, parts: [{ description: "CPVC fittings & sealant", price: 850 }] },
  APPLIANCE: { visit: 700, labourHours: 1.5, parts: [{ description: "Replacement component (est.)", price: 2500 }] },
  EQUIPMENT: { visit: 1500, labourHours: 4, parts: [{ description: "Consumables & lubricants", price: 1800 }] },
  GENERAL: { visit: 500, labourHours: 1, parts: [] },
};

export const DURATION_HOURS: Record<ServiceCategory, number> = {
  HVAC: 2, ELECTRICAL: 1.5, PLUMBING: 1.5, APPLIANCE: 1.5, EQUIPMENT: 4, GENERAL: 1,
};

/** Typical service interval in days, used for predictive maintenance. */
export const MAINTENANCE_INTERVAL_DAYS: Record<ServiceCategory, number> = {
  HVAC: 180, ELECTRICAL: 365, PLUMBING: 365, APPLIANCE: 270, EQUIPMENT: 90, GENERAL: 365,
};

export const PRIORITY_ORDER: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
