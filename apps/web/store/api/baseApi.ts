import {
  clearCredentials,
  setCredentials,
} from "../../app/features/auth/authSlice";
import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";

interface RefreshResponse {
  success: boolean;
  data: {
    accessToken: string;
  };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  credentials: "include",

  prepareHeaders: (headers, { getState }) => {
    const state = getState() as {
      auth?: {
        accessToken: string | null;
      };
    };

    const token = state.auth?.accessToken;

    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    return headers;
  },
});

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions);

  const requestUrl = typeof args === "string" ? args : args.url;

  const isRefreshRequest = requestUrl.includes("/auth/refresh");
  const isLoginRequest = requestUrl.includes("/auth/login");

  if (result.error?.status === 401 && !isRefreshRequest && !isLoginRequest) {
    const refreshResult = await rawBaseQuery(
      {
        url: "/auth/refresh",
        method: "POST",
      },
      api,
      extraOptions,
    );

    if (refreshResult.data) {
      const response = refreshResult.data as RefreshResponse;

      api.dispatch(
        setCredentials({
          accessToken: response.data.accessToken,
        }),
      );

      result = await rawBaseQuery(args, api, extraOptions);
    } else {
      api.dispatch(clearCredentials());
    }
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,

  tagTypes: ["Health", "Auth", "Organization", "Member", "Invitation"],

  endpoints: () => ({}),
});
