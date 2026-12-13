export interface HealthResponse {
  status: string;
  message?: string;
}

export async function getApiHealth(): Promise<HealthResponse> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/health`);

  if (!response.ok) {
    throw new Error("API health check failed");
  }

  return response.json();
}
