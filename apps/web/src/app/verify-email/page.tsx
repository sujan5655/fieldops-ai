"use client";
import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthFrame } from "@/components/app/auth-frame";
import { ButtonLink, Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useVerifyEmailMutation } from "@/lib/endpoints";
import { useSession } from "@/lib/session";

function Verify() {
  const token = useSearchParams().get("token");
  const [verify] = useVerifyEmailMutation();
  const { refreshMe, status } = useSession();
  const [state, setState] = useState<{ ok: boolean; message: string } | null>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    verify(token).unwrap()
      .then(() => setState({ ok: true, message: "Your email is verified." }))
      .catch((e) => setState({ ok: false, message: errorMessage(e, "This link didn't work.") }));
  }, [token, verify]);

  useEffect(() => { if (state?.ok && status === "authenticated") void refreshMe(); }, [state, status, refreshMe]);

  if (!token) return <AuthFrame title="Check your inbox" subtitle="We sent a verification link to your email. Open it on this device to continue."><ButtonLink href="/onboarding" variant="secondary">Back</ButtonLink></AuthFrame>;
  if (!state) return <AuthFrame title="Verifying your email"><Spinner /></AuthFrame>;
  return (
    <AuthFrame title={state.ok ? "Email verified" : "Verification failed"} subtitle={state.message}>
      <div className="flex items-center gap-3">
        {state.ok ? <CheckCircle2 className="size-8 text-pine" /> : <XCircle className="size-8 text-rust" />}
        {state.ok ? <ButtonLink href="/onboarding" variant="primary">Set up your company</ButtonLink> : <Link href="/onboarding" className="text-sm font-medium text-pine">Request a new link</Link>}
      </div>
    </AuthFrame>
  );
}

export default function Page() { return <Suspense><Verify /></Suspense>; }
