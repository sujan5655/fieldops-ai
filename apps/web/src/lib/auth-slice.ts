import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Me, Role } from "./types";

const ORG_KEY = "fieldops.org";

export interface AuthState {
  token: string | null;
  user: Me | null;
  orgId: string | null;
  status: "booting" | "authenticated" | "anonymous";
}

const initialState: AuthState = { token: null, user: null, orgId: null, status: "booting" };

const storedOrg = () => {
  try { return typeof window === "undefined" ? null : window.localStorage.getItem(ORG_KEY); } catch { return null; }
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    tokenReceived(state, action: PayloadAction<string>) {
      state.token = action.payload;
    },
    sessionLoaded(state, action: PayloadAction<Me>) {
      state.user = action.payload;
      state.status = "authenticated";
      const ids = action.payload.memberships.map((m) => m.organization.id);
      const preferred = state.orgId ?? storedOrg();
      state.orgId = preferred && ids.includes(preferred) ? preferred : ids[0] ?? null;
    },
    orgSelected(state, action: PayloadAction<string>) {
      state.orgId = action.payload;
      try { window.localStorage.setItem(ORG_KEY, action.payload); } catch { /* private mode */ }
    },
    loggedOut(state) {
      state.token = null;
      state.user = null;
      state.status = "anonymous";
    },
  },
});

export const { tokenReceived, sessionLoaded, orgSelected, loggedOut } = authSlice.actions;
export default authSlice.reducer;

export const selectMembership = (s: { auth: AuthState }) =>
  s.auth.user?.memberships.find((m) => m.organization.id === s.auth.orgId) ?? null;
export const selectRole = (s: { auth: AuthState }): Role | undefined => selectMembership(s)?.role;
