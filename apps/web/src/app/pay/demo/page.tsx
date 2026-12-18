"use client";
import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Panel, Spinner } from "@/components/ui";
import { money } from "@/lib/format";
import { postPublic, usePublic } from "@/lib/public";

/** Simulated gateway checkout, only reachable when the API runs with PAYMENTS_DEMO=true. */
function DemoCheckout() {
  const p = useSearchParams();
  const router = useRouter();
  const pid = p.get("pid") ?? "";
  const gateway = (p.get("gateway") ?? "khalti").toUpperCase();
  const { data, error, loading } = usePublic<{ amount: string; invoiceNumber: string; organization: string; token: string }>(pid ? `payments/demo/${pid}` : null);
  const [busy, setBusy] = useState<string | null>(null);
  const brand = gateway === "KHALTI" ? { name: "Khalti", color: "#5C2D91" } : gateway === "ESEWA" ? { name: "eSewa", color: "#60BB46" } : { name: "Card payment", color: "#3A6FC4" };

  const finish = async (outcome: "success" | "cancel") => {
    setBusy(outcome);
    const r = await postPublic<{ redirect: string }>(`payments/demo/${pid}`, { outcome }).catch(() => null);
    router.replace(r?.redirect ?? "/");
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-5">
      <Panel className="w-full max-w-sm overflow-hidden">
        <div className="px-6 py-5 text-white" style={{ background: brand.color }}>
          <p className="text-[13px] opacity-80">{brand.name} · test checkout</p>
          <p className="font-wide mt-1 text-2xl font-semibold">{data ? money(data.amount, { decimals: true }) : "—"}</p>
        </div>
        <div className="space-y-4 p-6">
          {loading ? <Spinner /> : error || !data ? <p className="text-sm text-rust">This payment session has expired.</p> : (
            <>
              <p className="text-sm">Paying <span className="font-medium">{data.organization}</span> for invoice <span className="font-medium">{data.invoiceNumber}</span>.</p>
              <p className="flex gap-2 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] text-amber-deep"><ShieldCheck className="size-4 shrink-0" />Demo mode — no real money moves. Configure merchant keys on the API to use the live gateway.</p>
              <Button className="w-full" size="lg" loading={busy === "success"} disabled={Boolean(busy)} onClick={() => finish("success")}>Confirm payment</Button>
              <Button className="w-full" variant="ghost" loading={busy === "cancel"} disabled={Boolean(busy)} onClick={() => finish("cancel")}>Cancel</Button>
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}

export default function Page() { return <Suspense><DemoCheckout /></Suspense>; }
