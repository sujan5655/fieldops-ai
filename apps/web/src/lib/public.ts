"use client";
import { useCallback, useEffect, useState } from "react";

/** Tiny fetch hook for the unauthenticated customer-facing API. */
export function usePublic<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/public/${path}`, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.message ?? "Not found");
      setData(body.data as T); setError(null);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load };
}

export async function postPublic<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`/api/public/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await r.json();
  if (!r.ok) throw new Error(json.errors ? (Object.values(json.errors)[0] as string[])[0] : json.message ?? "Request failed");
  return json.data as T;
}
