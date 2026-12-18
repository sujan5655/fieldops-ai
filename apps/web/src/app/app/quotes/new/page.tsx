"use client";
import { useSearchParams } from "next/navigation";
import { QuoteEditor } from "@/components/app/quote-editor";
import { PageHeader } from "@/components/ui";

export default function NewQuote() {
  const p = useSearchParams();
  return (
    <div>
      <PageHeader title="New quotation" back={{ href: "/app/quotes", label: "Quotations" }} />
      <QuoteEditor customerId={p.get("customerId")} workOrderId={p.get("workOrderId")} />
    </div>
  );
}
