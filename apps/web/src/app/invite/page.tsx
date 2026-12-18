"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthFrame } from "@/components/app/auth-frame";
import { Button, ButtonLink } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAcceptInvitationMutation } from "@/lib/endpoints";
import { useSession } from "@/lib/session";

function Invite() {
  const token = useSearchParams().get("token") ?? "";
  const { status, user, refreshMe, switchOrg } = useSession();
  const [accept, { isLoading }] = useAcceptInvitationMutation();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const next = encodeURIComponent(`/invite?token=${token}`);

  if (status === "anonymous") {
    return (
      <AuthFrame title="You're invited" subtitle="Sign in or create an account with the email address this invitation was sent to.">
        <div className="flex gap-2"><ButtonLink href={`/login?next=${next}`} variant="primary">Sign in</ButtonLink><ButtonLink href="/register">Create account</ButtonLink></div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Join your team" subtitle={user ? `Signed in as ${user.email}.` : undefined}>
      {error ? <p role="alert" className="mb-4 rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p> : null}
      <Button
        size="lg" loading={isLoading} disabled={!token || status !== "authenticated"}
        onClick={async () => {
          setError(null);
          try {
            const m = await accept(token).unwrap();
            await refreshMe();
            switchOrg(m.organization.id);
            router.replace("/app");
          } catch (e) { setError(errorMessage(e, "This invitation couldn't be accepted.")); }
        }}
      >
        Accept invitation
      </Button>
    </AuthFrame>
  );
}

export default function Page() { return <Suspense><Invite /></Suspense>; }
