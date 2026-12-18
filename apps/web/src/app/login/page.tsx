"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthFrame } from "@/components/app/auth-frame";
import { Button, Field, Input } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { tokenReceived } from "@/lib/auth-slice";
import { useLoginMutation } from "@/lib/endpoints";
import { loadMe, useSession } from "@/lib/session";
import { useAppDispatch } from "@/lib/store";

const DEMO = [
  ["owner@demo.fieldops.ai", "Owner"],
  ["dispatch@demo.fieldops.ai", "Dispatcher"],
  ["tech@demo.fieldops.ai", "Technician"],
  ["accounts@demo.fieldops.ai", "Accountant"],
] as const;

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [login, { isLoading }] = useLoginMutation();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const next = params.get("next") || "/app";

  useEffect(() => {
    if (session.status === "authenticated") router.replace(session.user?.memberships.length ? next : "/onboarding");
  }, [session.status, session.user, next, router]);

  async function submit(e: React.FormEvent, creds?: { email: string; password: string }) {
    e.preventDefault();
    setError(null);
    try {
      const r = await login(creds ?? { email, password }).unwrap();
      dispatch(tokenReceived(r.accessToken));
      await loadMe(dispatch, r.accessToken);
    } catch (err) {
      setError(errorMessage(err, "Couldn't sign you in."));
    }
  }

  return (
    <AuthFrame
      title="Sign in"
      subtitle="Pick up where your team left off."
      footer={<>New to FieldOps AI? <Link href="/register" className="font-medium text-pine hover:underline">Create an account</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Work email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error ? <p role="alert" className="rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p> : null}
        <Button type="submit" className="w-full" size="lg" loading={isLoading}>Sign in</Button>
      </form>

      <div className="mt-8 rounded-xl border border-dashed border-line-strong p-4">
        <p className="text-[13px] font-medium">Explore the demo company</p>
        <p className="mt-0.5 text-xs text-muted">Seeded data for a Kathmandu HVAC &amp; electrical contractor. Each role sees a different workspace.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {DEMO.map(([demoEmail, role]) => (
            <button
              key={demoEmail}
              type="button"
              disabled={isLoading}
              onClick={(e) => { setEmail(demoEmail); setPassword("FieldOps@2026"); void submit(e, { email: demoEmail, password: "FieldOps@2026" }); }}
              className="rounded-lg border border-line bg-panel px-3 py-2 text-left text-[13px] hover:border-pine hover:bg-pine-soft/40"
            >
              <span className="block font-medium">{role}</span>
              <span className="block truncate text-[11px] text-muted">{demoEmail}</span>
            </button>
          ))}
        </div>
      </div>
    </AuthFrame>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
