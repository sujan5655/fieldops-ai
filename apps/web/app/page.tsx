"use client";

import { useGetHealthQuery } from "./features/health/healthApi";

export default function Home() {
  const { data, isLoading, isError, error, refetch } = useGetHealthQuery();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="text-center">
        <h1 className="text-4xl font-bold">FieldOps AI</h1>

        <p className="mt-2 text-gray-500">Field Service Management Platform</p>
      </div>

      <div className="w-full max-w-md rounded-xl border p-6 shadow-sm">
        <h2 className="text-xl font-semibold">Backend Connection</h2>

        {isLoading && (
          <p className="mt-4 text-gray-500">Checking backend connection...</p>
        )}

        {data && (
          <div className="mt-4 space-y-2">
            <p className="font-medium text-green-600">Backend Connected!</p>

            <p className="text-sm text-gray-600">{data.message}</p>
          </div>
        )}

        {isError && (
          <div className="mt-4">
            <p className="text-red-500">Failed to connect to backend.</p>

            <pre className="mt-2 whitespace-pre-wrap text-xs text-gray-500">
              {JSON.stringify(error, null, 2)}
            </pre>

            <button
              onClick={() => refetch()}
              className="mt-3 rounded-md bg-black px-4 py-2 text-white"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
