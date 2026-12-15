import { baseApi } from "@/store/api/baseApi";

import {
  setCredentials,
  setUser,
  clearCredentials,
  type AuthUser,
} from "./authSlice";

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

interface LoginRequest {
  email: string;
  password: string;
}

interface LoginResponse {
  accessToken: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
}

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    register: builder.mutation<
      ApiResponse<{
        id: string;
        firstName: string;
        lastName: string;
        email: string;
        createdAt: string;
      }>,
      RegisterRequest
    >({
      query: (body) => ({
        url: "/auth/register",
        method: "POST",
        body,
      }),
    }),

    login: builder.mutation<ApiResponse<LoginResponse>, LoginRequest>({
      query: (body) => ({
        url: "/auth/login",
        method: "POST",
        body,
      }),

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;

          dispatch(
            setCredentials({
              accessToken: data.data.accessToken,
            }),
          );
        } catch {
          // RTK Query exposes the login error to the component.
        }
      },
    }),

    getMe: builder.query<ApiResponse<AuthUser>, void>({
      query: () => "/auth/me",

      providesTags: ["Auth"],

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setUser(data.data));
        } catch {
          // Authentication errors are handled by RTK Query.
        }
      },
    }),

    refreshToken: builder.mutation<ApiResponse<{ accessToken: string }>, void>({
      query: () => ({
        url: "/auth/refresh",
        method: "POST",
      }),

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;

          dispatch(
            setCredentials({
              accessToken: data.data.accessToken,
            }),
          );
        } catch {
          dispatch(clearCredentials());
        }
      },
    }),

    logout: builder.mutation<ApiResponse<null>, void>({
      query: () => ({
        url: "/auth/logout",
        method: "POST",
      }),

      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
        } finally {
          dispatch(clearCredentials());
        }
      },
    }),
  }),
});

export const {
  useRegisterMutation,
  useLoginMutation,
  useGetMeQuery,
  useRefreshTokenMutation,
  useLogoutMutation,
} = authApi;
