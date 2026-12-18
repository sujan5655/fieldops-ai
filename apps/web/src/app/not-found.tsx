import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="text-center">
        <Logo className="justify-center" />
        <h1 className="font-wide mt-8 text-3xl font-semibold">This page doesn&apos;t exist</h1>
        <p className="mt-2 text-muted">The link may be old, or the job may have been deleted.</p>
        <Link href="/app" className="mt-6 inline-flex h-10 items-center rounded-lg bg-pine px-4 text-sm font-medium text-white">Back to the dashboard</Link>
      </div>
    </div>
  );
}
