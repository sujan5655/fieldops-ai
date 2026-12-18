"use client";
import { MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AuthFrame } from "@/components/app/auth-frame";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useCreateOrganizationMutation, useResendVerificationMutation } from "@/lib/endpoints";
import { useSession } from "@/lib/session";

export default function Onboarding() {
  const { status, user, refreshMe, switchOrg } = useSession();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [create, { isLoading }] = useCreateOrganizationMutation();
  const [resend, { isLoading: resending }] = useResendVerificationMutation();
  const [devLink, setDevLink] = useState<string | null>(null);

  useEffect(() => { if (status === "anonymous") router.replace("/login?next=/onboarding"); }, [status, router]);
  useEffect(() => { setDevLink(sessionStorage.getItem("fieldops.devVerify")); }, []);

  if (status !== "authenticated" || !user) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;

  if (!user.emailVerifiedAt) {
    return (
      <AuthFrame title="Verify your email" subtitle={`We sent a link to ${user.email}. Verify it to create your company workspace.`}>
        <div className="flex items-start gap-3 rounded-xl border border-line bg-panel p-4">
          <MailCheck className="mt-0.5 size-5 text-pine" />
          <div className="text-sm">
            <p className="font-medium">Didn&apos;t get it?</p>
            <p className="text-muted">Check spam, or send a fresh link.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={resending} onClick={async () => { await resend().unwrap().catch(() => null); toast.success("New verification link sent"); }}>Resend link</Button>
              <Button size="sm" variant="ghost" onClick={() => refreshMe()}>I&apos;ve verified</Button>
            </div>
          </div>
        </div>
        {devLink ? (
          <p className="mt-4 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-deep">
            Development mode: no email provider is configured. <a href={devLink} className="font-semibold underline">Open the verification link</a> (also printed in the API console).
          </p>
        ) : null}
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Name your company" subtitle="This is the workspace your team, customers and invoices will live in. You can invite people next.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            const org = await create({ name }).unwrap();
            await refreshMe();
            switchOrg(org.id);
            toast.success(`${org.name} is ready`);
            router.replace("/app");
          } catch (err) { setError(errorMessage(err)); }
        }}
      >
        <Field label="Company name" htmlFor="org" hint="For example: Everest Cooling Services">
          <Input id="org" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoFocus />
        </Field>
        {error ? <p role="alert" className="rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={isLoading}>Create workspace</Button>
        {user.memberships.length ? <Button type="button" variant="ghost" className="w-full" onClick={() => router.push("/app")}>Back to {user.memberships[0].organization.name}</Button> : null}
      </form>
    </AuthFrame>
  );
}
