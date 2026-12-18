import { createHmac, timingSafeEqual } from "crypto";

/**
 * Payment gateway adapters for Khalti (ePayment v2), eSewa (ePay v2) and Stripe Checkout.
 *
 * Sandbox defaults:
 *  - eSewa ships public test credentials (product code EPAYTEST), so it works out of the box.
 *  - Khalti and Stripe need keys from their merchant dashboards.
 *  - When a gateway has no keys and PAYMENTS_DEMO=true, a local simulated checkout is used
 *    so the full flow can be demonstrated without merchant accounts.
 */

export type Gateway = "KHALTI" | "ESEWA" | "STRIPE";

const apiUrl = () => process.env.API_URL || `http://localhost:${process.env.PORT || 5000}`;
const clientUrl = () => process.env.CLIENT_URL || "http://localhost:3000";
export const demoPayments = () => process.env.PAYMENTS_DEMO === "true" && process.env.NODE_ENV !== "production";

const ESEWA = {
  productCode: () => process.env.ESEWA_PRODUCT_CODE || "EPAYTEST",
  secret: () => process.env.ESEWA_SECRET_KEY || "8gBm/:&EnhH.1/q",
  formUrl: () => process.env.ESEWA_FORM_URL || "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
  statusUrl: () => process.env.ESEWA_STATUS_URL || "https://rc.esewa.com.np/api/epay/transaction/status/",
};

const KHALTI = {
  key: () => process.env.KHALTI_SECRET_KEY,
  base: () => process.env.KHALTI_BASE_URL || "https://dev.khalti.com/api/v2",
};

export function gatewayConfigured(g: Gateway) {
  if (g === "ESEWA") return true;
  if (g === "KHALTI") return Boolean(KHALTI.key());
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function availableGateways() {
  return (["KHALTI", "ESEWA", "STRIPE"] as Gateway[]).map((g) => ({
    gateway: g,
    mode: gatewayConfigured(g) ? (g === "ESEWA" && !process.env.ESEWA_SECRET_KEY ? "sandbox" : "live") : demoPayments() ? "demo" : "disabled",
  })).filter((g) => g.mode !== "disabled");
}

export interface CheckoutInput {
  paymentId: string;
  invoiceNumber: string;
  publicToken: string;
  amount: number; // NPR, 2 decimals
  customer: { name: string; email?: string | null; phone?: string | null };
  organizationName: string;
}

export type CheckoutResult =
  | { type: "redirect"; url: string; gatewayRef: string }
  | { type: "form"; action: string; fields: Record<string, string>; gatewayRef: string };

// ─── eSewa ──────────────────────────────────────────────────
export function esewaSign(message: string) {
  return createHmac("sha256", ESEWA.secret()).update(message).digest("base64");
}

function esewaCheckout(input: CheckoutInput): CheckoutResult {
  const total = input.amount.toFixed(2);
  const transactionUuid = `${input.invoiceNumber}-${input.paymentId.slice(0, 8)}`;
  const fields: Record<string, string> = {
    amount: total,
    tax_amount: "0",
    total_amount: total,
    transaction_uuid: transactionUuid,
    product_code: ESEWA.productCode(),
    product_service_charge: "0",
    product_delivery_charge: "0",
    success_url: `${apiUrl()}/api/public/payments/esewa/success`,
    failure_url: `${apiUrl()}/api/public/payments/esewa/failure?pid=${input.paymentId}`,
    signed_field_names: "total_amount,transaction_uuid,product_code",
  };
  fields.signature = esewaSign(`total_amount=${total},transaction_uuid=${transactionUuid},product_code=${fields.product_code}`);
  return { type: "form", action: ESEWA.formUrl(), fields, gatewayRef: transactionUuid };
}

/** Decodes and verifies the signed base64 payload eSewa appends to success_url. */
export async function esewaVerify(data: string) {
  const payload = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as Record<string, string>;
  const names = (payload.signed_field_names || "").split(",");
  const message = names.map((n) => `${n}=${payload[n]}`).join(",");
  const expected = Buffer.from(esewaSign(message));
  const given = Buffer.from(payload.signature || "");
  const signatureOk = expected.length === given.length && timingSafeEqual(expected, given);
  if (!signatureOk || payload.status !== "COMPLETE") return { ok: false as const, payload };

  // Double-check with eSewa's status API (best effort in sandbox).
  try {
    const url = `${ESEWA.statusUrl()}?product_code=${encodeURIComponent(payload.product_code)}&total_amount=${encodeURIComponent(payload.total_amount)}&transaction_uuid=${encodeURIComponent(payload.transaction_uuid)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const status = (await res.json()) as { status?: string };
      if (status.status && status.status !== "COMPLETE") return { ok: false as const, payload };
    }
  } catch { /* signature already verified */ }

  return { ok: true as const, payload, ref: payload.transaction_uuid, amount: Number(String(payload.total_amount).replace(/,/g, "")) };
}

// ─── Khalti ─────────────────────────────────────────────────
async function khaltiCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const res = await fetch(`${KHALTI.base()}/epayment/initiate/`, {
    method: "POST",
    headers: { Authorization: `Key ${KHALTI.key()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      return_url: `${apiUrl()}/api/public/payments/khalti/callback`,
      website_url: clientUrl(),
      amount: Math.round(input.amount * 100), // paisa
      purchase_order_id: input.paymentId,
      purchase_order_name: `${input.organizationName} ${input.invoiceNumber}`,
      customer_info: { name: input.customer.name, email: input.customer.email ?? undefined, phone: input.customer.phone ?? undefined },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Khalti initiate failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { pidx: string; payment_url: string };
  return { type: "redirect", url: body.payment_url, gatewayRef: body.pidx };
}

export async function khaltiLookup(pidx: string) {
  const res = await fetch(`${KHALTI.base()}/epayment/lookup/`, {
    method: "POST",
    headers: { Authorization: `Key ${KHALTI.key()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ pidx }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Khalti lookup failed: ${res.status}`);
  const body = (await res.json()) as { status: string; total_amount: number; transaction_id: string | null };
  return { ok: body.status === "Completed", amount: body.total_amount / 100, transactionId: body.transaction_id, raw: body };
}

// ─── Stripe ─────────────────────────────────────────────────
async function stripeCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const params = new URLSearchParams({
    mode: "payment",
    success_url: `${apiUrl()}/api/public/payments/stripe/callback?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${clientUrl()}/invoice/${input.publicToken}?payment=cancelled`,
    client_reference_id: input.paymentId,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": (process.env.STRIPE_CURRENCY || "npr").toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(Math.round(input.amount * 100)),
    "line_items[0][price_data][product_data][name]": `${input.organizationName} — ${input.invoiceNumber}`,
    "metadata[paymentId]": input.paymentId,
  });
  if (input.customer.email) params.set("customer_email", input.customer.email);
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Stripe session failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { id: string; url: string };
  return { type: "redirect", url: body.url, gatewayRef: body.id };
}

export async function stripeRetrieve(sessionId: string) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Stripe retrieve failed: ${res.status}`);
  const body = (await res.json()) as { payment_status: string; amount_total: number; client_reference_id: string; payment_intent: string };
  return { ok: body.payment_status === "paid", amount: body.amount_total / 100, paymentId: body.client_reference_id, intent: body.payment_intent, raw: body };
}

// ─── Entry point ────────────────────────────────────────────
export async function startCheckout(gateway: Gateway, input: CheckoutInput): Promise<CheckoutResult> {
  if (!gatewayConfigured(gateway)) {
    if (!demoPayments()) throw new Error(`${gateway} is not configured`);
    const ref = `DEMO-${gateway}-${input.paymentId.slice(0, 8)}`;
    return { type: "redirect", url: `${clientUrl()}/pay/demo?pid=${input.paymentId}&gateway=${gateway.toLowerCase()}&token=${input.publicToken}`, gatewayRef: ref };
  }
  if (gateway === "ESEWA") return esewaCheckout(input);
  if (gateway === "KHALTI") return khaltiCheckout(input);
  return stripeCheckout(input);
}
