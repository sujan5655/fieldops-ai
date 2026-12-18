"use client";
import { useEffect, useRef } from "react";
import { Provider } from "react-redux";
import { Toaster } from "sonner";
import { makeStore, type AppStore } from "@/lib/store";
import { bootstrapSession } from "@/lib/session";

export function Providers({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<AppStore | null>(null);
  if (!storeRef.current) storeRef.current = makeStore();

  useEffect(() => {
    void bootstrapSession(storeRef.current!.dispatch);
  }, []);

  return (
    <Provider store={storeRef.current}>
      {children}
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: { fontFamily: "var(--font-sans)", borderRadius: 10, border: "1px solid var(--color-line)", color: "var(--color-ink)" },
        }}
      />
    </Provider>
  );
}
