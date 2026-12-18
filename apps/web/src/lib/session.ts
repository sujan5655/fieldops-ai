"use client";
import { useCallback } from "react";
import { api } from "./api";
import { loggedOut, orgSelected, selectMembership, selectRole, sessionLoaded, tokenReceived } from "./auth-slice";
import { useAppDispatch, useAppSelector, type AppDispatch } from "./store";
import type { Me } from "./types";

let booting: Promise<void> | null = null;

/**
 * Restores a session from the httpOnly refresh cookie.
 * Single-flight: refresh tokens rotate on every use, so a second concurrent call
 * (e.g. React StrictMode double effects) would look like token reuse to the API.
 */
export function bootstrapSession(dispatch: AppDispatch) {
  booting ??= doBootstrap(dispatch).finally(() => { setTimeout(() => { booting = null; }, 1000); });
  return booting;
}

async function doBootstrap(dispatch: AppDispatch) {
  try {
    const r = await fetch("/api/auth/refresh", { method: "POST", credentials: "include" });
    if (!r.ok) throw new Error("no session");
    const token = (await r.json()).data.accessToken as string;
    dispatch(tokenReceived(token));
    await loadMe(dispatch, token);
  } catch {
    dispatch(loggedOut());
  }
}

export async function loadMe(dispatch: AppDispatch, token: string) {
  const me = await fetch("/api/auth/me", { headers: { authorization: `Bearer ${token}` }, credentials: "include" });
  if (!me.ok) throw new Error("me failed");
  dispatch(sessionLoaded((await me.json()).data as Me));
}

export function useSession() {
  const auth = useAppSelector((s) => s.auth);
  const membership = useAppSelector(selectMembership);
  const role = useAppSelector(selectRole);
  const dispatch = useAppDispatch();

  const switchOrg = useCallback((id: string) => {
    dispatch(orgSelected(id));
    dispatch(api.util.resetApiState());
  }, [dispatch]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => null);
    dispatch(loggedOut());
    dispatch(api.util.resetApiState());
  }, [dispatch]);

  const refreshMe = useCallback(async () => {
    if (auth.token) await loadMe(dispatch, auth.token);
  }, [auth.token, dispatch]);

  return { ...auth, membership, role, org: membership?.organization ?? null, switchOrg, signOut, refreshMe };
}
