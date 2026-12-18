import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import { loggedOut, tokenReceived, type AuthState } from "./auth-slice";

type State = { auth: AuthState };

const raw = fetchBaseQuery({
  baseUrl: "/api",
  credentials: "include",
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as State).auth.token;
    if (token) headers.set("authorization", `Bearer ${token}`);
    return headers;
  },
});

let refreshing: Promise<boolean> | null = null;

/**
 * - Rewrites "org/..." to "orgs/:orgId/..." for tenant-scoped endpoints.
 * - Unwraps the API's { success, data } envelope.
 * - On 401, rotates the refresh token once (shared across concurrent calls) and retries.
 */
export const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const state = api.getState() as State;
  const withOrg = (a: string | FetchArgs): string | FetchArgs => {
    const url = typeof a === "string" ? a : a.url;
    if (!url.startsWith("org/")) return a;
    const fixed = `orgs/${state.auth.orgId}/${url.slice(4)}`;
    return typeof a === "string" ? fixed : { ...a, url: fixed };
  };

  let result = await raw(withOrg(args), api, extra);

  const url = typeof args === "string" ? args : args.url;
  if (result.error?.status === 401 && !url.startsWith("auth/")) {
    refreshing ??= (async () => {
      const r = await raw({ url: "auth/refresh", method: "POST" }, api, extra);
      const token = (r.data as { data?: { accessToken?: string } } | undefined)?.data?.accessToken;
      if (token) { api.dispatch(tokenReceived(token)); return true; }
      api.dispatch(loggedOut());
      return false;
    })().finally(() => { setTimeout(() => { refreshing = null; }, 0); });
    if (await refreshing) result = await raw(withOrg(args), api, extra);
  }

  if (result.data && typeof result.data === "object" && "success" in (result.data as object)) {
    return { ...result, data: (result.data as { data: unknown }).data };
  }
  return result;
};

export const api = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: ["Me", "Dashboard", "Customer", "Request", "WorkOrder", "Board", "Tech", "Inventory", "Quote", "Invoice", "Payment", "Insight", "Team", "Settings", "Admin"],
  refetchOnFocus: true,
  endpoints: () => ({}),
});

export function errorMessage(e: unknown, fallback = "Something went wrong. Try again."): string {
  const err = e as { data?: { message?: string; errors?: Record<string, string[]> }; status?: number | string; error?: string };
  if (err?.data?.errors) {
    const first = Object.entries(err.data.errors)[0];
    if (first) return `${first[0] === "_" ? "" : `${first[0]}: `}${first[1][0]}`;
  }
  if (err?.data?.message) return err.data.message;
  if (err?.status === "FETCH_ERROR") return "Can't reach the server. Check that the API is running.";
  return fallback;
}
