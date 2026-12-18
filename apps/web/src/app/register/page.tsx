"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthFrame } from "@/components/app/auth-frame";
import { Button, Field, Input } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { tokenReceived } from "@/lib/auth-slice";
import { useLoginMutation, useRegisterMutation } from "@/lib/endpoints";
import { loadMe } from "@/lib/session";
import { useAppDispatch } from "@/lib/store";

export default function RegisterPage() {
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [register, { isLoading }] = useRegisterMutation();
  const [login] = useLoginMutation();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) return setError("Use at least 8 characters for your password.");
    try {
      const created = await register(form).unwrap();
      const r = await login({ email: form.email, password: form.password }).unwrap();
      dispatch(tokenReceived(r.accessToken));
      await loadMe(dispatch, r.accessToken);
      if (created.devVerificationUrl) sessionStorage.setItem("fieldops.devVerify", created.devVerificationUrl);
      router.replace("/onboarding");
    } catch (err) {
      setError(errorMessage(err, "Couldn't create your account."));
    }
  }

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Set up your company in under two minutes. No card needed."
      footer={<>Already have an account? <Link href="/login" className="font-medium text-pine hover:underline">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" htmlFor="fn"><Input id="fn" autoComplete="given-name" value={form.firstName} onChange={set("firstName")} required minLength={2} /></Field>
          <Field label="Last name" htmlFor="ln"><Input id="ln" autoComplete="family-name" value={form.lastName} onChange={set("lastName")} required minLength={2} /></Field>
        </div>
        <Field label="Work email" htmlFor="em"><Input id="em" type="email" autoComplete="email" value={form.email} onChange={set("email")} required /></Field>
        <Field label="Password" htmlFor="pw" hint="At least 8 characters."><Input id="pw" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} required /></Field>
        {error ? <p role="alert" className="rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={isLoading}>Create account</Button>
      </form>
    </AuthFrame>
  );
}
